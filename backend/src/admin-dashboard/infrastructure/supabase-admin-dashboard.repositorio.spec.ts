import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { SupabaseAdminDashboardRepositorio } from './supabase-admin-dashboard.repositorio.js';

// HU19 (hallazgo de auditoría): un desacuerdo del cliente con el reporte COMPARATIVO queda escalado y el administrador tiene que enterarse. La alerta «reporte_escalado» del
// panel (HU26) ya mostraba los escalados del reporte INICIAL (HU15); ahora suma los del comparativo. Se prueba con una base simulada que registra qué se le pregunta.
type Llamada = { tabla: string; columnas: string; not: unknown[][]; eq: unknown[][]; limit: number | null };

function repositorioConBase(filasPorTabla: Record<string, unknown[]>) {
  const llamadas: Llamada[] = [];
  const base = {
    from: (tabla: string) => ({
      select: (columnas: string) => {
        const llamada: Llamada = { tabla, columnas, not: [], eq: [], limit: null };
        llamadas.push(llamada);
        const q = Promise.resolve({ data: filasPorTabla[tabla] ?? [], error: null }) as Promise<unknown> & Record<'not' | 'eq' | 'order' | 'limit', (...a: unknown[]) => unknown>;
        q.not = (...a) => (llamada.not.push(a), q);
        q.eq = (...a) => (llamada.eq.push(a), q);
        q.order = () => q;
        q.limit = (n) => ((llamada.limit = n as number), q);
        return q;
      },
    }),
  };
  const config = { getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://prueba.invalid' : 'llave-de-prueba') } as unknown as ConfigService;
  const mockCrypto = {} as any;
  const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto);
  (repo as unknown as { db: unknown }).db = base;
  return { repo, llamadas };
}

describe('HU26 + HU19 · alertasReportesEscalados', () => {
  it('suma los desacuerdos del reporte comparativo a los escalados del reporte inicial, del más reciente al más antiguo', async () => {
    const { repo } = repositorioConBase({
      reportes_estado_inicial: [{ id: 'r1', servicio_id: 'serv-inicial', estado: 'con_discrepancia', ronda: 2, escalado_at: '2026-10-20T10:00:00Z' }],
      reportes_comparativos: [{ id: 'c1', servicio_id: 'serv-comparativo', estado: 'con_desacuerdo', escalado_at: '2026-10-24T09:00:00Z' }],
    });
    const alertas = await repo.alertasReportesEscalados();
    expect(alertas.map((a) => a.servicioId)).toEqual(['serv-comparativo', 'serv-inicial']);
    expect(alertas[0]).toMatchObject({ tipo: 'reporte_escalado', severidad: 'alta', detectadaAt: '2026-10-24T09:00:00Z', conductorId: null, destino: 'detalle_servicio' });
    expect(alertas[0]!.motivo).toMatch(/comparativo/i);
    expect(alertas[0]!.motivo).toMatch(/administrador/i);
    expect(alertas[1]!.motivo).toMatch(/ronda 2/);
  });

  it('del comparativo solo pregunta por los desacuerdos escalados y sin resolver (con_desacuerdo y escalado_at)', async () => {
    const { repo, llamadas } = repositorioConBase({});
    await repo.alertasReportesEscalados();
    const c = llamadas.find((l) => l.tabla === 'reportes_comparativos')!;
    expect(c).toBeDefined();
    expect(c.not).toContainEqual(['escalado_at', 'is', null]);
    expect(c.eq).toContainEqual(['estado', 'con_desacuerdo']);
    expect(c.limit).toBe(100);
    expect(c.columnas).not.toMatch(/comentario|motivo_resolucion/);
  });

  it('sin escalados en ninguno de los dos reportes no hay alertas', async () => {
    const { repo } = repositorioConBase({});
    await expect(repo.alertasReportesEscalados()).resolves.toEqual([]);
  });

  it('un error al leer el comparativo se propaga con solo el código de la base', async () => {
    const { repo } = repositorioConBase({});
    (repo as unknown as { db: unknown }).db = {
      from: (tabla: string) => ({
        select: () => {
          const resultado = tabla === 'reportes_comparativos' ? { data: null, error: { code: '42P01' } } : { data: [], error: null };
          const q = Promise.resolve(resultado) as Promise<unknown> & Record<'not' | 'eq' | 'order' | 'limit', () => unknown>;
          q.not = q.eq = q.order = q.limit = () => q;
          return q;
        },
      }),
    };
    await expect(repo.alertasReportesEscalados()).rejects.toThrow('42P01');
  });
});

