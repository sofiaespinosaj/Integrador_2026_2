import { bandaDeConfianza, type BandaConfianza } from '../../reportes-inicial/domain/bandas-confianza.js';
import { ESTADOS_SERVICIO, HITOS, type EstadoServicio } from '../../servicios/domain/matriz-transiciones.js';
import { ordenarEventos } from '../../servicios/domain/trazabilidad.js';

// HU26 — Panel de administración (solo lectura). Contratos y reglas puras: no tocan la base ni Nest.

export const PAGINA_LIMITE_MAXIMO = 100;
export const PAGINA_LIMITE_POR_DEFECTO = 20;
export const RANGO_DIAS_POR_DEFECTO = 30;

export type TipoAlerta = 'reporte_escalado' | 'ia_baja_confianza' | 'rostro_fallido' | 'conductor_pendiente' | 'solicitud_devolucion';
export type SeveridadAlerta = 'alta' | 'media';

// Destinos de las HU futuras. El panel solo enlaza; la web decide si ya están disponibles.
export type DestinoAlerta = 'detalle_servicio' | 'HU27_verificacion_conductor' | 'HU31_fallo_rostro' | 'HU30_pqrs' | 'HU42_devoluciones';

export interface AlertaDto {
  tipo: TipoAlerta;
  severidad: SeveridadAlerta;
  motivo: string;
  detectadaAt: string | null;
  servicioId: string | null;
  conductorId: string | null;
  destino: DestinoAlerta;
}

export interface EtapaPromedio {
  desde: EstadoServicio;
  hasta: EstadoServicio;
  minutos: number;
  muestras: number;
}

export interface MetricasDashboardDto {
  generadoAt: string;
  rango: { desde: string; hasta: string };
  serviciosPorEstado: Record<EstadoServicio, number>;
  totalServicios: number;
  completados: number;
  cancelados: number;
  tiempoPromedioPorEtapa: EtapaPromedio[];
  ingresos: { acumulado: number; periodo: number; cobrosPorCancelacion: number; moneda: 'COP' };
  conductores: { activos: number; pendientesAprobacion: number; otros: number; total: number };
  pqrs: { abiertas: number | null; disponible: boolean; mensaje: string };
  alertas: { total: number; porTipo: Record<TipoAlerta, number> };
}

export interface PaginaDto<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

export interface Paginacion {
  page: number;
  limit: number;
}

export interface FilaEvento {
  id: string;
  servicioId: string;
  estado: EstadoServicio;
  createdAt: string;
}

export function estadosVacios(): Record<EstadoServicio, number> {
  return Object.fromEntries(ESTADOS_SERVICIO.map((e) => [e, 0])) as Record<EstadoServicio, number>;
}

export function normalizarPaginacion(page?: number, limit?: number): Paginacion {
  const p = Number.isInteger(page) && (page as number) >= 1 ? (page as number) : 1;
  const l = Number.isInteger(limit) && (limit as number) >= 1 ? Math.min(limit as number, PAGINA_LIMITE_MAXIMO) : PAGINA_LIMITE_POR_DEFECTO;
  return { page: p, limit: l };
}

// Rango por defecto: últimos 30 días. `hasta` incluye todo el día indicado cuando llega como fecha (YYYY-MM-DD).
export function resolverRango(desde?: string, hasta?: string, ahora: Date = new Date()): { desde: Date; hasta: Date } {
  const fin = hasta ? finDeDia(hasta) : ahora;
  const inicio = desde ? new Date(desde) : new Date(fin.getTime() - RANGO_DIAS_POR_DEFECTO * 86_400_000);
  return { desde: inicio, hasta: fin };
}

function finDeDia(valor: string): Date {
  const soloFecha = /^\d{4}-\d{2}-\d{2}$/.test(valor);
  const d = new Date(valor);
  return soloFecha ? new Date(d.getTime() + 86_400_000 - 1) : d;
}

// Tiempo promedio entre hitos consecutivos (solo pares adyacentes de HITOS: un salto del admin no cuenta).
export function promedioPorEtapa(eventos: readonly FilaEvento[]): EtapaPromedio[] {
  const porServicio = new Map<string, FilaEvento[]>();
  for (const e of eventos) {
    const lista = porServicio.get(e.servicioId) ?? [];
    lista.push(e);
    porServicio.set(e.servicioId, lista);
  }
  const acumulado = new Map<string, { total: number; n: number }>();
  for (const lista of porServicio.values()) {
    const orden = ordenarEventos(lista);
    for (let i = 1; i < orden.length; i++) {
      const a = orden[i - 1]!;
      const b = orden[i]!;
      const ia = HITOS.indexOf(a.estado as (typeof HITOS)[number]);
      const ib = HITOS.indexOf(b.estado as (typeof HITOS)[number]);
      if (ia < 0 || ib < 0 || ib !== ia + 1) continue;
      const ms = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (!Number.isFinite(ms) || ms < 0) continue;
      const clave = `${a.estado}>${b.estado}`;
      const previo = acumulado.get(clave) ?? { total: 0, n: 0 };
      acumulado.set(clave, { total: previo.total + ms, n: previo.n + 1 });
    }
  }
  const resultado: EtapaPromedio[] = [];
  for (let i = 0; i < HITOS.length - 1; i++) {
    const dato = acumulado.get(`${HITOS[i]}>${HITOS[i + 1]}`);
    if (!dato) continue;
    resultado.push({
      desde: HITOS[i]!,
      hasta: HITOS[i + 1]!,
      minutos: Math.round((dato.total / dato.n / 60_000) * 10) / 10,
      muestras: dato.n,
    });
  }
  return resultado;
}

