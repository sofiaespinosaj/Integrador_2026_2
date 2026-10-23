import type { FC } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import type { EstadoServicio } from '../../api/tipos';

interface ServiciosChartProps {
  serviciosPorEstado: Record<EstadoServicio, number>;
}

const ESTADOS_NOMBRES: Record<string, string> = {
  solicitado: 'Solicitado',
  conductor_asignado: 'Conductor asignado',
  en_camino_recogida: 'Camino a recogida',
  inspeccion_inicial: 'Inspección inicial',
  en_camino_lavadero: 'Camino a lavadero',
  en_lavadero: 'En lavadero',
  lavado_en_proceso: 'Lavado en proceso',
  lavado_terminado: 'Lavado terminado',
  en_camino_regreso: 'Camino a regreso',
  vehiculo_entregado: 'Vehículo entregado',
  cancelado: 'Cancelado',
};

export const ServiciosChart: FC<ServiciosChartProps> = ({ serviciosPorEstado }) => {
  const data = Object.entries(serviciosPorEstado)
    .filter(([_, count]) => count > 0)
    .map(([estado, count]) => ({
      estado: ESTADOS_NOMBRES[estado] || estado.replaceAll('_', ' '),
      estadoOriginal: estado,
      conteo: count,
    }));

  if (data.length === 0) {
    return (
      <div style={{ height: '300px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-sub)', fontSize: '13px' }}>
        No hay servicios registrados en este rango de fechas.
      </div>
    );
  }

  const getColor = (estado: string) => {
    if (estado.includes('finalizado') || estado.includes('entregado')) return '#10b981';
    if (estado.includes('cancelado')) return '#ef4444';
    if (estado.includes('inspeccion') || estado.includes('lavado')) return '#f59e0b';
    return '#1E88E5';
  };

  return (
    <div style={{ width: '100%', height: '100%', minHeight: '340px' }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 15, left: -20, bottom: 45 }}>
          <XAxis
            dataKey="estado"
            stroke="#64748b"
            fontSize={11}
            tickLine={false}
            interval={0}
            angle={-25}
            textAnchor="end"
          />
          <YAxis stroke="#64748b" fontSize={11} tickLine={false} allowDecimals={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#0D1B2A',
              boxShadow: '0 4px 12px rgba(13, 27, 42, 0.08)',
            }}
            formatter={(value: any) => [`${value} servicios`, 'Total']}
          />
          <Bar dataKey="conteo" radius={[6, 6, 0, 0]}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={getColor(entry.estadoOriginal)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