describe('HU24 · Métodos de gestión administrativa de lavaderos', () => {
  const config = { getOrThrow: () => 'https://prueba.test' } as unknown as ConfigService;
  const mockCrypto = {
    encriptar: (v: string) => `enc:${v}`,
    enmascarar: (v: string) => `••••${v.slice(-4)}`,
  };

  it('crearLavadero inserta el establecimiento con usuario_id null para lavaderos institucionales', async () => {
    let payloadInsertado: Record<string, unknown> | null = null;
    const mockDb = {
      from: () => ({
        insert: (payload: Record<string, unknown>) => {
          payloadInsertado = payload;
          return {
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: {
                    id: 'lav-inst-1',
                    nombre: payload.nombre,
                    usuario_id: null,
                    estado: 'activo',
                    visible_en_catalogo: true,
                  },
                  error: null,
                }),
            }),
          };
        },
      }),
    };

    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    const res = await repo.crearLavadero({
      nombre: 'AutoSpa Institucional',
      direccion: 'Cra 23',
    });

    expect(res.id).toBe('lav-inst-1');
    expect(res.nombre).toBe('AutoSpa Institucional');
    expect(payloadInsertado).toMatchObject({
      nombre: 'AutoSpa Institucional',
      usuario_id: null,
      estado: 'activo',
      visible_en_catalogo: true,
    });
  });

  it('actualizarLavadero actualiza únicamente los campos provistos', async () => {
    let camposActualizados: Record<string, unknown> | null = null;
    const mockDb = {
      from: () => ({
        update: (campos: Record<string, unknown>) => {
          camposActualizados = campos;
          return {
            eq: () => ({
              select: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: { id: 'lav-inst-1', nombre: 'Nuevo Nombre', telefono: '3101234567' },
                    error: null,
                  }),
              }),
            }),
          };
        },
      }),
    };

    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    const res = await repo.actualizarLavadero('lav-inst-1', {
      nombre: 'Nuevo Nombre',
      telefono: '3101234567',
    });

    expect(res?.nombre).toBe('Nuevo Nombre');
    expect(camposActualizados).toEqual({
      nombre: 'Nuevo Nombre',
      telefono: '3101234567',
    });
  });

  it('listarTiposPorLavadero devuelve la lista ordenada de tipos de lavado', async () => {
    const mockDb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () =>
              Promise.resolve({
                data: [
                  { id: 't1', nombre: 'Básico', precio_base: 25000, duracion_minutos: 30, lavadero_id: 'l1', activo: true },
                ],
                error: null,
              }),
          }),
        }),
      }),
    };

    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    const tipos = await repo.listarTiposPorLavadero('l1');
    expect(tipos).toHaveLength(1);
    expect(tipos[0].nombre).toBe('Básico');
    expect(tipos[0].precioBase).toBe(25000);
  });

  it('guardarDatosBancariosLavadero asocia por lavadero_id si usuario_id es null', async () => {
    let payloadGuardado: Record<string, unknown> | null = null;
    const mockDb = {
      from: (tabla: string) => {
        if (tabla === 'lavaderos') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { id: 'l-inst', usuario_id: null }, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
          insert: (payload: Record<string, unknown>) => {
            payloadGuardado = payload;
            return {
              select: () => ({
                single: () =>
                  Promise.resolve({
                    data: {
                      id: 'banc-1',
                      titular_nombre: payload.titular_nombre,
                      numero_cuenta_mascara: payload.numero_cuenta_mascara,
                    },
                    error: null,
                  }),
              }),
            };
          },
        };
      },
    };

    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    const res = await repo.guardarDatosBancariosLavadero('l-inst', {
      titularNombre: 'AutoSpa Centro SAS',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456-1',
      banco: 'Bancolombia',
      tipoCuenta: 'Ahorros',
      numeroCuenta: '1234567890',
    });

    expect(res.id).toBe('banc-1');
    expect(payloadGuardado).toMatchObject({
      lavadero_id: 'l-inst',
      usuario_id: null,
      numero_cuenta_enc: 'enc:1234567890',
      numero_cuenta_mascara: '••••7890',
    });
  });
});