// Misma regla de estados que usa el motor: activo = verificado o aprobado; pendiente = esperando revisión.
export function clasificarConductor(estadoVerificacion: string | null): 'activo' | 'pendiente' | 'otro' {
  if (estadoVerificacion === 'verificado' || estadoVerificacion === 'aprobado') return 'activo';
  if (estadoVerificacion === 'pendiente') return 'pendiente';
  return 'otro';
}

export function enmascarar(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const s = String(valor);
  return s.length <= 4 ? '****' : `***${s.slice(-4)}`;
}

// Alerta de confianza: reutiliza los umbrales de la HU15 (única fuente). Un valor sin banda no alerta.
export interface ConfianzaEvaluada {
  confianza: number | null;
  banda: BandaConfianza | null;
  alerta: boolean;
}

export function evaluarConfianza(confianza: number | null | undefined): ConfianzaEvaluada {
  if (confianza === null || confianza === undefined) return { confianza: null, banda: null, alerta: false };
  const n = Number(confianza);
  const banda = bandaDeConfianza(n);
  return { confianza: Number.isFinite(n) ? n : null, banda, alerta: banda === 'baja' };
}

export function contarAlertas(alertas: readonly AlertaDto[]): { total: number; porTipo: Record<TipoAlerta, number> } {
  const porTipo: Record<TipoAlerta, number> = {
    reporte_escalado: 0,
    ia_baja_confianza: 0,
    rostro_fallido: 0,
    conductor_pendiente: 0,
    solicitud_devolucion: 0,
  };
  for (const a of alertas) porTipo[a.tipo]++;
  return { total: alertas.length, porTipo };
}

const ORDEN_SEVERIDAD: Record<SeveridadAlerta, number> = { alta: 0, media: 1 };

export function ordenarAlertas(alertas: readonly AlertaDto[]): AlertaDto[] {
  return [...alertas].sort((a, b) => {
    const s = ORDEN_SEVERIDAD[a.severidad] - ORDEN_SEVERIDAD[b.severidad];
    if (s !== 0) return s;
    return Date.parse(b.detectadaAt ?? '') - Date.parse(a.detectadaAt ?? '') || 0;
  });
}

export const MSG_NO_DISPONIBLE = 'No disponible en esta versión';

// HU41: Tipos de dominio para Auditoría Bancaria, Nómina y Liquidación a Lavaderos
export interface CuentaBancariaAdmin {
  id: string;
  usuarioId: string | null;
  lavaderoId: string | null;
  rol: string;
  titularNombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  numeroCuentaMascara: string;
  correoNotificacion: string;
  tieneCertificacion: boolean;
  certificacionPath?: string | null;
  estadoVerificacion: string;
  motivoRechazo?: string | null;
  verificadoPor?: string | null;
  verificadoAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemNominaConductor {
  conductorId: string;
  userId: string;
  nombreCompleto: string;
  cedula: string;
  salarioBase: number;
  bonificaciones: number;
  deducciones: number;
  totalNeto: number;
  periodo: string;
  estadoNomina: string;
  fechaPago: string | null;
  comprobanteReferencia: string | null;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  numeroCuentaMascara: string;
  cuentaAprobada: boolean;
}

export interface ResumenNominaConductores {
  periodo: string;
  totalConductores: number;
  conductoresConCuentaAprobada: number;
  totalDispersar: number;
  totalDispersado: number;
  items: ItemNominaConductor[];
}

export interface DispersarNominaResultado {
  procesados: number;
  periodo: string;
  referencia: string;
  fechaPago: string;
}

export interface ItemLiquidacionLavadero {
  lavaderoId: string;
  nombre: string;
  direccion: string | null;
  nit: string | null;
  telefono: string | null;
  estado: string;
  totalServiciosAtendidos: number;
  montoPendiente: number;
  montoLiquidado: number;
  pendientesLiquidacionIds: string[];
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  numeroCuentaMascara: string;
  cuentaAprobada: boolean;
}

export interface ResumenLiquidacionLavaderos {
  desde: string | null;
  hasta: string | null;
  totalLavaderos: number;
  granTotalPendiente: number;
  granTotalLiquidado: number;
  items: ItemLiquidacionLavadero[];
}

export interface DispersarLiquidacionLavaderoResultado {
  lavaderoId: string;
  serviciosLiquidados: number;
  referencia: string;
  fechaPago: string;
}

