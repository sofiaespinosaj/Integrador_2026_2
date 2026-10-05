import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos } from './helpers.js';

// Contrato de punta a punta: AppModule con el SupabaseServiciosRepositorio REAL; solo se simula el cliente de
// Supabase. La fila es del ejemplo con la forma que entrega PostgREST tras INSERT … RETURNING (relación como
// objeto, fechas con «+00:00» y microsegundos, precio numérico).
// ⚠ EJEMPLO PROVISIONAL: la tarea T24 lo sustituye por una fila real capturada de la base.
const { FILA, insertados } = vi.hoisted(() => ({
  FILA: {
    id: '3f2b8c1e-6d4a-4b8e-9c1d-2a7e5f0b9d41',
    estado: 'solicitado',
    cliente_id: 'cli-1',
    vehiculo_id: '11111111-1111-4111-8111-111111111111',
    tipo_lavado_id: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca',
    fecha_hora_recogida: '2026-10-07T12:00:00+00:00',
    direccion_recogida: 'Cra 23 # 45-12, torre 2',
    latitud_recogida: 5.0703,
    longitud_recogida: -75.5138,
    indicaciones_acceso: 'Llaves en portería',
    precio: 45000,
    created_at: '2026-10-06T19:10:04.120112+00:00',
    tipos_lavado: { nombre: 'Estándar' },
  },
  insertados: [] as unknown[],
}));

vi.mock('@supabase/supabase-js', () => {
  const construir = (tabla: string) => {
    let esInsert = false;
    const cadena: Record<string, unknown> = {
      select: () => cadena,
      eq: () => cadena,
      insert: (fila: unknown) => {
        esInsert = true;
        insertados.push(fila);
        return cadena;
      },
      not: () => Promise.resolve({ count: 0, error: null }),
      maybeSingle: () => {
        const datos: Record<string, unknown> = {
          clientes: { id: 'cli-1', rostro_verificado: true },
          servicios: null,
          vehiculos: { id: FILA.vehiculo_id },
          tipos_lavado: { id: FILA.tipo_lavado_id },
        };
        return Promise.resolve({ data: datos[tabla] ?? null, error: null });
      },
      single: () => Promise.resolve({ data: esInsert ? FILA : null, error: null }),
    };
    return cadena;
  };
  return { createClient: vi.fn(() => ({ from: construir })) };
});

describe('HU06 contrato de POST /servicios con el repositorio real (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });
  beforeEach(async () => {
    insertados.length = 0;
    app = await crearApp(gatewayFalso(), jwks, reposLegalFalsos({ 'user-1': ACEPTO_TODO }), (builder) =>
      builder
        .overrideProvider(ServiciosGateway)
        .useValue({ getTiposLavado: vi.fn() })
        .overrideProvider(VehiculosRepositorio)
        .useValue({ listarPorUsuario: vi.fn() })
        .overrideProvider(Reloj)
        .useValue({ ahora: () => new Date('2026-10-06T19:10:00.000Z') }),
    );
  });
  afterEach(() => app.close());

  const crear = async () =>
    request(app.getHttpServer())
      .post('/servicios')
      .set('Authorization', `Bearer ${await emitirToken(llave, 'cliente')}`)
      .send({
        id: FILA.id,
        tipoLavadoId: FILA.tipo_lavado_id,
        vehiculoId: FILA.vehiculo_id,
        direccion: 'Cra 23 # 45-12, torre 2',
        latitud: 5.0703,
        longitud: -75.5138,
        fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
        indicacionesAcceso: 'Llaves en portería',
      });

  it('201 con exactamente las claves de la API, precio numérico y fechas ISO en UTC', async () => {
    const res = await crear();
    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(
      ['creadoAt', 'direccion', 'estado', 'fechaHoraRecogida', 'id', 'indicacionesAcceso', 'latitud', 'longitud', 'precio', 'tipoLavado', 'vehiculoId'].sort(),
    );
    expect(Object.keys(res.body.tipoLavado).sort()).toEqual(['id', 'nombre']);
    expect(res.body).toEqual({
      id: FILA.id,
      estado: 'solicitado',
      tipoLavado: { id: FILA.tipo_lavado_id, nombre: 'Estándar' },
      precio: 45000,
      vehiculoId: FILA.vehiculo_id,
      direccion: 'Cra 23 # 45-12, torre 2',
      latitud: 5.0703,
      longitud: -75.5138,
      fechaHoraRecogida: '2026-10-07T12:00:00.000Z',
      indicacionesAcceso: 'Llaves en portería',
      creadoAt: '2026-10-06T19:10:04.120Z',
    });
    expect(typeof res.body.precio).toBe('number');
  });

  it('no deja pasar las claves de la base ni datos de otras personas', async () => {
    const texto = JSON.stringify((await crear()).body);
    for (const clave of ['cliente_id', 'clienteId', 'vehiculo_id', 'tipo_lavado_id', 'direccion_recogida', 'latitud_recogida', 'created_at', 'tipos_lavado', 'precio_base']) {
      expect(texto).not.toContain(clave);
    }
  });

  it('el INSERT al repositorio no lleva precio y copia la recogida a la entrega', async () => {
    await crear();
    expect(insertados).toHaveLength(1);
    const fila = insertados[0] as Record<string, unknown>;
    expect(fila).not.toHaveProperty('precio');
    expect(fila).toMatchObject({
      cliente_id: 'cli-1',
      estado: 'solicitado',
      direccion_recogida: 'Cra 23 # 45-12, torre 2',
      direccion_entrega: 'Cra 23 # 45-12, torre 2',
      latitud_entrega: 5.0703,
      longitud_entrega: -75.5138,
    });
  });
});