describe('HUM3 · listarConductoresDisponiblesEnVivo', () => {
  it('mapea correctamente los datos cuando la función RPC responde exitosamente', async () => {
    const config = { getOrThrow: (c: string) => (c === 'SUPABASE_URL' ? 'https://prueba.invalid' : 'llave') } as unknown as ConfigService;
    const mockRpcData = [
      {
        conductor_id: 'cond-uuid-1',
        nombre: 'Mario',
        apellido: 'Bros',
        telefono: '3119876543',
        estado_disponibilidad: 'disponible',
        latitud: 5.06889,
        longitud: -75.51738,
        ultima_actualizacion: '2026-11-01T12:00:00Z',
      },
    ];
    const mockDb = {
      rpc: (nombre: string) => {
        expect(nombre).toBe('obtener_conductores_disponibles_mapa');
        return Promise.resolve({ data: mockRpcData, error: null });
      },
    };
    const repo = new SupabaseAdminDashboardRepositorio(config, {} as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    const res = await repo.listarConductoresDisponiblesEnVivo();
    expect(res).toEqual([
      {
        id: 'cond-uuid-1',
        nombreCompleto: 'Mario Bros',
        telefono: '3119876543',
        estadoDisponibilidad: 'disponible',
        latitud: 5.06889,
        longitud: -75.51738,
        ultimaActualizacion: '2026-11-01T12:00:00Z',
      },
    ]);
  });

  it('filtra registros con coordenadas nulas, indefinidas o no numéricas provenientes de la RPC', async () => {
    const config = { getOrThrow: (c: string) => (c === 'SUPABASE_URL' ? 'https://prueba.invalid' : 'llave') } as unknown as ConfigService;
    const mockRpcData = [
      {
        conductor_id: 'cond-valido',
        nombre: 'Valido',
        apellido: 'Ok',
        latitud: 5.06889,
        longitud: -75.51738,
      },
      {
        conductor_id: 'cond-sin-coords',
        nombre: 'SinCoords',
        latitud: null,
        longitud: null,
      },
      {
        conductor_id: 'cond-nan',
        nombre: 'NanCoords',
        latitud: 'invalido',
        longitud: -75.51738,
      },
      {
        conductor_id: null,
        nombre: 'SinId',
        latitud: 5.06889,
        longitud: -75.51738,
      },
    ];
    const mockDb = {
      rpc: () => Promise.resolve({ data: mockRpcData, error: null }),
    };
    const repo = new SupabaseAdminDashboardRepositorio(config, {} as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    const res = await repo.listarConductoresDisponiblesEnVivo();
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('cond-valido');
    expect(res[0].latitud).toBe(5.06889);
    expect(res[0].longitud).toBe(-75.51738);
  });

  it('ejecuta fallback filtrando disponibles y verificados si la RPC falla', async () => {
    const config = { getOrThrow: (c: string) => (c === 'SUPABASE_URL' ? 'https://prueba.invalid' : 'llave') } as unknown as ConfigService;
    const filtrosAplicados: { col: string; val: unknown }[] = [];

    const mockDb = {
      rpc: () => Promise.resolve({ data: null, error: { message: 'function not found' } }),
      from: (tabla: string) => {
        if (tabla === 'conductores') {
          return {
            select: () => {
              const q = Promise.resolve({
                data: [
                  {
                    id: 'cond-2',
                    nombre: 'Luigi',
                    apellido: 'Bros',
                    telefono: '3001112233',
                    estado_disponibilidad: 'disponible',
                  },
                ],
                error: null,
              }) as Promise<unknown> & { eq: (col: string, val: unknown) => unknown };
              q.eq = (col: string, val: unknown) => {
                filtrosAplicados.push({ col, val });
                return q;
              };
              return q;
            },
          };
        }
        if (tabla === 'ubicaciones_conductor') {
          return {
            select: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: () =>
                      Promise.resolve({
                        data: { latitud: 5.07, longitud: -75.51, created_at: '2026-11-01T12:05:00Z' },
                        error: null,
                      }),
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error('Tabla inesperada ' + tabla);
      },
    };

    const repo = new SupabaseAdminDashboardRepositorio(config, {} as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    const res = await repo.listarConductoresDisponiblesEnVivo();

    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      id: 'cond-2',
      nombreCompleto: 'Luigi Bros',
      estadoDisponibilidad: 'disponible',
      latitud: 5.07,
      longitud: -75.51,
    });
    expect(filtrosAplicados).toContainEqual({ col: 'estado_disponibilidad', val: 'disponible' });
    expect(filtrosAplicados).toContainEqual({ col: 'estado_verificacion', val: 'verificado' });
  });
});

describe('HU-M5 · Búsqueda sanitizada y filtros en repositorios (Conductores, Clientes, Vehículos)', () => {
  const config = { getOrThrow: () => 'https://prueba.test' } as unknown as ConfigService;
  const mockCrypto = {
    encriptar: (v: string) => `enc:${v}`,
    enmascarar: (v: string) => `••••${v.slice(-4)}`,
  };

  function crearMockDb() {
    const llamadas: { metodo: string; args: unknown[] }[] = [];
    const consultaMock: any = {};
    const chainMethods = ['select', 'eq', 'or', 'order'];
    for (const m of chainMethods) {
      consultaMock[m] = (...args: unknown[]) => {
        llamadas.push({ metodo: m, args });
        return consultaMock;
      };
    }
    consultaMock.range = (...args: unknown[]) => {
      llamadas.push({ metodo: 'range', args });
      return Promise.resolve({ data: [], error: null, count: 0 });
    };

    const mockDb = {
      from: (tabla: string) => {
        llamadas.push({ metodo: 'from', args: [tabla] });
        return consultaMock;
      },
    };
    return { mockDb, llamadas };
  }

  it('listarConductores sanitiza caracteres PostgREST y aplica filtros de estado y disponibilidad', async () => {
    const { mockDb, llamadas } = crearMockDb();
    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    await repo.listarConductores('verificado', { page: 1, limit: 15 }, 'Juan, %Pedro"', 'disponible');

    const llamadaTabla = llamadas.find((l) => l.metodo === 'from');
    expect(llamadaTabla?.args).toEqual(['conductores']);

    const llamadasEq = llamadas.filter((l) => l.metodo === 'eq');
    expect(llamadasEq).toContainEqual({ metodo: 'eq', args: ['estado_verificacion', 'verificado'] });
    expect(llamadasEq).toContainEqual({ metodo: 'eq', args: ['estado_disponibilidad', 'disponible'] });

    const llamadaOr = llamadas.find((l) => l.metodo === 'or');
    expect(llamadaOr?.args[0]).toBe('nombre.ilike.%Juan Pedro%,apellido.ilike.%Juan Pedro%,cedula.ilike.%Juan Pedro%,telefono.ilike.%Juan Pedro%');
  });

  it('listarConductores no invoca .or(...) si el término de búsqueda solo contenía caracteres especiales', async () => {
    const { mockDb, llamadas } = crearMockDb();
    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    await repo.listarConductores(undefined, { page: 1, limit: 15 }, '  %,,"()\'  ', undefined);

    const llamadaOr = llamadas.find((l) => l.metodo === 'or');
    expect(llamadaOr).toBeUndefined();
  });

  it('listarClientes sanitiza búsqueda y aplica filtro verificado', async () => {
    const { mockDb, llamadas } = crearMockDb();
    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    await repo.listarClientes({ page: 2, limit: 10 }, 'Carlos% "Gomez', 'verificado');

    expect(llamadas[0]).toEqual({ metodo: 'from', args: ['clientes'] });
    const llamadaEq = llamadas.find((l) => l.metodo === 'eq');
    expect(llamadaEq).toEqual({ metodo: 'eq', args: ['rostro_verificado', true] });

    const llamadaOr = llamadas.find((l) => l.metodo === 'or');
    expect(llamadaOr?.args[0]).toBe('nombre.ilike.%Carlos Gomez%,apellido.ilike.%Carlos Gomez%,correo.ilike.%Carlos Gomez%,cedula.ilike.%Carlos Gomez%,telefono.ilike.%Carlos Gomez%');

    const llamadaRange = llamadas.find((l) => l.metodo === 'range');
    expect(llamadaRange?.args).toEqual([10, 19]);
  });

  it('listarClientes aplica filtro sin_verificar mediante cláusula .or', async () => {
    const { mockDb, llamadas } = crearMockDb();
    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    await repo.listarClientes({ page: 1, limit: 15 }, undefined, 'sin_verificar');

    const llamadasOr = llamadas.filter((l) => l.metodo === 'or');
    expect(llamadasOr.some((l) => l.args[0] === 'rostro_verificado.is.null,rostro_verificado.eq.false')).toBe(true);
  });

  it('listarVehiculos sanitiza término de búsqueda y consulta placa, marca, linea y color', async () => {
    const { mockDb, llamadas } = crearMockDb();
    const repo = new SupabaseAdminDashboardRepositorio(config, mockCrypto as any);
    (repo as unknown as { db: unknown }).db = mockDb;

    await repo.listarVehiculos({ page: 1, limit: 20 }, 'ABC-(123)%"');

    expect(llamadas[0]).toEqual({ metodo: 'from', args: ['vehiculos'] });
    const llamadaOr = llamadas.find((l) => l.metodo === 'or');
    expect(llamadaOr?.args[0]).toBe('placa.ilike.%ABC-123%,marca.ilike.%ABC-123%,linea.ilike.%ABC-123%,color.ilike.%ABC-123%');
  });

  describe('HU41 · Auditoría Bancaria y Nómina en Repositorio', () => {
    it('aprobarCuentaBancaria reactiva lavadero operativo y descifra numeroCuenta', async () => {
      let lavaderoActualizado: Record<string, unknown> | null = null;
      const mockDb = {
        from: (tabla: string) => {
          if (tabla === 'datos_bancarios') {
            return {
              update: () => ({
                eq: () => ({
                  select: () => ({
                    single: () =>
                      Promise.resolve({
                        data: {
                          id: 'cta-lav-1',
                          usuario_id: 'usr-lav-1',
                          lavadero_id: 'lav-1',
                          rol: 'lavadero',
                          titular_nombre: 'Lavadero El Sol',
                          tipo_documento: 'NIT',
                          numero_documento: '900888777-1',
                          banco: 'Bancolombia',
                          tipo_cuenta: 'Ahorros',
                          numero_cuenta_enc: 'enc:987654321',
                          numero_cuenta_mascara: '••••4321',
                          estado_verificacion: 'aprobado',
                          correo_notificacion: 'lav@ejemplo.com',
                        },
                        error: null,
                      }),
                  }),
                }),
              }),
            };
          }
          if (tabla === 'lavaderos') {
            return {
              update: (fields: Record<string, unknown>) => {
                lavaderoActualizado = fields;
                return {
                  eq: () => Promise.resolve({ data: null, error: null }),
                };
              },
            };
          }
          return {};
        },
      };

      const repo = new SupabaseAdminDashboardRepositorio(config, {
        ...mockCrypto,
        descifrar: (v: string) => `descifrado:${v}`,
      } as any);
      (repo as unknown as { db: unknown }).db = mockDb;

      const resultado = await repo.aprobarCuentaBancaria('cta-lav-1', 'admin-id-123');

      expect(resultado.estadoVerificacion).toBe('aprobado');
      expect(resultado.numeroCuenta).toBe('descifrado:enc:987654321');
      expect(lavaderoActualizado).toEqual({ estado: 'activo', visible_en_catalogo: true });
    });

    it('aprobarCuentaBancaria reactiva disponibilidad operativa del conductor', async () => {
      let conductorActualizado: Record<string, unknown> | null = null;
      const mockDb = {
        from: (tabla: string) => {
          if (tabla === 'datos_bancarios') {
            return {
              update: () => ({
                eq: () => ({
                  select: () => ({
                    single: () =>
                      Promise.resolve({
                        data: {
                          id: 'cta-cond-1',
                          usuario_id: 'usr-cond-1',
                          lavadero_id: null,
                          rol: 'conductor',
                          titular_nombre: 'Conductor Test',
                          tipo_documento: 'CC',
                          numero_documento: '10203040',
                          banco: 'Nequi',
                          tipo_cuenta: 'Ahorros',
                          numero_cuenta_enc: 'enc:3001234567',
                          numero_cuenta_mascara: '••••4567',
                          estado_verificacion: 'aprobado',
                          correo_notificacion: 'cond@ejemplo.com',
                        },
                        error: null,
                      }),
                  }),
                }),
              }),
            };
          }
          if (tabla === 'conductores') {
            return {
              update: (fields: Record<string, unknown>) => {
                conductorActualizado = fields;
                return {
                  eq: () => Promise.resolve({ data: null, error: null }),
                };
              },
            };
          }
          return {};
        },
      };

      const repo = new SupabaseAdminDashboardRepositorio(config, {
        ...mockCrypto,
        descifrar: (v: string) => `descifrado:${v}`,
      } as any);
      (repo as unknown as { db: unknown }).db = mockDb;

      const resultado = await repo.aprobarCuentaBancaria('cta-cond-1', 'admin-id-456');

      expect(resultado.estadoVerificacion).toBe('aprobado');
      expect(resultado.numeroCuenta).toBe('descifrado:enc:3001234567');
      expect(conductorActualizado).toEqual({ estado_disponibilidad: 'disponible' });
    });
  });
});

