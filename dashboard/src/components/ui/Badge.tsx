import type { FC } from 'react';
import type { EstadoServicio } from '../../api/tipos';

const ESTADOS_MAP: Record<EstadoServicio, { label: string; type: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }> = {
  solicitado: { label: 'Solicitado', type: 'info' },
  conductor_asignado: { label: 'Conductor Asignado', type: 'info' },
  en_camino_recogida: { label: 'En Camino Recogida', type: 'info' },
  inspeccion_inicial: { label: 'Inspección Inicial', type: 'warning' },
  en_camino_lavadero: { label: 'En Camino Lavadero', type: 'info' },
  en_lavadero: { label: 'En Lavadero', type: 'info' },
  lavado_en_proceso: { label: 'Lavando', type: 'warning' },
  lavado_terminado: { label: 'Lavado Terminado', type: 'success' },
  en_camino_regreso: { label: 'Regresando', type: 'info' },
  vehiculo_entregado: { label: 'Entregado', type: 'success' },
  servicio_finalizado: { label: 'Finalizado', type: 'success' },
  cancelado: { label: 'Cancelado', type: 'danger' },
};

export const EstadoBadge: FC<{ estado: EstadoServicio | string }> = ({ estado }) => {
  const config = ESTADOS_MAP[estado as EstadoServicio] || { label: estado, type: 'neutral' };
  return <span className={`badge badge-${config.type}`}>{config.label}</span>;
};

export const ConfianzaBadge: FC<{ banda: 'baja' | 'media' | 'alta' | null; valor?: number | null }> = ({
  banda,
  valor,
}) => {
  if (!banda) {
    return <span className="badge badge-neutral">Sin calibrar</span>;
  }

  const map = {
    baja: { label: 'Confianza Baja (Alerta)', type: 'danger' },
    media: { label: 'Confianza Media', type: 'warning' },
    alta: { label: 'Confianza Alta', type: 'success' },
  };

  const conf = map[banda];
  const pct = valor !== undefined && valor !== null ? ` (${(valor * 100).toFixed(0)}%)` : '';

  return (
    <span className={`badge badge-${conf.type}`}>
      {conf.label}
      {pct}
    </span>
  );
};
