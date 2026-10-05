import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import type {
  ClienteDelUsuario,
  DatosActualizacion,
  DatosCancelacion,
  FiltroServicios,
  ServicioDetalleGuardado,
} from '../src/servicios/domain/servicio.js';
import { ServiciosRepositorio } from '../src/servicios/domain/servicios.repositorio.js';
import { VehiculosRepositorio } from '../src/vehiculos/domain/vehiculos.gateway.js';
import { ACEPTO_TODO, crearApp, crearLlaves, gatewayFalso, reposLegalFalsos } from './helpers.js';

// «Ahora» = martes 14:10 en Colombia. La franja del jueves 8 de octubre a las 15:30 (20:30 UTC) es válida.
export const AHORA = '2026-10-06T19:10:00.000Z';
export const MS_HORA = 3_600_000;
export const HORA_NUEVA_VALIDA = '2026-10-08T20:30:00.000Z';

export const MSG_NO_EDITABLE = 'Este servicio ya no se puede editar';
export const MSG_NO_CANCELABLE_ESTADO = 'Este servicio ya no se puede cancelar desde la app';
export const MSG_NO_CANCELABLE_PLAZO =
  'No es posible cancelar sin penalización o cargo según la política del servicio';

// Cuatro personas: dos clientes verificados, uno con la identidad sin verificar y otro que no tiene perfil.
export function clientesDePrueba() {
  return new Map<string, ClienteDelUsuario>([
    ['user-1', { id: 'cli-1', identidadVerificada: true }],
    ['user-2', { id: 'cli-2', identidadVerificada: true }],
    ['user-3', { id: 'cli-3', identidadVerificada: false }],
  ]);
}

const noActivo = (estado: string) => estado === 'servicio_finalizado' || estado === 'cancelado';

// Repositorio en memoria que imita las condiciones de la base: el UPDATE de editar y el de cancelar aplican
// el mismo WHERE (cliente, estado «solicitado» y, al editar, el límite de plazo).
export function repositorioDetalleEnMemoria() {
  const estado = {
    clientes: clientesDePrueba(),
    servicios: new Map<string, ServicioDetalleGuardado>(),
  };

  const repo = {
    buscarClientePorUsuario: vi.fn(async (userId: string) => estado.clientes.get(userId) ?? null),
    listarDelCliente: vi.fn(async (clienteId: string, filtro: FiltroServicios) => {
      const propios = [...estado.servicios.values()].filter((s) => s.clienteId === clienteId);
      const porFecha = (a: ServicioDetalleGuardado, b: ServicioDetalleGuardado) =>
        a.fechaHoraRecogida.localeCompare(b.fechaHoraRecogida);
      return filtro === 'activos'
        ? propios.filter((s) => !noActivo(s.estado)).sort(porFecha)
        : propios.filter((s) => noActivo(s.estado)).sort((a, b) => porFecha(b, a));
    }),
    buscarDetalle: vi.fn(async (id: string, clienteId: string) => {
      const s = estado.servicios.get(id);
      return s && s.clienteId === clienteId ? s : null;
    }),
    actualizar: vi.fn(async (datos: DatosActualizacion) => {
      const s = estado.servicios.get(datos.id);
      if (!s || s.clienteId !== datos.clienteId || s.estado !== 'solicitado') return null;
      if (new Date(s.fechaHoraRecogida).getTime() < datos.limiteEdicion.getTime()) return null;
      const { direccion, fechaHoraRecogida, indicacionesAcceso } = datos.cambios;
      const nuevo: ServicioDetalleGuardado = {
        ...s,
        ...(direccion !== undefined && { direccion }),
        ...(fechaHoraRecogida !== undefined && { fechaHoraRecogida }),
        ...(indicacionesAcceso !== undefined && { indicacionesAcceso }),
      };
      estado.servicios.set(s.id, nuevo);
      return nuevo;
    }),
    cancelar: vi.fn(async (datos: DatosCancelacion) => {
      const s = estado.servicios.get(datos.id);
      if (!s || s.clienteId !== datos.clienteId || s.estado !== 'solicitado') return null;
      const nuevo = { ...s, estado: 'cancelado' };
      estado.servicios.set(s.id, nuevo);
      return nuevo;
    }),
  };

  // Servicio ya guardado; `delta` = milisegundos entre «ahora» y la hora de recogida.
  const sembrar = (
    clienteId: string,
    delta: number,
    estadoServicio = 'solicitado',
    id: string = randomUUID(),
    parcial: Partial<ServicioDetalleGuardado> = {},
  ) => {
    const s: ServicioDetalleGuardado = {
      id,
      estado: estadoServicio,
      clienteId,
      tipoLavado: { id: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca', nombre: 'Estándar' },
      precio: 45000,
      vehiculo: { id: '11111111-1111-4111-8111-111111111111', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
      direccion: 'Calle sembrada 1-23',
      fechaHoraRecogida: new Date(new Date(AHORA).getTime() + delta).toISOString(),
      indicacionesAcceso: null,
      creadoAt: '2026-10-05T01:24:32.250Z',
      ...parcial,
    };
    estado.servicios.set(id, s);
    return s;
  };

  return { repo, estado, sembrar };
}

export type RepositorioEnMemoria = ReturnType<typeof repositorioDetalleEnMemoria>;

// App completa (guards, pipes y filtro reales) con el repositorio de servicios en memoria y el reloj fijo.
export async function levantarApp(
  repo: RepositorioEnMemoria['repo'],
  legal = reposLegalFalsos({ 'user-1': ACEPTO_TODO, 'user-2': ACEPTO_TODO, 'user-3': ACEPTO_TODO }),
) {
  const { privateKey, jwks } = await crearLlaves();
  const app: INestApplication = await crearApp(gatewayFalso(), jwks, legal, (builder) =>
    builder
      .overrideProvider(ServiciosGateway)
      .useValue({ getTiposLavado: vi.fn() })
      .overrideProvider(VehiculosRepositorio)
      .useValue({ listarPorUsuario: vi.fn() })
      .overrideProvider(ServiciosRepositorio)
      .useValue(repo)
      .overrideProvider(Reloj)
      .useValue({ ahora: () => new Date(AHORA) }),
  );
  return { app, llave: privateKey };
}
