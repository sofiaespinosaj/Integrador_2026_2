import type { EstadoSeccion } from '../domain/seccion';
import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { activos, elegirServicioActivo } from '../domain/servicioActivo';
import { modeloTarjetaActiva, type ExtrasTarjeta } from '../domain/tarjetaActiva';
import { BannerBienvenida } from './BannerBienvenida';
import { SeccionConEstado } from './SeccionConEstado';
import { TarjetaServicioActiva } from './TarjetaServicioActiva';

interface Props {
  estado: EstadoSeccion<ServicioDetalle[]>;
  onReintentar: () => void;
  // Espacios opcionales de la tarjeta (conductor, ETA, rastreo). Hoy Inicio no los pasa: no hay fuente.
  extras?: ExtrasTarjeta;
  onSolicitar: () => void;
  onAbrirServicio: (id: string) => void;
  onVerActivos: () => void;
}

// Un solo espacio superior con dos estados: sin servicio activo, la bienvenida; con alguno, la tarjeta del más
// próximo. Si falla la carga se muestra el error (no se afirma «sin servicios» sin saberlo).
export function BannerSuperior({ estado, onReintentar, extras, onSolicitar, onAbrirServicio, onVerActivos }: Props) {
  return (
    <SeccionConEstado estado={estado} onReintentar={onReintentar} alturaEsqueleto={168}>
      {(servicios) => {
        const lista = activos(servicios);
        const elegido = elegirServicioActivo(lista);
        if (!elegido) return <BannerBienvenida onSolicitar={onSolicitar} />;
        return (
          <TarjetaServicioActiva
            modelo={modeloTarjetaActiva(elegido, extras, lista.length)}
            onAbrir={() => onAbrirServicio(elegido.id)}
            onVerActivos={onVerActivos}
          />
        );
      }}
    </SeccionConEstado>
  );
}
