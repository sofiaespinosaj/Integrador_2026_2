import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import type { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { DiditApiClient } from '../infrastructure/didit-api.client.js';
import {
  DiditLicenciaService,
  extraerCategoriasDeTexto,
  normalizarDocumento,
} from './didit-licencia.service.js';

describe('DiditLicenciaService', () => {
  let service: DiditLicenciaService;
  let mockApiClient: Partial<DiditApiClient>;
  let mockConfigService: Partial<ConfigService>;

  const mockConductorUser: AuthUser = {
    id: 'user-uuid-1',
    email: 'conductor@lavacarti.com',
    role: 'conductor',
  };

  const mockClienteUser: AuthUser = {
    id: 'user-uuid-2',
    email: 'cliente@lavacarti.com',
    role: 'cliente',
  };

  const catalogCategorias = [
    { id: 'cat-a1', codigo: 'A1', nombre: 'Motos hasta 125cc', es_apta_automovil: false },
    { id: 'cat-a2', codigo: 'A2', nombre: 'Motos > 125cc', es_apta_automovil: false },
    { id: 'cat-b1', codigo: 'B1', nombre: 'Automóviles particulares', es_apta_automovil: true },
    { id: 'cat-b2', codigo: 'B2', nombre: 'Camiones particulares', es_apta_automovil: true },
    { id: 'cat-c1', codigo: 'C1', nombre: 'Automóviles públicos', es_apta_automovil: true },
  ];

  beforeEach(() => {
    mockApiClient = {
      createLicenseSession: vi.fn().mockResolvedValue({
        session_id: 'sess-lic-123',
        url: 'https://verify.didit.me/u/mock-workflow-id?session_id=sess-lic-123',
        workflow_id: 'mock-workflow-id',
        vendor_data: 'user-uuid-1',
      }),
      getSessionDecision: vi.fn(),
    };

    mockConfigService = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
        if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test_service_key';
        return '';
      }),
      get: vi.fn(() => undefined),
    };

    service = new DiditLicenciaService(
      mockApiClient as DiditApiClient,
      mockConfigService as ConfigService,
    );
  });

  describe('extraerCategoriasDeTexto y normalizarDocumento', () => {
    it('debe extraer correctamente códigos de categorías A1-C3 de textos y payloads', () => {
      expect(extraerCategoriasDeTexto('Categorías: A2, B1')).toEqual(['A2', 'B1']);
      expect(extraerCategoriasDeTexto({ categories: ['b1', 'c1'] })).toEqual(['B1', 'C1']);
      expect(extraerCategoriasDeTexto('Licencia categoría C2')).toEqual(['C2']);
      expect(extraerCategoriasDeTexto('Sin categorias validas XYZ')).toEqual([]);
      expect(extraerCategoriasDeTexto(null)).toEqual([]);
    });

    it('debe normalizar cadenas de documentos eliminando puntos y espacios', () => {
      expect(normalizarDocumento(' 1.098.765.432 ')).toBe('1098765432');
      expect(normalizarDocumento('CC-123456')).toBe('CC123456');
      expect(normalizarDocumento(null)).toBe('');
    });
  });

  describe('iniciarSesionLicencia', () => {
    it('debe lanzar ForbiddenException si el rol no es conductor', async () => {
      await expect(service.iniciarSesionLicencia(mockClienteUser)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('debe lanzar ForbiddenException si el conductor no tiene rostro_verificado (HU31)', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: false },
          error: null,
        }),
      } as any);

      await expect(service.iniciarSesionLicencia(mockConductorUser)).rejects.toThrow(
        /Debes completar y tener verificada tu identidad/i,
      );
    });

    it('debe lanzar ForbiddenException si el conductor no tiene cédula registrada (HU31)', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: null, rostro_verificado: true },
          error: null,
        }),
      } as any);

      await expect(service.iniciarSesionLicencia(mockConductorUser)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('debe crear la sesión de licencia cuando se cumple el prerrequisito HU31', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      const res = await service.iniciarSesionLicencia(mockConductorUser);
      expect(res.session_id).toBe('sess-lic-123');
      expect(mockApiClient.createLicenseSession).toHaveBeenCalledWith('user-uuid-1');
    });

    it('debe lanzar ConflictException si el conductor ya tiene una licencia aprobada y vigente', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: 'user-uuid-1',
            cedula: '1098765432',
            rostro_verificado: true,
            estado_verificacion: 'aprobado',
            vencimiento_licencia: '2030-12-31',
          },
          error: null,
        }),
      } as any);

      await expect(service.iniciarSesionLicencia(mockConductorUser)).rejects.toThrow(
        ConflictException,
      );
    });

    it('debe limitar a máximo 5 intentos de sesión por conductor en 15 minutos (Rate Limiting)', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      // Primeros 5 intentos deben ser exitosos
      for (let i = 0; i < 5; i++) {
        const res = await service.iniciarSesionLicencia(mockConductorUser);
        expect(res.session_id).toBe('sess-lic-123');
      }

      // El 6to intento debe fallar con 429 Too Many Requests
      await expect(service.iniciarSesionLicencia(mockConductorUser)).rejects.toThrow(
        HttpException,
      );
    });
  });

  describe('procesarResultadoLicencia', () => {
    it('debe lanzar ForbiddenException si el vendor_data no coincide (anti session hijacking)', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'otro-usuario-diferente',
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(/Esta sesión de verificación no pertenece a tu cuenta/i);
    });

    it('debe retornar no_iniciado si la sesión no se ha completado en Didit', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'not started',
        vendor_data: 'user-uuid-1',
      });

      const res = await service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123');
      expect(res.resultado).toBe('no_iniciado');
    });

    it('debe retornar rechazado si Didit rechazó la verificación', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Declined',
        vendor_data: 'user-uuid-1',
      });

      const res = await service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123');
      expect(res.resultado).toBe('rechazado');
    });

    it('debe lanzar BadRequestException si falta número o fecha de vencimiento', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_number: '',
            date_of_expiry: '',
          },
        ],
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(BadRequestException);
    });

    it('debe lanzar ConflictException si el número de licencia no coincide con la cédula verificada', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_number: '9999999999', // Distinto a 1098765432
            date_of_expiry: '2030-12-31',
            categories: ['B1'],
          },
        ],
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(ConflictException);
    });

    it('debe lanzar BadRequestException si la licencia está vencida', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_number: '1098765432',
            date_of_expiry: '2020-01-01', // Vencida
            categories: ['B1'],
          },
        ],
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(/se encuentra vencida/i);
    });

    it('debe lanzar BadRequestException si la licencia solo tiene categoría de motocicleta (A1/A2)', async () => {
      vi.spyOn((service as any).admin, 'from').mockImplementation((table: any) => {
        if (table === 'conductores') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
              error: null,
            }),
          } as any;
        }
        if (table === 'categorias_licencia') {
          return {
            select: vi.fn().mockResolvedValue({
              data: catalogCategorias,
              error: null,
            }),
          } as any;
        }
        if (table === 'licencias_conduccion') {
          return {
            select: vi.fn().mockReturnValue({
              ilike: vi.fn().mockReturnValue({
                neq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
          } as any;
        }
        return {} as any;
      });

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_number: '1098765432',
            date_of_expiry: '2030-05-15',
            vehicle_categories: ['A2'], // Solo moto
          },
        ],
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(/no están autorizadas para conducir automóviles/i);
    });

    it('debe aprobar, persistir en licencias_conduccion, guardar categorías, bloquear disponibilidad y disparar HU27 con licencia válida B1', async () => {
      const mockUpsertLicencia = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'lic-uuid-999' },
            error: null,
          }),
        }),
      });

      const mockDeleteCategorias = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      const mockInsertCategorias = vi.fn().mockResolvedValue({ error: null });

      const mockUpdateConductor = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      vi.spyOn((service as any).admin, 'from').mockImplementation((table: any) => {
        if (table === 'conductores') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
              error: null,
            }),
            update: mockUpdateConductor,
          } as any;
        }
        if (table === 'categorias_licencia') {
          return {
            select: vi.fn().mockResolvedValue({
              data: catalogCategorias,
              error: null,
            }),
          } as any;
        }
        if (table === 'licencias_conduccion') {
          return {
            select: vi.fn().mockReturnValue({
              ilike: vi.fn().mockReturnValue({
                neq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
            upsert: mockUpsertLicencia,
          } as any;
        }
        if (table === 'licencia_categorias_autorizadas') {
          return {
            delete: mockDeleteCategorias,
            insert: mockInsertCategorias,
          } as any;
        }
        return {} as any;
      });

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_number: '1098765432',
            date_of_expiry: '2030-05-15',
            date_of_issue: '2020-05-15',
            document_front_image: 'https://didit.me/lic-front.jpg',
            document_back_image: 'https://didit.me/lic-back.jpg',
            categories: ['A2', 'B1'], // Contiene B1 (apta automóvil)
          },
        ],
      });

      const res = await service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123');

      expect(res.resultado).toBe('aprobado');
      expect(res.datos_licencia?.numero_licencia).toBe('1098765432');
      expect(res.datos_licencia?.categorias).toContain('B1');
      expect(res.datos_licencia?.estado_verificacion).toBe('pendiente');
      expect(res.datos_licencia?.estado_disponibilidad).toBe('inactivo');

      // Validar persistencia relacional
      expect(mockUpsertLicencia).toHaveBeenCalledWith(
        expect.objectContaining({
          conductor_id: 'cond-1',
          numero_licencia: '1098765432',
          fecha_vencimiento: '2030-05-15',
          foto_frontal_url: 'https://didit.me/lic-front.jpg',
          estado: 'pendiente',
        }),
        { onConflict: 'conductor_id' },
      );

      // Validar inserción en tabla intermedia
      expect(mockInsertCategorias).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            licencia_id: 'lic-uuid-999',
            categoria_id: 'cat-b1',
          }),
        ]),
      );

      // Validar actualización en conductores
      expect(mockUpdateConductor).toHaveBeenCalledWith(
        expect.objectContaining({
          licencia_conduccion: '1098765432',
          vencimiento_licencia: '2030-05-15',
          estado_verificacion: 'pendiente',
          estado_disponibilidad: 'inactivo',
        }),
      );
    });

    it('debe procesar exitosamente licencia colombiana con categorías y vigencias en extra_fields (dl_class_code_b1_to)', async () => {
      const mockUpsertLicencia = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({
          data: { id: 'lic-col-123' },
          error: null,
        }),
      });

      const mockDeleteCategorias = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      const mockInsertCategorias = vi.fn().mockResolvedValue({ error: null });

      const mockUpdateConductor = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      vi.spyOn((service as any).admin, 'from').mockImplementation((table: any) => {
        if (table === 'conductores') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1053860546', rostro_verificado: true },
              error: null,
            }),
            update: mockUpdateConductor,
          } as any;
        }
        if (table === 'categorias_licencia') {
          return {
            select: vi.fn().mockResolvedValue({
              data: catalogCategorias,
              error: null,
            }),
          } as any;
        }
        if (table === 'licencias_conduccion') {
          return {
            select: vi.fn().mockReturnValue({
              ilike: vi.fn().mockReturnValue({
                neq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                }),
              }),
            }),
            upsert: mockUpsertLicencia,
          } as any;
        }
        if (table === 'licencia_categorias_autorizadas') {
          return {
            delete: mockDeleteCategorias,
            insert: mockInsertCategorias,
          } as any;
        }
        return {} as any;
      });

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-col',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            status: 'Approved',
            document_type: "Driver's License",
            document_number: '1053860546',
            expiration_date: null,
            date_of_issue: null,
            front_image: 'https://didit.me/col-front.jpg',
            back_image: 'https://didit.me/col-back.jpg',
            extra_fields: {
              blood_group: 'A+',
              first_surname: 'Diaz',
              second_surname: 'Toro',
              dl_class_code_a2_to: '2033-03-13',
              dl_class_code_b1_to: '2033-03-13',
              dl_class_code_a2_notes: 'MOTOCICLETA Y MOTOTRICICLO DE CUALQUIER CILINDRAJE',
              dl_class_code_b1_notes: 'AUTOMÓVIL, MOTOCARRO, CUATRIMOTO, CAMPERO, CAMIONETA Y MICROBÚS',
            },
          },
        ],
      });

      const res = await service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-col');

      expect(res.resultado).toBe('aprobado');
      expect(res.datos_licencia?.numero_licencia).toBe('1053860546');
      expect(res.datos_licencia?.fecha_vencimiento).toBe('2033-03-13');
      expect(res.datos_licencia?.categorias).toEqual(expect.arrayContaining(['A2', 'B1']));

      expect(mockUpsertLicencia).toHaveBeenCalledWith(
        expect.objectContaining({
          conductor_id: 'cond-1',
          numero_licencia: '1053860546',
          fecha_vencimiento: '2033-03-13',
          foto_frontal_url: 'https://didit.me/col-front.jpg',
          foto_reverso_url: 'https://didit.me/col-back.jpg',
        }),
        { onConflict: 'conductor_id' },
      );

      expect(mockInsertCategorias).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            licencia_id: 'lic-col-123',
            categoria_id: 'cat-b1',
            fecha_vigencia_categoria: '2033-03-13',
          }),
        ]),
      );
    });

    it('debe lanzar BadRequestException si el tipo de documento escaneado no es licencia (document_type)', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_type: 'National Identity Card',
            document_number: '1098765432',
            date_of_expiry: '2030-12-31',
            categories: ['B1'],
          },
        ],
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(/no corresponde a una licencia de conducción/i);
    });

    it('debe lanzar BadRequestException si el país emisor de la licencia no es Colombia (issuing_state)', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
          error: null,
        }),
      } as any);

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_type: "Driver's License",
            issuing_state: 'VEN',
            issuing_state_name: 'Venezuela',
            document_number: '1098765432',
            date_of_expiry: '2030-12-31',
            categories: ['B1'],
          },
        ],
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(/solo se admiten licencias de conducción expedidas en Colombia/i);
    });

    it('debe lanzar ConflictException si la licencia ya pertenece a otra cuenta de conductor (anti-duplicidad)', async () => {
      vi.spyOn((service as any).admin, 'from').mockImplementation((table: any) => {
        if (table === 'conductores') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'cond-1', user_id: 'user-uuid-1', cedula: '1098765432', rostro_verificado: true },
              error: null,
            }),
          } as any;
        }
        if (table === 'licencias_conduccion') {
          return {
            select: vi.fn().mockReturnValue({
              ilike: vi.fn().mockReturnValue({
                neq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'otra-lic-uuid', conductor_id: 'otro-cond-uuid' },
                    error: null,
                  }),
                }),
              }),
            }),
          } as any;
        }
        return {} as any;
      });

      (mockApiClient.getSessionDecision as any).mockResolvedValue({
        session_id: 'sess-lic-123',
        decision: 'Approved',
        vendor_data: 'user-uuid-1',
        id_verifications: [
          {
            document_type: "Driver's License",
            issuing_state: 'COL',
            document_number: '1098765432',
            date_of_expiry: '2030-12-31',
            categories: ['B1'],
          },
        ],
      });

      await expect(
        service.procesarResultadoLicencia(mockConductorUser, 'sess-lic-123'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('procesarWebhookDidit', () => {
    it('debe recibir el payload de webhook y procesar la licencia', async () => {
      const spyProcesar = vi
        .spyOn(service, 'procesarResultadoLicencia')
        .mockResolvedValue({
          session_id: 'sess-lic-99',
          resultado: 'aprobado',
          mensaje: 'ok',
        });

      const res = await service.procesarWebhookDidit({
        session_id: 'sess-lic-99',
        vendor_data: 'user-uuid-1',
      });

      expect(res.received).toBe(true);
      expect(spyProcesar).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-uuid-1', role: 'conductor' }),
        'sess-lic-99',
      );
    });

    it('debe rechazar con UnauthorizedException si DIDIT_WEBHOOK_SECRET está configurado y la firma o secreto no coinciden', async () => {
      (mockConfigService.get as any).mockReturnValue('secret-webhook-prod-123');

      await expect(
        service.procesarWebhookDidit(
          { session_id: 'sess-lic-99', vendor_data: 'user-uuid-1' },
          'firma-invalida',
          'secreto-invalido',
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('debe procesar exitosamente si DIDIT_WEBHOOK_SECRET coincide con x-webhook-secret', async () => {
      (mockConfigService.get as any).mockReturnValue('secret-webhook-prod-123');
      const spyProcesar = vi.spyOn(service, 'procesarResultadoLicencia').mockResolvedValue({
        session_id: 'sess-lic-99',
        resultado: 'aprobado',
        mensaje: 'ok',
      });

      const res = await service.procesarWebhookDidit(
        { session_id: 'sess-lic-99', vendor_data: 'user-uuid-1' },
        undefined,
        'secret-webhook-prod-123',
      );

      expect(res.received).toBe(true);
      expect(spyProcesar).toHaveBeenCalled();
    });

    it('debe procesar exitosamente si el header x-didit-signature coincide con HMAC-SHA256 del payload', async () => {
      const secret = 'secret-webhook-prod-123';
      (mockConfigService.get as any).mockReturnValue(secret);
      const payload = { session_id: 'sess-lic-99', vendor_data: 'user-uuid-1' };
      const signature = crypto
        .createHmac('sha256', secret)
        .update(JSON.stringify(payload))
        .digest('hex');

      const spyProcesar = vi.spyOn(service, 'procesarResultadoLicencia').mockResolvedValue({
        session_id: 'sess-lic-99',
        resultado: 'aprobado',
        mensaje: 'ok',
      });

      const res = await service.procesarWebhookDidit(payload, signature);

      expect(res.received).toBe(true);
      expect(spyProcesar).toHaveBeenCalled();
    });

    it('debe rechazar webhook con UnauthorizedException si no hay secret configurado en producción', async () => {
      (mockConfigService.get as any).mockImplementation((key: string) => {
        if (key === 'DIDIT_WEBHOOK_SECRET') return undefined;
        if (key === 'NODE_ENV') return 'production';
        return undefined;
      });

      await expect(
        service.procesarWebhookDidit({ session_id: 'sess-lic-99', vendor_data: 'user-uuid-1' }),
      ).rejects.toThrow('Firma o secreto de webhook de Didit inválido.');
    });
  });

  describe('actualizarDisponibilidad', () => {
    it('debe rechazar si el usuario no es conductor', async () => {
      const clienteUser: AuthUser = { id: 'u-1', email: 'cli@test.com', role: 'cliente' };
      await expect(service.actualizarDisponibilidad(clienteUser, true)).rejects.toThrow(
        'Solo los conductores pueden gestionar su estado de disponibilidad.',
      );
    });

    it('debe bloquear con ForbiddenException si el conductor intenta ponerse en línea con licencia no aprobada', async () => {
      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: mockConductorUser.id,
            estado_verificacion: 'sin_registrar',
            estado_disponibilidad: 'bloqueado',
          },
          error: null,
        }),
      } as any);

      await expect(service.actualizarDisponibilidad(mockConductorUser, true)).rejects.toThrow(
        'No puedes ponerte en línea: tu perfil de conductor no está verificado (estado actual: sin_registrar).',
      );
    });

    it('debe actualizar a disponible si el conductor tiene estado_verificacion "verificado"', async () => {
      const mockQueryConductor = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: mockConductorUser.id,
            estado_verificacion: 'verificado',
            estado_disponibilidad: 'inactivo',
          },
          error: null,
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      };

      const mockQueryBancario = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'banco-1',
            estado_verificacion: 'aprobado',
            certificacion_bancaria_path: 'certificaciones/cert.pdf',
          },
          error: null,
        }),
      };

      vi.spyOn((service as any).admin, 'from').mockImplementation((table: any) => {
        if (table === 'datos_bancarios') return mockQueryBancario as any;
        return mockQueryConductor as any;
      });

      const res = await service.actualizarDisponibilidad(mockConductorUser, true);
      expect(res.success).toBe(true);
      expect(res.estado_disponibilidad).toBe('disponible');
    });

    it('debe actualizar a disponible si el conductor tiene licencia aprobada', async () => {
      const mockQueryConductor = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: mockConductorUser.id,
            estado_verificacion: 'aprobado',
            estado_disponibilidad: 'inactivo',
          },
          error: null,
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      };

      const mockQueryBancario = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'banco-1',
            estado_verificacion: 'aprobado',
            certificacion_bancaria_path: 'certificaciones/cert.pdf',
          },
          error: null,
        }),
      };

      vi.spyOn((service as any).admin, 'from').mockImplementation((table: any) => {
        if (table === 'datos_bancarios') return mockQueryBancario as any;
        return mockQueryConductor as any;
      });

      const res = await service.actualizarDisponibilidad(mockConductorUser, true);
      expect(res.success).toBe(true);
      expect(res.estado_disponibilidad).toBe('disponible');
    });

    it('debe lanzar ForbiddenException si los datos bancarios están pendientes de aprobación', async () => {
      const mockQueryConductor = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: mockConductorUser.id,
            estado_verificacion: 'aprobado',
            estado_disponibilidad: 'inactivo',
          },
          error: null,
        }),
      };

      const mockQueryBancario = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'banco-1',
            estado_verificacion: 'pendiente',
            certificacion_bancaria_path: 'certificaciones/cert.pdf',
          },
          error: null,
        }),
      };

      vi.spyOn((service as any).admin, 'from').mockImplementation((table: any) => {
        if (table === 'datos_bancarios') return mockQueryBancario as any;
        return mockQueryConductor as any;
      });

      await expect(service.actualizarDisponibilidad(mockConductorUser, true)).rejects.toThrow(
        'tus datos bancarios están pendientes de aprobación por el administrador',
      );
    });

    it('debe permitir pausar disponibilidad a inactivo si no tiene servicios activos', async () => {
      const mockQueryConductores = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: mockConductorUser.id,
            estado_verificacion: 'aprobado',
            estado_disponibilidad: 'disponible',
          },
          error: null,
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      };

      const mockQueryServicios = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      };

      vi.spyOn((service as any).admin, 'from').mockImplementation(((tabla: any) => {
        if (tabla === 'servicios') return mockQueryServicios as any;
        return mockQueryConductores as any;
      }) as any);

      const res = await service.actualizarDisponibilidad(mockConductorUser, false);
      expect(res.success).toBe(true);
      expect(res.estado_disponibilidad).toBe('inactivo');
    });

    it('debe rechazar con ConflictException si intenta pausar disponibilidad con un servicio en curso (HU11)', async () => {
      const mockQueryConductores = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: mockConductorUser.id,
            estado_verificacion: 'aprobado',
            estado_disponibilidad: 'disponible',
          },
          error: null,
        }),
      };

      const mockQueryServicios = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: [{ id: 'srv-1', estado: 'en_camino_recogida' }],
          error: null,
        }),
      };

      vi.spyOn((service as any).admin, 'from').mockImplementation(((tabla: any) => {
        if (tabla === 'servicios') return mockQueryServicios as any;
        return mockQueryConductores as any;
      }) as any);

      await expect(service.actualizarDisponibilidad(mockConductorUser, false)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('obtenerServicioActivo (HU11)', () => {
    it('rechaza si el usuario no tiene rol conductor', async () => {
      const clienteUser: AuthUser = { id: 'u-1', email: 'cli@test.com', role: 'cliente' };
      await expect(service.obtenerServicioActivo(clienteUser)).rejects.toThrow(ForbiddenException);
    });

    it('retorna el servicio activo cuando existe', async () => {
      const mockQueryConductores = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'cond-1',
            user_id: mockConductorUser.id,
            estado_verificacion: 'aprobado',
            estado_disponibilidad: 'disponible',
          },
          error: null,
        }),
      };

      const mockQueryServicios = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'srv-123',
            estado: 'en_camino_lavadero',
            direccion_recogida: 'Calle 100 # 15-20',
          },
          error: null,
        }),
      };

      vi.spyOn((service as any).admin, 'from').mockImplementation(((tabla: any) => {
        if (tabla === 'servicios') return mockQueryServicios as any;
        return mockQueryConductores as any;
      }) as any);

      const res = await service.obtenerServicioActivo(mockConductorUser);
      expect(res.conductor_id).toBe('cond-1');
      expect(res.servicio?.id).toBe('srv-123');
      expect(res.servicio?.estado).toBe('en_camino_lavadero');
    });
  });
});

