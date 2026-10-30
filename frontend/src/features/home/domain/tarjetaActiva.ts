import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { datosTarjeta } from '@/features/servicios/domain/tarjeta';
import { iniciales } from './saludo';
import { progresoServicio, type ProgresoServicio } from './progreso';
import { textoVerActivos } from './servicioActivo';

// ── Puntos de extensión de la tarjeta del servicio activo ───────────────────────────────────────────────────
// Hoy ninguna fuente entrega estos datos, así que Inicio no los pasa y la tarjeta no los pinta. Cada uno aparece
// solo si llega con un valor real y no deja hueco ni botón muerto si falta.

// Conductor asignado. A propósito solo admite nombre y foto: nada de cédula, teléfono, licencia ni calificación.
export interface ConductorVisible {
  nombre: string;
  fotoUrl?: string;
}

export interface ExtrasTarjeta {
  conductor?: ConductorVisible | null;
  // Minutos estimados de llegada.
  eta?: number | null;
  // «Rastrear en vivo»: solo existe si hay una acción real que ejecutar.
  rastreo?: { onPress: () => void } | null;
}

export interface ModeloTarjetaActiva {
  id: string;
  estadoTexto: string;
  esPendientePago?: boolean;
  tipoLavado: string;
  vehiculo: string;
  fechaHora: string;
  progreso: ProgresoServicio | null;
  conductor: { nombre: string; fotoUrl: string | null; iniciales: string | null } | null;
  etaTexto: string | null;
  rastreo: { onPress: () => void } | null;
  // «Ver los N servicios activos» (con N > 1) o `null`.
  verActivos: string | null;
}

const textoNoVacio = (valor: unknown): valor is string => typeof valor === 'string' && valor.trim() !== '';

export function modeloTarjetaActiva(
  servicio: ServicioDetalle,
  extras: ExtrasTarjeta = {},
  totalActivos = 1,
): ModeloTarjetaActiva {
  const datos = datosTarjeta(servicio);
  const nombreConductor = extras.conductor?.nombre;
  const fotoConductor = extras.conductor?.fotoUrl;
  const eta = extras.eta;
  return {
    id: servicio.id,
    estadoTexto: datos.estado,
    esPendientePago: datos.esPendientePago,
    tipoLavado: datos.tipoLavado,
    vehiculo: datos.vehiculo,
    fechaHora: datos.fechaHora,
    progreso: progresoServicio(servicio.estado),
    // Se arma campo por campo: cualquier dato extra que llegue en el objeto se descarta.
    conductor: textoNoVacio(nombreConductor)
      ? {
          nombre: nombreConductor.trim(),
          fotoUrl: textoNoVacio(fotoConductor) ? fotoConductor : null,
          iniciales: iniciales(nombreConductor),
        }
      : null,
    etaTexto: typeof eta === 'number' && Number.isFinite(eta) && eta >= 0 ? `Llega en ${Math.round(eta)} min` : null,
    rastreo: typeof extras.rastreo?.onPress === 'function' ? { onPress: extras.rastreo.onPress } : null,
    verActivos: textoVerActivos(totalActivos),
  };
}
