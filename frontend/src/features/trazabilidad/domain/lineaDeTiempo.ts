import { SECUENCIA_ACTIVA } from '@/features/home/domain/progreso';
import { nombreEstado } from '@/features/servicios/domain/estados';
import { formatearFechaHora, formatearHora } from '@/features/servicios/domain/horario';
import { UTC_OFFSET_COLOMBIA_MINUTOS } from '@/features/servicios/domain/tarjeta';
import type { Cierre, EventoTraza, Hito, LineaDeTiempo } from './tipos';

// «mar 6 oct · 4:30 p. m.» en hora de Bogotá, o null si falta la fecha o no se puede formatear (RNF-01: nunca se
// pinta «NaN», «undefined» ni «null»).
export function textoHora(fechaHora: string | null | undefined): string | null {
  if (typeof fechaHora !== 'string' || fechaHora === '') return null;
  const texto = formatearFechaHora(fechaHora, UTC_OFFSET_COLOMBIA_MINUTOS);
  return texto === '' ? null : texto;
}

// «Actualizado a las 3:45 p. m.» con la hora del servidor (`generadoAt`), o null si no se puede formatear.
export function textoActualizado(generadoAt: string | null | undefined): string | null {
  if (typeof generadoAt !== 'string' || generadoAt === '') return null;
  const hora = formatearHora(generadoAt, UTC_OFFSET_COLOMBIA_MINUTOS);
  return hora === '' ? null : `Actualizado a las ${hora}`;
}

// Hora del ÚLTIMO evento de ese estado (los eventos vienen del más antiguo al más nuevo).
function horaDe(estado: string, eventos: readonly EventoTraza[]): string | null {
  for (let i = eventos.length - 1; i >= 0; i--) {
    if (eventos[i].estado === estado) return textoHora(eventos[i].fechaHora);
  }
  return null;
}

// Posición del último hito operativo que el historial alcanzó antes de cancelar (-1 si ninguno).
function ultimoHitoAlcanzado(eventos: readonly EventoTraza[]): number {
  for (let i = eventos.length - 1; i >= 0; i--) {
    const posicion = SECUENCIA_ACTIVA.indexOf(eventos[i].estado);
    if (posicion >= 0) return posicion;
  }
  return -1;
}

// Los 10 hitos y, si el servicio terminó, un cierre. Una sola lógica para toda la pantalla (design.md §5.2):
// - completado: posición ≤ la del estado actual (o ≤ el último hito alcanzado, si está cancelado), con la hora del
//   último evento de ese estado, o sin hora si no hay evento (un salto del admin, historial antiguo);
// - actual: el del estado vigente; pendiente: los posteriores, sin hora aunque haya una fila vieja de una corrección;
// - cancelado: ningún hito actual y cierre «Cancelado»; finalizado: los 10 completados y cierre «Finalizado»;
// - un estado desconocido no marca nada ni inventa nada.
export function construirLineaDeTiempo(estado: string, eventos: readonly EventoTraza[]): LineaDeTiempo {
  const total = SECUENCIA_ACTIVA.length;
  const posicionActual = SECUENCIA_ACTIVA.indexOf(estado);
  const finalizado = estado === 'servicio_finalizado';
  const cancelado = estado === 'cancelado';

  // Hasta qué posición (inclusive) hay hitos completados, y cuál es el actual (-1 = ninguno).
  let completadosHasta = -1;
  let actual = -1;
  if (posicionActual >= 0) {
    completadosHasta = posicionActual - 1;
    actual = posicionActual;
  } else if (finalizado) {
    completadosHasta = total - 1;
  } else if (cancelado) {
    completadosHasta = ultimoHitoAlcanzado(eventos);
  }

  const hitos: Hito[] = SECUENCIA_ACTIVA.map((id, i) => {
    const situacion = i === actual ? 'actual' : i <= completadosHasta ? 'completado' : 'pendiente';
    return {
      estado: id,
      nombre: nombreEstado(id),
      situacion,
      hora: situacion === 'pendiente' ? null : horaDe(id, eventos),
    };
  });

  const cierre: Cierre | null =
    finalizado || cancelado
      ? { estado: estado as Cierre['estado'], nombre: nombreEstado(estado), hora: horaDe(estado, eventos) }
      : null;

  return { hitos, cierre };
}
