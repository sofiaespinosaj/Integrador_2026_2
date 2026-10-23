import type { FC } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import type { EtapaPromedio } from '../../api/tipos';

const ETAPAS_LEGIBLES: Record<string, string> = {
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

const formatearEstado = (estado: string) =>
  ETAPAS_LEGIBLES[estado] ||
  estado
    .split('_')
    .map((palabra) => palabra.charAt(0).toUpperCase() + palabra.slice(1))
    .join(' ');

export const EtapasChart: FC<{ etapas: EtapaPromedio[] }> = ({ etapas }) => {
  if (!etapas || etapas.length === 0) {
    return (
      <div style={{ height: '300px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-sub)', fontSize: '13px' }}>
        No hay suficientes transiciones de estados para calcular tiempos promedio.
      </div>
    );
  }

  const data = etapas.map((e) => ({
    etapa: `${formatearEstado(e.desde)} → ${formatearEstado(e.hasta)}`,
    desde: formatearEstado(e.desde),
    hasta: formatearEstado(e.hasta),
    minutos: e.minutos,
    muestras: e.muestras,
  }));

  // Asigna un espacio vertical holgado (~48px por barra) para evitar que los textos se peguen
  const alturaContenedor = Math.max(340, data.length * 48);

  return (
    <div style={{ width: '100%', height: `${alturaContenedor}px`, minHeight: '340px' }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 12, right: 30, left: 10, bottom: 12 }}
          barCategoryGap="20%"
        >
          <XAxis
            type="number"
            stroke="#64748b"
            fontSize={11}
            tickLine={false}
            unit=" min"
          />
          <YAxis
            type="category"
            dataKey="etapa"
            stroke="#94a3b8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            width={240}
            interval={0}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E2E8F0',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#0D1B2A',
              boxShadow: '0 4px 12px rgba(13, 27, 42, 0.08)',
            }}
            formatter={(val: any, _name: any, item: any) => [
              `${val} min promedio (${item.payload.muestras} servicio${item.payload.muestras === 1 ? '' : 's'})`,
              'Tiempo',
            ]}
            labelFormatter={(label: any) => `Etapa: ${label}`}
          />
          <Bar
            dataKey="minutos"
            fill="#29B6F6"
            radius={[0, 6, 6, 0]}
            barSize={16}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
