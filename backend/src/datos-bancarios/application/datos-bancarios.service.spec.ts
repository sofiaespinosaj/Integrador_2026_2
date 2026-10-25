import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatosBancariosService } from './datos-bancarios.service.js';
import { CryptoBancarioService } from './crypto-bancario.service.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { RegistrarDatosBancariosDto } from '../presentation/dto/registrar-datos-bancarios.dto.js';

describe('DatosBancariosService', () => {
  let service: DatosBancariosService;
  let crypto: CryptoBancarioService;

  const mockAdmin = {
    from: vi.fn(),
    storage: {
      from: vi.fn().mockReturnValue({
        createSignedUrl: vi.fn().mockResolvedValue({
          data: { signedUrl: 'https://test/cert.pdf' },
          error: null,
        }),
      }),
    },
    auth: {
      admin: {
        getUserById: vi.fn(),
      },
    },
  };

  const CLAVE_TEST = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const config = new ConfigService({
    SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
    BANCARIO_ENCRYPTION_KEY: CLAVE_TEST,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockAdmin.from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: async () => ({ error: null }),
      update: () => ({
        eq: async () => ({ error: null }),
      }),
    }));
    crypto = new CryptoBancarioService(config);
    service = new DatosBancariosService(config, crypto);
    // Asignar el mock admin
    (service as any).admin = mockAdmin;
  });

  const conductorUser: AuthUser = {
    id: 'user-cond-1',
    role: 'conductor',
  } as unknown as AuthUser;

  const lavaderoUser: AuthUser = {
    id: 'user-lav-1',
    role: 'lavadero',
  } as unknown as AuthUser;

  const dtoValidoConductor: RegistrarDatosBancariosDto = {
    titular_nombre: 'Carlos Gómez Restrepo',
    tipo_documento: 'CC',
    numero_documento: '1020304050',
    banco: 'Bancolombia',
    tipo_cuenta: 'Ahorros',
    numero_cuenta: '12345678901',
    confirmacion_cuenta: '12345678901',
    correo_notificacion: 'carlos@ejemplo.com',
  };

  it('rechaza si el número de cuenta y la confirmación no coinciden', async () => {
    const dtoInvalido = {
      ...dtoValidoConductor,
      confirmacion_cuenta: '99999999999',
    };

    await expect(
      service.registrarOActualizar(conductorUser, dtoInvalido),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza si es Nequi y el número de cuenta no tiene formato de celular (10 dígitos iniciando en 3)', async () => {
    const dtoNequiInvalido = {
      ...dtoValidoConductor,
      banco: 'Nequi' as any,
      numero_cuenta: '12345678',
      confirmacion_cuenta: '12345678',
    };

    await expect(
      service.registrarOActualizar(conductorUser, dtoNequiInvalido),
    ).rejects.toThrow(BadRequestException);
  });

  it('valida regla antifraude: rechaza si el documento no coincide con la cédula registrada del conductor', async () => {
    mockAdmin.from.mockImplementation((tabla: string) => {
      if (tabla === 'conductores') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'c-1',
                  nombre: 'Carlos',
                  apellido: 'Gómez Restrepo',
                  cedula: '9876543210', // Cédula diferente en base de datos
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    });

    await expect(
      service.registrarOActualizar(conductorUser, dtoValidoConductor),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('valida regla antifraude: rechaza si el NIT no coincide con el lavadero registrado', async () => {
    const dtoLavadero: RegistrarDatosBancariosDto = {
      titular_nombre: 'Lavadero El Sol SAS',
      tipo_documento: 'NIT',
      numero_documento: '901234567',
      banco: 'Banco de Bogotá',
      tipo_cuenta: 'Corriente',
      numero_cuenta: '4567890123',
      confirmacion_cuenta: '4567890123',
      correo_notificacion: 'contacto@lavaderoelsol.com',
    };

    mockAdmin.from.mockImplementation((tabla: string) => {
      if (tabla === 'lavaderos') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'lav-1',
                  nombre: 'Lavadero El Sol',
                  nit: '800111222', // NIT diferente
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    });

    await expect(
      service.registrarOActualizar(lavaderoUser, dtoLavadero),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('permite registrar datos bancarios de lavadero con NIT que contiene puntos y guiones', async () => {
    const dtoLavaderoConGuiones: RegistrarDatosBancariosDto = {
      titular_nombre: 'Lavadero El Sol SAS',
      tipo_documento: 'NIT',
      numero_documento: '901.234.567-8',
      banco: 'Bancolombia',
      tipo_cuenta: 'Corriente',
      numero_cuenta: '4567890123',
      confirmacion_cuenta: '4567890123',
      correo_notificacion: 'contacto@lavaderoelsol.com',
    };

    mockAdmin.from.mockImplementation((tabla: string) => {
      if (tabla === 'lavaderos') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'lav-1',
                  nombre: 'Lavadero El Sol SAS',
                  nit: '901234567-8', // Mismo NIT pero registrado con guión
                },
                error: null,
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (tabla === 'datos_bancarios') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { certificacion_bancaria_path: null },
                error: null,
              }),
            }),
          }),
          upsert: async () => ({ error: null }),
        };
      }
      return { update: () => ({ eq: async () => ({ error: null }) }) };
    });

    const res = await service.registrarOActualizar(lavaderoUser, dtoLavaderoConGuiones);
    expect(res.registrado).toBe(true);
    expect(res.numero_documento).toBe('901.234.567-8');
  });

  it('registra exitosamente los datos bancarios si la identidad coincide', async () => {
    mockAdmin.from.mockImplementation((tabla: string) => {
      if (tabla === 'conductores') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'c-1',
                  nombre: 'Carlos',
                  apellido: 'Gómez Restrepo',
                  cedula: '1020304050',
                },
                error: null,
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (tabla === 'datos_bancarios') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { certificacion_bancaria_path: null },
                error: null,
              }),
            }),
          }),
          upsert: async () => ({ error: null }),
        };
      }
      return { update: () => ({ eq: async () => ({ error: null }) }) };
    });

    const respuesta = await service.registrarOActualizar(
      conductorUser,
      dtoValidoConductor,
    );

    expect(respuesta.registrado).toBe(true);
    expect((respuesta as any).numero_cuenta).toBeUndefined();
    expect(respuesta.numero_cuenta_mascara).toBe('••••8901');
    expect(respuesta.titular_nombre).toBe('Carlos Gómez Restrepo');
    expect(respuesta.estado_verificacion).toBe('pendiente');
  });

  it('permite actualizar datos conservando el número de cuenta y máscara previos si no se envía nuevo número', async () => {
    const encPrevio = crypto.encriptar('98765432100');
    mockAdmin.from.mockImplementation((tabla: string) => {
      if (tabla === 'conductores') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'c-1',
                  nombre: 'Carlos',
                  apellido: 'Gómez Restrepo',
                  cedula: '1020304050',
                },
                error: null,
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (tabla === 'datos_bancarios') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  numero_cuenta_enc: encPrevio,
                  numero_cuenta_mascara: '••••2100',
                  certificacion_bancaria_path: 'cert.pdf',
                },
                error: null,
              }),
            }),
          }),
          upsert: async (payload: any) => {
            expect(payload.numero_cuenta_enc).toBe(encPrevio);
            expect(payload.numero_cuenta_mascara).toBe('••••2100');
            return { error: null };
          },
        };
      }
      return { update: () => ({ eq: async () => ({ error: null }) }) };
    });

    const dtoSinCuenta = {
      ...dtoValidoConductor,
      numero_cuenta: '',
      confirmacion_cuenta: '',
    };

    const res = await service.registrarOActualizar(conductorUser, dtoSinCuenta);
    expect(res.registrado).toBe(true);
    expect(res.numero_cuenta_mascara).toBe('••••2100');
  });

  it('obtenerMiCuenta no expone el número de cuenta plano por seguridad', async () => {
    const enc = crypto.encriptar('12345678901');
    mockAdmin.from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 'b-1',
              titular_nombre: 'Carlos Gómez',
              tipo_documento: 'CC',
              numero_documento: '1020304050',
              banco: 'Bancolombia',
              tipo_cuenta: 'Ahorros',
              numero_cuenta_enc: enc,
              numero_cuenta_mascara: '••••8901',
              correo_notificacion: 'carlos@test.com',
              certificacion_bancaria_path: 'cert.pdf',
              estado_verificacion: 'pendiente',
            },
            error: null,
          }),
        }),
      }),
    }));

    const res = await service.obtenerMiCuenta(conductorUser);
    expect(res.registrado).toBe(true);
    expect((res as any).numero_cuenta).toBeUndefined();
    expect(res.numero_cuenta_mascara).toBe('••••8901');
  });

  it('validarTieneDatosRegistrados devuelve true si está aprobado y tiene certificación', async () => {
    mockAdmin.from.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              id: 'b-1',
              estado_verificacion: 'aprobado',
              certificacion_bancaria_path: 'user-1/cert.pdf',
            },
            error: null,
          }),
        }),
      }),
    }));

    const tiene = await service.validarTieneDatosRegistrados('user-1');
    expect(tiene).toBe(true);
  });

  describe('Seguridad y Blindaje (Auditoría)', () => {
    it('subirCertificacion rechaza archivos con spoofing de mimetype cuando los magic bytes no coinciden', async () => {
      const archivoFalso = {
        buffer: Buffer.from('<script>alert("xss")</script>'),
        mimetype: 'application/pdf',
        originalname: 'ataque.pdf',
        size: 30,
      };

      await expect(
        service.subirCertificacion(conductorUser, archivoFalso),
      ).rejects.toThrow(BadRequestException);
    });

    it('subirCertificacion rechaza si no existe registro bancario previo', async () => {
      const pdfValido = {
        buffer: Buffer.from('%PDF-1.4 contenido binario simulado'),
        mimetype: 'application/pdf',
        originalname: 'certificacion.pdf',
        size: 35,
      };

      mockAdmin.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      });

      await expect(
        service.subirCertificacion(conductorUser, pdfValido),
      ).rejects.toThrow(BadRequestException);
    });

    it('subirCertificacion resetea estado_verificacion a "pendiente" al actualizar el documento', async () => {
      const pdfValido = {
        buffer: Buffer.from('%PDF-1.4 contenido binario simulado'),
        mimetype: 'application/pdf',
        originalname: 'certificacion.pdf',
        size: 35,
      };

      const mockUpload = vi.fn().mockResolvedValue({ error: null });
      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      mockAdmin.storage.from.mockReturnValue({
        upload: mockUpload,
      });
      mockAdmin.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { id: 'reg-1' }, error: null }),
          }),
        }),
        update: mockUpdate,
      });

      const res = await service.subirCertificacion(conductorUser, pdfValido);
      expect(res.success).toBe(true);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          estado_verificacion: 'pendiente',
        }),
      );
    });

    it('CryptoBancarioService lanza error fatal si falta la clave en entorno de producción', () => {
      const configProdSinClave = new ConfigService({
        NODE_ENV: 'production',
        BANCARIO_ENCRYPTION_KEY: '',
      });

      expect(() => new CryptoBancarioService(configProdSinClave)).toThrow(
        /FATAL DE SEGURIDAD/,
      );
    });

    it('rechaza si el archivo excede 5 MB en subirCertificacion', async () => {
      const archivoGigante = {
        buffer: Buffer.from('%PDF-1.4 archivo demasiado grande'),
        mimetype: 'application/pdf',
        originalname: 'cert_grande.pdf',
        size: 6 * 1024 * 1024,
      };

      await expect(
        service.subirCertificacion(conductorUser, archivoGigante),
      ).rejects.toThrow(/excede el tamaño máximo/);
    });

    it('elimina la certificación anterior en Storage al subir un reemplazo', async () => {
      const pdfValido = {
        buffer: Buffer.from('%PDF-1.4 nuevo documento'),
        mimetype: 'application/pdf',
        originalname: 'nuevo.pdf',
        size: 30,
      };

      const mockRemove = vi.fn().mockResolvedValue({ error: null });
      const mockUpload = vi.fn().mockResolvedValue({ error: null });
      mockAdmin.storage.from.mockReturnValue({
        upload: mockUpload,
        remove: mockRemove,
      });

      mockAdmin.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'reg-1', certificacion_bancaria_path: 'user-cond-1/antiguo.pdf' },
              error: null,
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      });

      await service.subirCertificacion(conductorUser, pdfValido);
      expect(mockRemove).toHaveBeenCalledWith(['user-cond-1/antiguo.pdf']);
    });

    it('desactiva la disponibilidad del conductor a "inactivo" cuando se registran datos bancarios', async () => {
      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      mockAdmin.from.mockImplementation((table: string) => {
        if (table === 'conductores') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'cond-1',
                    nombre: 'Carlos',
                    apellido: 'Gómez',
                    cedula: '1020304050',
                  },
                  error: null,
                }),
              }),
            }),
            update: mockUpdate,
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          upsert: async () => ({ error: null }),
          update: mockUpdate,
        };
      });

      await service.registrarOActualizar(conductorUser, dtoValidoConductor);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ estado_disponibilidad: 'inactivo' }),
      );
    });

    it('desactiva estado y visibilidad de lavadero cuando se registran datos bancarios', async () => {
      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      mockAdmin.from.mockImplementation((table: string) => {
        if (table === 'lavaderos') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: 'lav-1',
                    nombre: 'Lavadero Central',
                    nit: '900123456-1',
                  },
                  error: null,
                }),
              }),
            }),
            update: mockUpdate,
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          upsert: async () => ({ error: null }),
          update: mockUpdate,
        };
      });

      const dtoLavadero: RegistrarDatosBancariosDto = {
        ...dtoValidoConductor,
        titular_nombre: 'Lavadero Central S.A.S.',
        tipo_documento: 'NIT',
        numero_documento: '900123456-1',
      };

      await service.registrarOActualizar(lavaderoUser, dtoLavadero);
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ estado: 'inactivo', visible_en_catalogo: false }),
      );
    });

    it('lanza BadRequestException si el conductor no tiene cédula o apellido registrado en su perfil oficial', async () => {
      mockAdmin.from.mockImplementation((table: string) => {
        if (table === 'conductores') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: 'cond-1', nombre: 'Carlos', apellido: null, cedula: null },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          upsert: async () => ({ error: null }),
        };
      });

      await expect(
        service.registrarOActualizar(conductorUser, dtoValidoConductor),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza InternalServerErrorException si la consulta a la BD falla en validación de identidad', async () => {
      mockAdmin.from.mockImplementation((table: string) => {
        if (table === 'conductores') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: null,
                  error: { message: 'Database connection failed' },
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          upsert: async () => ({ error: null }),
        };
      });

      await expect(
        service.registrarOActualizar(conductorUser, dtoValidoConductor),
      ).rejects.toThrow(/Error al consultar el perfil oficial/);
    });

    it('aplica limitador de tasa deslizante tras superar el máximo de intentos en registrarOActualizar', async () => {
      mockAdmin.from.mockImplementation((table: string) => {
        if (table === 'conductores') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: 'cond-1', nombre: 'Carlos', apellido: 'Gómez', cedula: '1020304050' },
                  error: null,
                }),
              }),
            }),
            update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
          upsert: async () => ({ error: null }),
          update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        };
      });

      const usuarioSpam = { id: 'spam-reg-user', role: 'conductor' } as unknown as AuthUser;

      for (let i = 0; i < 5; i++) {
        await service.registrarOActualizar(usuarioSpam, dtoValidoConductor);
      }

      await expect(
        service.registrarOActualizar(usuarioSpam, dtoValidoConductor),
      ).rejects.toThrow(/Demasiados intentos/);
    });
  });
});
