import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos } from './helpers.js';

// Contrato de punta a punta: AppModule con el SupabaseServiciosRepositorio REAL; solo se simula el cliente de
// Supabase. La forma de la fila es la que entrega PostgREST tras INSERT … RETURNING (relación como objeto,
// fechas con «+00:00» y microsegundos, precio numérico).
// Fila REAL capturada de la base (T24): una solicitud creada desde la app, con las columnas completas de
// public.servicios y la relación tipos_lavado como objeto. Solo cliente_id es de relleno: el doble de clientes
// devuelve «cli-1».
const { FILA, insertados } = vi.hoisted(() => ({
  FILA: {
    id: 'ac8e5331-5309-40f7-bb0b-b07864b84c3e',
    estado: 'solicitado',
    precio: 60000,
    cliente_id: 'cli-1',
    created_at: '2026-10-05T01:24:32.250579+00:00',
    updated_at: '2026-10-05T01:24:32.250579+00:00',
    lavadero_id: null,
    vehiculo_id: 'ea284f73-559e-4e84-9b32-32666d0a1d96',
    cancelado_at: null,
    conductor_id: null,
    tipos_lavado: { nombre: 'Lavado Premium' },
    cancelado_por: null,
    tipo_lavado_id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503',
    latitud_entrega: 5.07720658914041,
    latitud_recogida: 5.07720658914041,
    longitud_entrega: -75.5255410368985,
    direccion_entrega: 'cra 5 # 8 -22',
    longitud_recogida: -75.5255410368985,
    direccion_recogida: 'cra 5 # 8 -22',
    fecha_hora_recogida: '2026-10-08T20:30:00+00:00',
    indicaciones_acceso: 'En portería',
    cobro_desplazamiento: false,
    kilometraje_reportado: null,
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
        .useValue({ ahora: () => new Date('2026-10-05T01:24:00.000Z') }),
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
        direccion: 'cra 5 # 8 -22',
        latitud: 5.07720658914041,
        longitud: -75.5255410368985,
        fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
        indicacionesAcceso: 'En portería',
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
      tipoLavado: { id: FILA.tipo_lavado_id, nombre: 'Lavado Premium' },
      precio: 60000,
      vehiculoId: FILA.vehiculo_id,
      direccion: 'cra 5 # 8 -22',
      latitud: 5.07720658914041,
      longitud: -75.5255410368985,
      fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
      indicacionesAcceso: 'En portería',
      creadoAt: '2026-10-05T01:24:32.250Z',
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
      direccion_recogida: 'cra 5 # 8 -22',
      direccion_entrega: 'cra 5 # 8 -22',
      latitud_entrega: 5.07720658914041,
      longitud_entrega: -75.5255410368985,
    });
  });
});
