// Reglas para pedir un servicio (HU06). Son la ÚNICA fuente: el backend las aplica y las expone en
// GET /servicios/reglas, y la app arma sus franjas con ellas.
//
// ⚠ VALORES PROVISIONALES, PENDIENTES DE CONFIRMAR CON CREDILONDON.
// Si cambian, hay que actualizar también `reglasSupuestas` de specs/HU06-solicitud-servicio/casos-hora-recogida.json
// (la prueba lo exige) y los pendientes del README de la HU06.

export interface ReglasSolicitud {
  zonaHoraria: string;
  // Desfase fijo de Colombia respecto de UTC (no tiene horario de verano).
  utcOffsetMinutos: number;
  plazoMinimoMinutos: number;
  horizonteDias: number;
  franjaMinutos: number;
  // Días de la semana en que se recoge, en hora de Colombia: 0 = domingo … 6 = sábado.
  diasHabiles: readonly number[];
  // Horario de la recogida, en hora de Colombia. «hasta» está incluida: es la última recogida.
  horario: { desde: string; hasta: string };
  maxActivas: number;
  direccion: { min: number; max: number };
  indicacionesMax: number;
  notasMax: number;
}

export const REGLAS_SOLICITUD: ReglasSolicitud = {
  zonaHoraria: 'America/Bogota',
  utcOffsetMinutos: -300,
  plazoMinimoMinutos: 120,
  horizonteDias: 14,
  franjaMinutos: 30,
  diasHabiles: [1, 2, 3, 4, 5, 6],
  horario: { desde: '07:00', hasta: '17:00' },
  maxActivas: 3,
  direccion: { min: 5, max: 200 },
  indicacionesMax: 500,
  notasMax: 300,
};

// Tope de la lista «Mis servicios» (HU06, ampliación): provisional, sin paginación.
export const TOPE_LISTA_SERVICIOS = 50;

// Un servicio sigue «activo» en todos los estados menos estos dos.
export const ESTADOS_NO_ACTIVOS = ['servicio_finalizado', 'cancelado'] as const;

const MS_POR_MINUTO = 60_000;

function minutosDelDia(hhmm: string): number {
  const [horas, minutos] = hhmm.split(':').map(Number);
  return horas * 60 + minutos;
}

// ¿Es una hora de recogida que se puede pedir ahora? Todo en hora de Colombia (UTC-5):
// franja exacta (minutos múltiplos de la franja y segundos y milisegundos en cero), día hábil, dentro
// del horario (extremos incluidos) y entre el plazo mínimo y el horizonte contados desde `ahora`.
export function esHoraRecogidaValida(
  instante: Date,
  ahora: Date,
  reglas: ReglasSolicitud = REGLAS_SOLICITUD,
): boolean {
  const t = instante.getTime();
  const a = ahora.getTime();
  if (!Number.isFinite(t) || !Number.isFinite(a)) return false;

  const local = new Date(t + reglas.utcOffsetMinutos * MS_POR_MINUTO);
  if (local.getUTCSeconds() !== 0 || local.getUTCMilliseconds() !== 0) return false;
  if (local.getUTCMinutes() % reglas.franjaMinutos !== 0) return false;
  if (!reglas.diasHabiles.includes(local.getUTCDay())) return false;

  const minutos = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (minutos < minutosDelDia(reglas.horario.desde) || minutos > minutosDelDia(reglas.horario.hasta)) return false;

  const faltaMs = t - a;
  if (faltaMs < reglas.plazoMinimoMinutos * MS_POR_MINUTO) return false;
  if (faltaMs > reglas.horizonteDias * 24 * 60 * MS_POR_MINUTO) return false;
  return true;
}
