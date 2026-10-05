import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos } from './helpers.js';

// Contrato de punta a punta de lista, detalle, editar y cancelar: AppModule con el SupabaseServiciosRepositorio
// REAL; solo se simula el cliente de Supabase. La fila es la real capturada de la base (T24), con la relación
// del vehículo como la entrega PostgREST (objeto). Solo cliente_id es de relleno: el doble de clientes devuelve «cli-1».
const { FILA, escrituras } = vi.hoisted(() => ({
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
    vehiculos: { placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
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
  escrituras: [] as Array<{ cambio: unknown; filtros: Array<[string, unknown[]]> }>,
}));

vi.mock('@supabase/supabase-js', () => {
  const construir = (tabla: string) => {
    let cambio: unknown;
    const filtros: Array<[string, unknown[]]> = [];
    const respuesta = () => {
      if (tabla === 'clientes') return { id: 'cli-1', rostro_verificado: true };
      return cambio === undefined ? FILA : { ...FILA, ...(cambio as object) };
    };
    const cadena: Record<string, unknown> = {};
    for (const metodo of ['select', 'eq', 'gte', 'not', 'in', 'order']) {
      cadena[metodo] = (...args: unknown[]) => {
        filtros.push([metodo, args]);
        return cadena;
      };
    }
    cadena.update = (c: unknown) => {
      cambio = c;
      escrituras.push({ cambio: c, filtros });
      return cadena;
    };
    cadena.maybeSingle = () => Promise.resolve({ data: respuesta(), error: null });
    cadena.limit = () => Promise.resolve({ data: [FILA], error: null });
    return cadena;
  };
  return { createClient: vi.fn(() => ({ from: construir })) };
});

const CLAVES = [
  'acciones',
  'creadoAt',
  'direccion',
  'estado',
  'fechaHoraRecogida',
  'id',
  'indicacionesAcceso',
  'precio',
  'tipoLavado',
  'vehiculo',
];

describe('HU06 contrato de consultar, editar y cancelar con el repositorio real (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });
  beforeEach(async () => {
    escrituras.length = 0;
    app = await crearApp(gatewayFalso(), jwks, reposLegalFalsos({ 'user-1': ACEPTO_TODO }), (builder) =>
      builder
        .overrideProvider(ServiciosGateway)
        .useValue({ getTiposLavado: vi.fn() })
        .overrideProvider(VehiculosRepositorio)
        .useValue({ listarPorUsuario: vi.fn() })
        .overrideProvider(Reloj)
        // Misma hora de la fila real: faltan más de 3 días para la recogida.
        .useValue({ ahora: () => new Date('2026-10-05T01:24:40.000Z') }),
    );
  });
  afterEach(() => app.close());

  const llamar = async (metodo: 'get' | 'patch' | 'post', ruta: string, cuerpo?: object) => {
    const peticion = request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${await emitirToken(llave, 'cliente')}`);
    return cuerpo ? peticion.send(cuerpo) : peticion;
  };

  const esperado = {
    id: FILA.id,
    estado: 'solicitado',
    tipoLavado: { id: FILA.tipo_lavado_id, nombre: 'Lavado Premium' },
    precio: 60000,
    vehiculo: { id: FILA.vehiculo_id, placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
    direccion: 'cra 5 # 8 -22',
    fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
    indicacionesAcceso: 'En portería',
    creadoAt: '2026-10-05T01:24:32.250Z',
    acciones: { puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null },
  };

  it('GET /servicios/:id: claves exactas, precio numérico y fechas ISO en UTC', async () => {
    const res = await llamar('get', `/servicios/${FILA.id}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(CLAVES);
    expect(Object.keys(res.body.vehiculo).sort()).toEqual(['id', 'linea', 'marca', 'placa']);
    expect(res.body).toEqual(esperado);
    expect(typeof res.body.precio).toBe('number');
  });

  it('GET /servicios: una lista con la misma forma', async () => {
    const res = await llamar('get', '/servicios');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([esperado]);
  });

  it('no deja pasar las claves de la base ni datos de otras personas en ninguna respuesta', async () => {
    const respuestas = [
      await llamar('get', `/servicios/${FILA.id}`),
      await llamar('get', '/servicios'),
      await llamar('patch', `/servicios/${FILA.id}`, { indicacionesAcceso: 'Timbre 2' }),
      await llamar('post', `/servicios/${FILA.id}/cancelar`),
    ];
    for (const res of respuestas) {
      const texto = JSON.stringify(res.body);
      for (const clave of [
        'cliente_id',
        'clienteId',
        'vehiculo_id',
        'tipo_lavado_id',
        'direccion_recogida',
        'latitud',
        'longitud',
        'conductor',
        'lavadero',
        'created_at',
        'tipos_lavado',
        'vehiculos',
        'precio_base',
        'cobro_desplazamiento',
        'kilometraje',
      ]) {
        expect(texto).not.toContain(clave);
      }
    }
  });

  it('PATCH: el UPDATE lleva solo lo cambiado, con el WHERE de cliente, estado y plazo, y sin precio ni updated_at', async () => {
    const res = await llamar('patch', `/servicios/${FILA.id}`, { indicacionesAcceso: 'Timbre 2' });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(CLAVES);
    expect(res.body.indicacionesAcceso).toBe('Timbre 2');

    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].cambio).toEqual({ indicaciones_acceso: 'Timbre 2' });
    const filtros = escrituras[0].filtros.filter(([m]) => m === 'eq' || m === 'gte');
    expect(filtros).toEqual([
      ['eq', ['id', FILA.id]],
      ['eq', ['cliente_id', 'cli-1']],
      ['eq', ['estado', 'solicitado']],
      ['gte', ['fecha_hora_recogida', '2026-10-05T03:24:40.000Z']],
    ]);
  });

  it('PATCH con nueva dirección copia dirección y coordenadas a la entrega', async () => {
    await llamar('patch', `/servicios/${FILA.id}`, { direccion: 'Cra 23 # 45-12', latitud: 5.07, longitud: -75.52 });
    expect(escrituras[0].cambio).toEqual({
      direccion_recogida: 'Cra 23 # 45-12',
      latitud_recogida: 5.07,
      longitud_recogida: -75.52,
      direccion_entrega: 'Cra 23 # 45-12',
      latitud_entrega: 5.07,
      longitud_entrega: -75.52,
    });
  });

  it('POST …/cancelar: 200, el UPDATE lleva estado, hora y actor, solo donde sigue en «solicitado»', async () => {
    const res = await llamar('post', `/servicios/${FILA.id}/cancelar`);
    expect(res.status).toBe(200);
    expect(res.body.estado).toBe('cancelado');
    expect(Object.keys(res.body).sort()).toEqual(CLAVES);

    expect(escrituras).toHaveLength(1);
    expect(escrituras[0].cambio).toEqual({
      estado: 'cancelado',
      cancelado_at: '2026-10-05T01:24:40.000Z',
      cancelado_por: 'user-1',
    });
    expect(escrituras[0].filtros.filter(([m]) => m === 'eq')).toEqual([
      ['eq', ['id', FILA.id]],
      ['eq', ['cliente_id', 'cli-1']],
      ['eq', ['estado', 'solicitado']],
    ]);
  });
});
