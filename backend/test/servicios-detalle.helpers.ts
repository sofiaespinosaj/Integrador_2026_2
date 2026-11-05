import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException, type INestApplication } from '@nestjs/common';
import { MSG_NO_ENCONTRADO } from '../src/servicios/application/acciones-servicio.js';
import { CancelacionRepositorio } from '../src/servicios/application/cancelacion.repositorio.js';
import { NotificadorCancelacion } from '../src/servicios/application/notificador-cancelacion.js';
import { ServiciosGateway } from '../src/servicios/application/servicios.gateway.js';
import type { CotizacionCancelacion, ResultadoCancelacion } from '../src/servicios/domain/cancelacion.js';
import { Reloj } from '../src/servicios/domain/reloj.js';
import type {
  ClienteDelUsuario,
  DatosActualizacion,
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
      notas: parcial.notas ?? null,
    };
    estado.servicios.set(id, s);
    return s;
  };

  return { repo, estado, sembrar };
}

export type RepositorioEnMemoria = ReturnType<typeof repositorioDetalleEnMemoria>;

export const COTIZACION_SIN_COBRO: CotizacionCancelacion = {
  estadoPermiteCancelar: true,
  aplicaCobro: false,
  monto: null,
  minutosRestantes: 2880,
  horaVencida: false,
  limiteSinCobro: '2026-10-08T17:10:00.000Z',
  conductorAsignado: false,
  ahora: AHORA,
};

// Repositorio de cancelación en memoria (HU29). Imita lo que hace la base SOLO en lo que importa para el contrato HTTP:
// cliente dueño (ajeno = inexistente → 404), estados cancelables y reintento idempotente. La regla del cobro NO se
// duplica aquí: cada prueba decide con `cancelar.mockResolvedValueOnce` lo que responde «la base».
export function cancelacionEnMemoria(mem: RepositorioEnMemoria) {
  const dueno = (userId: string, id: string) => {
    const cliente = mem.estado.clientes.get(userId);
    const s = mem.estado.servicios.get(id);
    if (!cliente || !s || s.clienteId !== cliente.id) throw new NotFoundException(MSG_NO_ENCONTRADO);
    return s;
  };
  return {
    cotizar: vi.fn(async (userId: string, id: string): Promise<CotizacionCancelacion> => {
      const s = dueno(userId, id);
      const cancelable = ['solicitado', 'conductor_asignado', 'en_camino_recogida'].includes(s.estado);
      return { ...COTIZACION_SIN_COBRO, estadoPermiteCancelar: cancelable };
    }),
    cancelar: vi.fn(async (userId: string, id: string): Promise<ResultadoCancelacion> => {
      const s = dueno(userId, id);
      if (s.estado === 'cancelado') {
        return { tipo: 'idempotente', aplicoCobro: false, monto: null, canceladoAt: AHORA, conductorId: null };
      }
      if (!['solicitado', 'conductor_asignado', 'en_camino_recogida'].includes(s.estado)) {
        throw new ConflictException({ message: 'El servicio ya avanzó y no se puede cancelar', code: 'SERVICIO_YA_AVANZO' });
      }
      mem.estado.servicios.set(id, { ...s, estado: 'cancelado' });
      return { tipo: 'cancelado', aplicoCobro: false, monto: null, canceladoAt: AHORA, conductorId: null };
    }),
  };
}

export type CancelacionEnMemoria = ReturnType<typeof cancelacionEnMemoria>;
export const notificadorFalso = () => ({ servicioCancelado: vi.fn().mockResolvedValue(undefined) });

// App completa (guards, pipes y filtro reales) con el repositorio de servicios en memoria y el reloj fijo.
export async function levantarApp(
  repo: RepositorioEnMemoria['repo'],
  legal = reposLegalFalsos({ 'user-1': ACEPTO_TODO, 'user-2': ACEPTO_TODO, 'user-3': ACEPTO_TODO }),
  // HU29: la cancelación y el notificador se sustituyen siempre (nunca llegan a Supabase). El estado de la cuenta (HU33)
  // por omisión es «activa».
  extras: {
    cancelacion?: { cotizar: ReturnType<typeof vi.fn>; cancelar: ReturnType<typeof vi.fn> };
    notificador?: { servicioCancelado: ReturnType<typeof vi.fn> };
    estadoCuenta?: { estadoDe: ReturnType<typeof vi.fn> };
  } = {},
) {
  const { privateKey, jwks } = await crearLlaves();
  const cancelacion = extras.cancelacion ?? { cotizar: vi.fn(), cancelar: vi.fn() };
  const notificador = extras.notificador ?? notificadorFalso();
  const app: INestApplication = await crearApp(
    gatewayFalso(),
    jwks,
    legal,
    (builder) =>
      builder
      .overrideProvider(CancelacionRepositorio)
      .useValue(cancelacion)
      .overrideProvider(NotificadorCancelacion)
      .useValue(notificador)
      .overrideProvider(ServiciosGateway)
      .useValue({ getTiposLavado: vi.fn() })
      .overrideProvider(VehiculosRepositorio)
      .useValue({ listarPorUsuario: vi.fn() })
      .overrideProvider(ServiciosRepositorio)
      .useValue(repo)
      .overrideProvider(Reloj)
      .useValue({ ahora: () => new Date(AHORA) }),
    extras.estadoCuenta,
  );
  return { app, llave: privateKey, cancelacion, notificador };
}
