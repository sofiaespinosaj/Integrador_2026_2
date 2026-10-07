import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { esEstadoActivo } from '@/features/servicios/domain/estados';

type ServicioOrdenable = Pick<ServicioDetalle, 'estado' | 'fechaHoraRecogida'>;

// Servicios que cuentan como activos: los mismos que usa la app y el backend (todo menos finalizado y cancelado).
export function activos<T extends Pick<ServicioDetalle, 'estado'>>(servicios: readonly T[]): T[] {
  return servicios.filter((s) => esEstadoActivo(s.estado));
}

// El de recogida más próxima. La fecha es un instante ISO 8601 en UTC con el mismo formato en todos los servicios
// (`ServicioDetalle`), así que se compara como texto, sin `Date`: nada aquí usa el reloj del teléfono.
// En un empate gana el primero de la lista (el orden que entregó el backend).
export function elegirServicioActivo<T extends ServicioOrdenable>(servicios: readonly T[]): T | null {
  let elegido: T | null = null;
  for (const servicio of activos(servicios)) {
    if (elegido === null || servicio.fechaHoraRecogida < elegido.fechaHoraRecogida) elegido = servicio;
  }
  return elegido;
}

export function contarActivos(servicios: readonly Pick<ServicioDetalle, 'estado'>[]): number {
  return activos(servicios).length;
}

export type EstadoBanner = 'bienvenida' | 'servicioActivo';

// Sin servicios activos, el banner de bienvenida; con al menos uno, la tarjeta del servicio.
export function estadoBanner(servicios: readonly Pick<ServicioDetalle, 'estado'>[]): EstadoBanner {
  return contarActivos(servicios) > 0 ? 'servicioActivo' : 'bienvenida';
}

// «Ver los 3 servicios activos»: solo cuando hay más de uno.
export function textoVerActivos(total: number): string | null {
  return Number.isInteger(total) && total > 1 ? `Ver los ${total} servicios activos` : null;
}
