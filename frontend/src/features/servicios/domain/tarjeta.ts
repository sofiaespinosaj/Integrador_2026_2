import { formatearCop } from './precio';
import type { ServicioDetalle } from './detalle';
import { etiquetaEstadoServicio } from './estados';
import { formatearFechaHora } from './horario';

// Colombia no tiene horario de verano: siempre UTC-5. Es un dato fijo de la zona, no el reloj del teléfono
// (la lista y el detalle no traen las reglas del servidor, y la hora se guarda en UTC).
export const UTC_OFFSET_COLOMBIA_MINUTOS = -300;

// «RENAULT LOGAN · ABC123». Si falta la marca o la línea se omite sin dejar espacios sobrantes.
export function etiquetaVehiculoDeServicio(vehiculo: ServicioDetalle['vehiculo']): string {
  const nombre = [vehiculo.marca, vehiculo.linea]
    .map((parte) => parte.trim())
    .filter((parte) => parte !== '')
    .join(' ');
  return [nombre, vehiculo.placa.trim()].filter((parte) => parte !== '').join(' · ');
}

// Lo que muestra la tarjeta de «Mis servicios»: vehículo, tipo de lavado, fecha y hora programada, dirección
// y estado actual. Sin coordenadas ni datos de otras personas (la API no los entrega).
export interface DatosTarjeta {
  estado: string;
  tipoLavado: string;
  vehiculo: string;
  fechaHora: string;
  direccion: string;
  esPendientePago?: boolean;
}

export function datosTarjeta(servicio: ServicioDetalle): DatosTarjeta {
  const visual = etiquetaEstadoServicio(servicio.estado, servicio.estadoPago);
  return {
    estado: visual.texto,
    tipoLavado: servicio.tipoLavado.nombre,
    vehiculo: etiquetaVehiculoDeServicio(servicio.vehiculo),
    fechaHora: formatearFechaHora(servicio.fechaHoraRecogida, UTC_OFFSET_COLOMBIA_MINUTOS),
    direccion: servicio.direccion,
    ...(visual.esPendientePago ? { esPendientePago: true } : {}),
  };
}

export interface FilaDetalle {
  etiqueta: string;
  valor: string;
}

// Filas de la pantalla de detalle: estado, tipo, precio, vehículo, dirección, recogida e indicaciones (si hay).
export function filasDetalle(servicio: ServicioDetalle): FilaDetalle[] {
  const tarjeta = datosTarjeta(servicio);
  const filas: FilaDetalle[] = [
    { etiqueta: 'Estado', valor: tarjeta.estado },
    { etiqueta: 'Tipo de lavado', valor: tarjeta.tipoLavado },
    { etiqueta: 'Precio', valor: formatearCop(servicio.precio) },
    { etiqueta: 'Vehículo', valor: tarjeta.vehiculo },
    { etiqueta: 'Dirección de recogida', valor: tarjeta.direccion },
    { etiqueta: 'Fecha y hora de recogida', valor: tarjeta.fechaHora },
  ];
  if (servicio.indicacionesAcceso) {
    filas.push({ etiqueta: 'Indicaciones de acceso', valor: servicio.indicacionesAcceso });
  }
  if (servicio.notas) {
    filas.push({ etiqueta: 'Recomendaciones especiales', valor: servicio.notas });
  }
  return filas;
}
