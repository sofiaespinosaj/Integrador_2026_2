import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DiditService } from './didit.service.js';
import type { DiditApiClient } from '../infrastructure/didit-api.client.js';
import type { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../../auth/domain/auth-user.js';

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
      profileCompleted: false,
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
      profileCompleted: false,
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
      profileCompleted: false,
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
      profileCompleted: false,
    };

    await expect(service.verifyStatusAndSync(user, 'sess_ajena')).rejects.toThrow(
      'Esta sesión de verificación no pertenece a tu cuenta',
    );
  });
});
