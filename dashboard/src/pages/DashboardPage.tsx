import { useState, useEffect, type FC } from 'react';
import { adminApi } from '../api/admin.api';
import type { MetricasDashboardDto, AlertaDto } from '../api/tipos';
import { KpiCard } from '../components/ui/KpiCard';
import { AlertaCard } from '../components/ui/AlertaCard';
import { ServiciosChart } from '../components/charts/ServiciosChart';
import { EtapasChart } from '../components/charts/EtapasChart';
import { Link } from 'react-router-dom';
import { Filter, AlertOctagon, ArrowRight, CheckCircle2, AlertTriangle } from 'lucide-react';

export const DashboardPage: FC = () => {
  const [metricas, setMetricas] = useState<MetricasDashboardDto | null>(null);
  const [alertas, setAlertas] = useState<AlertaDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [desde, setDesde] = useState<string>('');
  const [hasta, setHasta] = useState<string>('');

  useEffect(() => {
    let ignore = false;
    Promise.all([
      adminApi.getMetricas(),
      adminApi.getAlertas(),
    ])
      .then(([m, a]) => {
        if (!ignore) {
          setMetricas(m);
          setAlertas(a.items.slice(0, 4));
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err.message || 'Error al cargar métricas del panel.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, []);

  const handleFiltrar = async () => {
    setLoading(true);
    setError(null);
    try {
      const [m, a] = await Promise.all([
        adminApi.getMetricas(desde || undefined, hasta || undefined),
        adminApi.getAlertas(),
      ]);
      setMetricas(m);
      setAlertas(a.items.slice(0, 4));
    } catch (err: any) {
      setError(err.message || 'Error al cargar métricas del panel.');
    } finally {
      setLoading(false);
    }
  };

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(val);

  return (
    <div>
      {/* Header con Filtros de Rango */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px' }}>
            Panel de Supervisión Global
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Consolidación operativa, telemetría e indicadores en tiempo real
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <input
            type="date"
            className="input-field"
            style={{ width: 'auto', padding: '8px 12px', fontSize: '13px' }}
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
          />
          <span style={{ color: 'var(--text-sub)' }}>→</span>
          <input
            type="date"
            className="input-field"
            style={{ width: 'auto', padding: '8px 12px', fontSize: '13px' }}
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
          />
          <button
            onClick={handleFiltrar}
            className="btn btn-secondary"
            style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Filter size={14} />
            <span>Filtrar</span>
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#f87171', borderRadius: '12px', marginBottom: '24px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {loading && !metricas ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-sub)' }}>
          <p>Cargando métricas consolidadas...</p>
        </div>
      ) : metricas ? (
        <>
          {/* Grid de KPIs Clave */}
          <div className="kpi-grid">
            <KpiCard
              label="Ingresos Operativos"
              value={formatCOP(metricas.ingresos.periodo)}
              subtext={`Acumulado histórico: ${formatCOP(metricas.ingresos.acumulado)}`}
              badge="Precio final"
              badgeType="success"
              accentColor="#10b981"
            />

            <KpiCard
              label="Servicios en el Período"
              value={metricas.totalServicios}
              subtext={`${metricas.completados} completados · ${metricas.cancelados} cancelados`}
              badge={`${metricas.completados} exitosos`}
              badgeType="info"
              accentColor="#1E88E5"
            />

            <KpiCard
              label="Conductores"
              value={`${metricas.conductores.activos} activos`}
              subtext={`${metricas.conductores.pendientesAprobacion} pendientes de aprobación manual`}
              badge={metricas.conductores.pendientesAprobacion > 0 ? `${metricas.conductores.pendientesAprobacion} pendientes` : 'Al día'}
              badgeType={metricas.conductores.pendientesAprobacion > 0 ? 'warning' : 'neutral'}
              accentColor="#f59e0b"
            />

            <Link to="/pqrs" style={{ textDecoration: 'none', color: 'inherit' }}>
              <KpiCard
                label="PQRS Abiertas"
                value={metricas.pqrs.abiertas !== null ? `${metricas.pqrs.abiertas} activas` : 'N/D'}
                subtext={
                  metricas.pqrs.abiertas !== null
                    ? `${metricas.pqrs.abiertas} radicadas pendientes de atención`
                    : 'Módulo de atención en desarrollo'
                }
                badge={metricas.pqrs.abiertas !== null && metricas.pqrs.abiertas > 0 ? `${metricas.pqrs.abiertas} pendientes` : 'Al día'}
                badgeType={metricas.pqrs.abiertas !== null && metricas.pqrs.abiertas > 0 ? 'warning' : 'neutral'}
                accentColor="#0284c7"
              />
            </Link>
          </div>

          {/* Sección de Alertas Destacadas */}
          <div style={{ marginBottom: '28px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertOctagon size={18} color="var(--danger)" />
                <h3 style={{ fontSize: '17px', fontWeight: 700 }}>
                  Casos Críticos & Telemetría IA (Atención Temprana)
                </h3>
                <span className="badge badge-danger">{metricas.alertas.total} activas</span>
              </div>
              <Link to="/alertas" style={{ fontSize: '13px', color: 'var(--primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span>Ver todas las alertas</span>
                <ArrowRight size={14} />
              </Link>
            </div>

            {alertas.length === 0 ? (
              <div className="card" style={{ padding: '20px', textAlign: 'center', color: 'var(--text-sub)', fontSize: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                <CheckCircle2 size={16} color="#10b981" />
                <span>No se detectan anomalías de baja certeza ni discrepancias en los servicios vigentes.</span>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(480px, 1fr))', gap: '12px' }}>
                {alertas.map((a, idx) => (
                  <AlertaCard key={idx} alerta={a} />
                ))}
              </div>
            )}
          </div>

          {/* Gráficos Operativos */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(480px, 1fr))', gap: '20px', marginBottom: '28px' }}>
            <div className="card">
              <h3 className="card-title">
                <span>Distribución de Servicios por Estado</span>
                <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 400 }}>Total: {metricas.totalServicios}</span>
              </h3>
              <ServiciosChart serviciosPorEstado={metricas.serviciosPorEstado} />
            </div>

            <div className="card">
              <h3 className="card-title">
                <span>Tiempo Promedio por Etapa</span>
                <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 400 }}>Minutos entre hitos</span>
              </h3>
              <EtapasChart etapas={metricas.tiempoPromedioPorEtapa} />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