// HU44 · RF-15 — «Ponerse en línea» exige la foto de perfil (detrás del interruptor). Pausar nunca la exige.
describe('DiditLicenciaService.actualizarDisponibilidad · foto obligatoria (HU44, RF-15)', () => {
  const conductor: AuthUser = { id: 'user-uuid-1', email: 'conductor@lavacarti.com', role: 'conductor' };

  function armar(fotoConductor: { exigirParaPonerseEnLinea: (id: string) => Promise<void> } | undefined) {
    const config = {
      getOrThrow: vi.fn((k: string) => (k === 'SUPABASE_URL' ? 'https://test.supabase.co' : 'test_service_key')),
      get: vi.fn(() => undefined),
    } as unknown as ConfigService;
    const servicio = new DiditLicenciaService({} as DiditApiClient, config, undefined, fotoConductor as never);
    const actualizar = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    vi.spyOn((servicio as any).admin, 'from').mockImplementation(((tabla: string) => {
      if (tabla === 'conductores') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'cond-1', user_id: 'user-uuid-1', estado_verificacion: 'verificado', estado_disponibilidad: 'inactivo' }, error: null }) }) }),
          update: actualizar,
        };
      }
      if (tabla === 'datos_bancarios') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'b1', estado_verificacion: 'aprobado', certificacion_bancaria_path: 'x.pdf' } }) }) }) };
      }
      return { select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data: [], error: null }) }) }) }) };
    }) as any);
    return { servicio, actualizar };
  }

  it('sin la regla (dependencia ausente o apagada): se pone en línea como siempre', async () => {
    const { servicio, actualizar } = armar(undefined);
    await expect(servicio.actualizarDisponibilidad(conductor, true)).resolves.toEqual({ success: true, estado_disponibilidad: 'disponible' });
    expect(actualizar).toHaveBeenCalledWith({ estado_disponibilidad: 'disponible' });
  });

  it('con la regla y foto: se pone en línea, y la consulta usa el id del TOKEN', async () => {
    const exigir = vi.fn().mockResolvedValue(undefined);
    const { servicio } = armar({ exigirParaPonerseEnLinea: exigir });
    await expect(servicio.actualizarDisponibilidad(conductor, true)).resolves.toMatchObject({ estado_disponibilidad: 'disponible' });
    expect(exigir).toHaveBeenCalledWith('user-uuid-1');
  });

  it('con la regla y sin foto: no se pone en línea y no se escribe nada', async () => {
    const { servicio, actualizar } = armar({
      exigirParaPonerseEnLinea: vi.fn().mockRejectedValue(new ForbiddenException('No puedes ponerte en línea: debes subir tu foto de perfil.')),
    });
    await expect(servicio.actualizarDisponibilidad(conductor, true)).rejects.toThrow(/foto de perfil/);
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('pausar (fuera de línea) nunca exige la foto', async () => {
    const exigir = vi.fn().mockRejectedValue(new ForbiddenException('sin foto'));
    const { servicio, actualizar } = armar({ exigirParaPonerseEnLinea: exigir });
    await expect(servicio.actualizarDisponibilidad(conductor, false)).resolves.toEqual({ success: true, estado_disponibilidad: 'inactivo' });
    expect(exigir).not.toHaveBeenCalled();
    expect(actualizar).toHaveBeenCalled();
  });
});
