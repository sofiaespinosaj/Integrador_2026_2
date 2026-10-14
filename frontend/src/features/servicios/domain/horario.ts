import type { ReglasSolicitud } from './solicitud';

// Todo se calcula con aritmética explícita sobre el instante UTC y el desfase fijo de Colombia (UTC-5, sin
// horario de verano) que entrega el servidor: nunca con la zona horaria del celular ni con `Intl`.
// Espejo de esHoraRecogidaValida del backend; ambos se prueban con la misma tabla de casos
// (specs/HU06-solicitud-servicio/casos-hora-recogida.json).

const MS_POR_MINUTO = 60_000;

type ReglasDeHorario = Pick<
  ReglasSolicitud,
  'utcOffsetMinutos' | 'plazoMinimoMinutos' | 'horizonteDias' | 'franjaMinutos' | 'diasHabiles' | 'horario'
>;

export interface HoraLocal {
  anio: number;
  // 0 = enero … 11 = diciembre
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  segundo: number;
  milisegundo: number;
  // 0 = domingo … 6 = sábado
  diaSemana: number;
}

export function aHoraColombia(instanteMs: number, utcOffsetMinutos: number): HoraLocal {
  const d = new Date(instanteMs + utcOffsetMinutos * MS_POR_MINUTO);
  return {
    anio: d.getUTCFullYear(),
    mes: d.getUTCMonth(),
    dia: d.getUTCDate(),
    hora: d.getUTCHours(),
    minuto: d.getUTCMinutes(),
    segundo: d.getUTCSeconds(),
    milisegundo: d.getUTCMilliseconds(),
    diaSemana: d.getUTCDay(),
  };
}

function minutosDelDia(hhmm: string): number {
  const [horas, minutos] = hhmm.split(':').map(Number);
  return horas * 60 + minutos;
}

function aMs(instante: string | Date): number {
  return typeof instante === 'string' ? Date.parse(instante) : instante.getTime();
}

// ¿Se puede pedir esa hora de recogida? Franja exacta (minutos múltiplos de la franja y segundos y
// milisegundos en cero), día hábil, dentro del horario (extremos incluidos), y entre el plazo mínimo y el
// horizonte contados desde «ahora».
export function esFranjaValida(instante: string | Date, ahora: string | Date, reglas: ReglasDeHorario): boolean {
  const t = aMs(instante);
  const a = aMs(ahora);
  if (!Number.isFinite(t) || !Number.isFinite(a)) return false;

  const local = aHoraColombia(t, reglas.utcOffsetMinutos);
  if (local.segundo !== 0 || local.milisegundo !== 0) return false;
  if (local.minuto % reglas.franjaMinutos !== 0) return false;
  if (!reglas.diasHabiles.includes(local.diaSemana)) return false;

  const minutos = local.hora * 60 + local.minuto;
  if (minutos < minutosDelDia(reglas.horario.desde) || minutos > minutosDelDia(reglas.horario.hasta)) return false;

  const faltaMs = t - a;
  if (faltaMs < reglas.plazoMinimoMinutos * MS_POR_MINUTO) return false;
  if (faltaMs > reglas.horizonteDias * 24 * 60 * MS_POR_MINUTO) return false;
  return true;
}

export interface DiaConFranjas {
  // «2026-10-06» en hora de Colombia: sirve de clave.
  clave: string;
  diaSemana: number;
  dia: number;
  mes: number;
  anio: number;
  // Instantes UTC (ISO con «Z») de las franjas válidas de ese día, en orden.
  franjas: string[];
}

// Días (de hoy al horizonte) que tienen al menos una franja válida, con sus franjas. Usa `ahoraUtc` del
// servidor; los días sin franjas (domingos, hoy si ya es tarde) no aparecen.
export function diasConFranjas(reglas: ReglasSolicitud): DiaConFranjas[] {
  const ahoraMs = Date.parse(reglas.ahoraUtc);
  if (!Number.isFinite(ahoraMs)) return [];
  const hoy = aHoraColombia(ahoraMs, reglas.utcOffsetMinutos);
  const desde = minutosDelDia(reglas.horario.desde);
  const hasta = minutosDelDia(reglas.horario.hasta);
  const dias: DiaConFranjas[] = [];

  for (let k = 0; k <= reglas.horizonteDias + 1; k += 1) {
    // Medianoche local de ese día, expresada en UTC.
    const medianocheLocal = Date.UTC(hoy.anio, hoy.mes, hoy.dia + k);
    const medianocheUtc = medianocheLocal - reglas.utcOffsetMinutos * MS_POR_MINUTO;
    const fecha = new Date(medianocheLocal);
    if (!reglas.diasHabiles.includes(fecha.getUTCDay())) continue;

    const franjas: string[] = [];
    for (let m = desde; m <= hasta; m += reglas.franjaMinutos) {
      const instante = new Date(medianocheUtc + m * MS_POR_MINUTO);
      if (esFranjaValida(instante, reglas.ahoraUtc, reglas)) franjas.push(instante.toISOString());
    }
    if (franjas.length === 0) continue;

    const mes = fecha.getUTCMonth();
    const dia = fecha.getUTCDate();
    dias.push({
      clave: `${fecha.getUTCFullYear()}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`,
      diaSemana: fecha.getUTCDay(),
      dia,
      mes,
      anio: fecha.getUTCFullYear(),
      franjas,
    });
  }
  return dias;
}

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// «4:30 p. m.» (reloj de 12 horas, como se escribe en Colombia).
export function formatearHora(instanteUtc: string, utcOffsetMinutos: number): string {
  const ms = Date.parse(instanteUtc);
  if (!Number.isFinite(ms)) return '';
  const local = aHoraColombia(ms, utcOffsetMinutos);
  const hora12 = local.hora % 12 === 0 ? 12 : local.hora % 12;
  return `${hora12}:${String(local.minuto).padStart(2, '0')} ${local.hora < 12 ? 'a. m.' : 'p. m.'}`;
}

// «mar 6 oct» para un día (clave de DiaConFranjas o instante UTC).
export function formatearDia(dia: Pick<DiaConFranjas, 'diaSemana' | 'dia' | 'mes'>): string {
  return `${DIAS_CORTOS[dia.diaSemana]} ${dia.dia} ${MESES_CORTOS[dia.mes]}`;
}

// «mar 6 oct · 4:30 p. m.» en hora de Colombia.
export function formatearFechaHora(instanteUtc: string, utcOffsetMinutos: number): string {
  const ms = Date.parse(instanteUtc);
  if (!Number.isFinite(ms)) return '';
  const local = aHoraColombia(ms, utcOffsetMinutos);
  return `${formatearDia(local)} · ${formatearHora(instanteUtc, utcOffsetMinutos)}`;
}
