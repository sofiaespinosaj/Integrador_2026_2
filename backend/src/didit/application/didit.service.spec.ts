import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { DiditService } from './didit.service.js';
import type { DiditApiClient } from '../infrastructure/didit-api.client.js';
import type { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { BadGatewayException, Logger } from '@nestjs/common';

describe('DiditService', () => {
  let service: DiditService;
  let mockApiClient: Partial<DiditApiClient>;
  let mockConfigService: Partial<ConfigService>;

  beforeEach(() => {
    mockApiClient = {
      createSession: vi.fn().mockResolvedValue({
        session_id: 'sess_123',
        url: 'https://verify.didit.me/u/test-workflow-id?session_id=sess_123',
      }),
      getSessionDecision: vi.fn().mockResolvedValue({
        session_id: 'sess_123',
        status: 'Approved',
        decision: 'Approved',
        extracted_data: {
          first_name: 'PEDRO',
          last_name: 'GOMEZ',
          document_number: '123456789',
          date_of_birth: '1990-01-01',
          date_of_issue: '2010-01-01',
          place_of_issue: 'BOGOTA',
          blood_type: 'O+',
          gender: 'MASCULINO',
          document_front_image: 'https://didit.me/doc.jpg',
          selfie_image: 'https://didit.me/selfie.jpg',
        },
      }),
    };

    mockConfigService = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test_service_key';
        return '';
      }),
    };

    service = new DiditService(mockApiClient as DiditApiClient, mockConfigService as ConfigService);
  });

  it('debe crear una sesión invocando el cliente Didit API', async () => {
    const res = await service.createSession('usr_1');
    expect(res.session_id).toBe('sess_123');
    expect(mockApiClient.createSession).toHaveBeenCalledWith('usr_1');
  });

  it('debe verificar y estructurar la respuesta de estado aprobado para cliente', async () => {
    const user: AuthUser = {
      id: 'usr_cliente_1',
      email: 'cliente@test.com',
      role: 'cliente',
    };

    // Simulamos la respuesta sin requerir conexión externa en pruebas unitarias
    vi.spyOn((service as any).admin, 'from').mockReturnValue({
      insert: vi.fn().mockResolvedValue({ error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    } as any);

    vi.spyOn((service as any).admin.auth.admin, 'updateUserById').mockResolvedValue({ error: null } as any);

    const res = await service.verifyStatusAndSync(user, 'sess_123');
    expect(res.resultado).toBe('aprobado');
    expect(res.datos_actualizados?.nombre).toBe('PEDRO');
    expect(res.datos_actualizados?.cedula).toBe('123456789');
    expect(res.datos_actualizados?.rostro_verificado).toBe(true);
  });

  it('debe estructurar respuesta rechazada sin actualizar perfil', async () => {
    (mockApiClient.getSessionDecision as any).mockResolvedValueOnce({
      session_id: 'sess_123',
      status: 'Declined',
      decision: 'Declined',
    });

    vi.spyOn((service as any).admin, 'from').mockReturnValue({
      insert: vi.fn().mockResolvedValue({ error: null }),
    } as any);

    const user: AuthUser = {
      id: 'usr_cliente_1',
      email: 'cliente@test.com',
      role: 'cliente',
    };

    const res = await service.verifyStatusAndSync(user, 'sess_123');
    expect(res.resultado).toBe('rechazado');
    expect(res.datos_actualizados).toBeUndefined();
  });

  it('debe priorizar personal_number sobre otros campos para cédulas nuevas', async () => {
    (mockApiClient.getSessionDecision as any).mockResolvedValueOnce({
      session_id: 'sess_new_id',
      status: 'Approved',
      decision: 'Approved',
      extracted_data: {
        first_name: 'SOFIA',
        last_name: 'ESPINOSA',
        personal_number: '1055358626',
        document_number: 'ABC-DOC-99',
        date_of_birth: '1995-05-10',
        selfie_image: 'https://didit.me/selfie.jpg',
      },
    });

    vi.spyOn((service as any).admin, 'from').mockReturnValue({
      insert: vi.fn().mockResolvedValue({ error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    } as any);

    vi.spyOn((service as any).admin.auth.admin, 'updateUserById').mockResolvedValue({ error: null } as any);

    const user: AuthUser = {
      id: 'usr_cliente_2',
      email: 'sofia@test.com',
      role: 'cliente',
    };

    const res = await service.verifyStatusAndSync(user, 'sess_new_id');
    expect(res.resultado).toBe('aprobado');
    expect(res.datos_actualizados?.cedula).toBe('1055358626');
  });

  it('(H-7) debe rechazar si vendor_data no coincide con el usuario autenticado', async () => {
    (mockApiClient.getSessionDecision as any).mockResolvedValueOnce({
      session_id: 'sess_ajena',
      status: 'Approved',
      decision: 'Approved',
      vendor_data: 'usr_otro_usuario',
      extracted_data: {
        first_name: 'ATACANTE',
        last_name: 'MALICIOSO',
        document_number: '999999999',
      },
    });

    const user: AuthUser = {
      id: 'usr_victima',
      email: 'victima@test.com',
      role: 'cliente',
    };

    await expect(service.verifyStatusAndSync(user, 'sess_ajena')).rejects.toThrow(
      'Esta sesión de verificación no pertenece a tu cuenta',
    );
  });

  describe('HU32: datos completos, edad, session_id y logs', () => {
    const USER: AuthUser = { id: 'usr_1', email: 'persona@test.com', role: 'cliente' };
    const COMPLETO = {
      first_name: 'ANA',
      last_name: 'RUIZ',
      personal_number: '1032456789',
      date_of_birth: '1995-05-10',
      document_front_image: 'https://didit.me/doc.jpg',
      selfie_image: 'https://didit.me/selfie.jpg',
    };
    let inserts: { tabla: string; fila: Record<string, unknown> }[];
    let upserts: { tabla: string; fila: Record<string, unknown> }[];
    let actualizarMetadata: ReturnType<typeof vi.spyOn>;

    const decision = (datos: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
      (mockApiClient.getSessionDecision as any).mockResolvedValueOnce({
        session_id: 'sess_hu32',
        status: 'Approved',
        decision: 'Approved',
        vendor_data: 'usr_1',
        extracted_data: datos,
        ...extra,
      });

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-09-30T15:00:00Z'));
      inserts = [];
      upserts = [];
      vi.spyOn((service as any).admin, 'from').mockImplementation(((tabla: string) => ({
        select: () => ({ eq: () => Promise.resolve({ count: 0 }) }),
        insert: vi.fn(async (fila: Record<string, unknown>) => {
          inserts.push({ tabla, fila });
          return { error: null };
        }),
        upsert: vi.fn(async (fila: Record<string, unknown>) => {
          upserts.push({ tabla, fila });
          return { error: null };
        }),
      })) as any);
      actualizarMetadata = vi
        .spyOn((service as any).admin.auth.admin, 'updateUserById')
        .mockResolvedValue({ error: null } as any);
    });
    afterEach(() => vi.useRealTimers());

    it('aprobado con datos completos: guarda didit_session_id y la foto real (H-11, H-7)', async () => {
      decision(COMPLETO);
      const res = await service.verifyStatusAndSync(USER, 'sess_hu32');
      expect(res.resultado).toBe('aprobado');
      expect(inserts).toEqual([
        {
          tabla: 'verificaciones_rostro',
          fila: expect.objectContaining({
            didit_session_id: 'sess_hu32',
            resultado: 'aprobado',
            foto_path: 'https://didit.me/selfie.jpg',
          }),
        },
      ]);
      expect(upserts[0]).toMatchObject({
        tabla: 'clientes',
        fila: { nombre: 'ANA', apellido: 'RUIZ', cedula: '1032456789', rostro_verificado: true },
      });
    });

    it.each(['2009-05-10', '10-MAY-2009', '2008-10-01'])(
      'con 17 años (%s) queda rechazado y no completa el perfil (RF-35, CA-19)',
      async (nacimiento) => {
        decision({ ...COMPLETO, date_of_birth: nacimiento });
        const res = await service.verifyStatusAndSync(USER, 'sess_hu32');
        expect(res.resultado).toBe('rechazado');
        expect(res.mensaje).toBe('Solo pueden usar el servicio personas mayores de 18 años.');
        expect(res.datos_actualizados).toBeUndefined();
        expect(inserts[0].fila).toMatchObject({ resultado: 'rechazado', didit_session_id: 'sess_hu32' });
        expect(upserts).toEqual([]);
        expect(actualizarMetadata).not.toHaveBeenCalled();
      },
    );

    it.each(['2008-09-30', '30-SEP-2008'])('el día que cumple 18 (%s) queda aprobado', async (nacimiento) => {
      decision({ ...COMPLETO, date_of_birth: nacimiento });
      await expect(service.verifyStatusAndSync(USER, 'sess_hu32')).resolves.toMatchObject({ resultado: 'aprobado' });
    });

    it('el aviso MIN_AGE_NOT_REACHED de Didit queda rechazado con el mensaje de edad (D-5)', async () => {
      (mockApiClient.getSessionDecision as any).mockResolvedValueOnce({
        session_id: 'sess_hu32',
        status: 'Declined',
        decision: 'Declined',
        vendor_data: 'usr_1',
        id_verifications: [{ status: 'Declined', warnings: [{ risk: 'MIN_AGE_NOT_REACHED' }] }],
      });
      const res = await service.verifyStatusAndSync(USER, 'sess_hu32');
      expect(res.resultado).toBe('rechazado');
      expect(res.mensaje).toBe('Solo pueden usar el servicio personas mayores de 18 años.');
      expect(upserts).toEqual([]);
    });

    it('aprobado sin imágenes: error, sin registrar ni verificar a nadie (RF-24)', async () => {
      const { selfie_image: _s, document_front_image: _d, ...sinImagenes } = COMPLETO;
      decision(sinImagenes);
      await expect(service.verifyStatusAndSync(USER, 'sess_hu32')).rejects.toThrow(BadGatewayException);
      expect(inserts).toEqual([]);
      expect(upserts).toEqual([]);
      expect(actualizarMetadata).not.toHaveBeenCalled();
    });

    it.each([
      ['sin nombres', { first_name: undefined }],
      ['sin apellidos', { last_name: undefined }],
      ['sin cédula', { personal_number: undefined }],
      ['sin fecha de nacimiento', { date_of_birth: undefined }],
      ['con una fecha de nacimiento ilegible', { date_of_birth: 'hola' }],
    ])('aprobado %s: error, sin usar otros datos como respaldo (RF-27)', async (_caso, cambio) => {
      decision({ ...COMPLETO, ...cambio });
      await expect(service.verifyStatusAndSync(USER, 'sess_hu32')).rejects.toThrow(
        'Didit no devolvió todos tus datos de identidad',
      );
      expect(inserts).toEqual([]);
      expect(upserts).toEqual([]);
    });

    it('los logs no llevan datos personales (H-6, RF-23)', async () => {
      const lineas: string[] = [];
      for (const nivel of ['log', 'warn', 'error'] as const) {
        vi.spyOn(Logger.prototype, nivel).mockImplementation((mensaje: unknown) => {
          lineas.push(String(mensaje));
        });
      }
      decision(COMPLETO);
      await service.verifyStatusAndSync(USER, 'sess_hu32');
      const texto = lineas.join(' ');
      expect(lineas.length).toBeGreaterThan(0);
      for (const dato of ['ANA', 'RUIZ', '1032456789', '1995-05-10', 'didit.me/', 'persona@test.com']) {
        expect(texto).not.toContain(dato);
      }
    });
  });
});
