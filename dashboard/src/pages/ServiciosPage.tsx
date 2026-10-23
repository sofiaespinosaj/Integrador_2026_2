import { useState, useEffect, type FC } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../api/admin.api';
import type { ServicioListado } from '../api/tipos';
import { EstadoBadge } from '../components/ui/Badge';
import { AlertTriangle, ChevronLeft, ChevronRight, Eye } from 'lucide-react';

export const ServiciosPage: FC = () => {
  const [servicios, setServicios] = useState<ServicioListado[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [estado, setEstado] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    adminApi
      .getServicios({
        estado: estado || undefined,
        page,
        limit: 15,
      })
      .then((res) => {
        if (!ignore) {
          setServicios(res.items);
          setTotal(res.total);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err.message || 'Error al cargar servicios.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [page, estado]);

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(val);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px' }}>
            Supervisión de Servicios
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Consulta de operaciones, estados y trazabilidad de extremo a extremo
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <select
            className="input-field"
            style={{ width: 'auto', padding: '8px 14px', fontSize: '13px' }}
            value={estado}
            onChange={(e) => {
              setLoading(true);
              setEstado(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos los estados</option>
            <option value="solicitado">Solicitado</option>
            <option value="conductor_asignado">Conductor Asignado</option>
            <option value="en_camino_recogida">En Camino Recogida</option>
            <option value="inspeccion_inicial">Inspección Inicial</option>
            <option value="en_camino_lavadero">En Camino Lavadero</option>
            <option value="en_lavadero">En Lavadero</option>
            <option value="lavado_en_proceso">Lavado en Proceso</option>
            <option value="lavado_terminado">Lavado Terminado</option>
            <option value="en_camino_regreso">En Camino Regreso</option>
            <option value="vehiculo_entregado">Vehículo Entregado</option>
            <option value="servicio_finalizado">Finalizado</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#f87171', borderRadius: '12px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrapper" style={{ border: 'none', borderRadius: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Servicio ID</th>
                <th>Estado Actual</th>
                <th>Vehículo</th>
                <th>Cliente</th>
                <th>Conductor</th>
                <th>Tarifa Cobrada</th>
                <th>Fecha de Creación</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    Cargando listado de servicios...
                  </td>
                </tr>
              ) : servicios.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    No se encontraron servicios bajo los filtros aplicados.
                  </td>
                </tr>
              ) : (
                servicios.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <code style={{ fontSize: '12px', color: '#4FC3F7' }}>...{s.id.slice(-8)}</code>
                    </td>
                    <td>
                      <EstadoBadge estado={s.estado} />
                    </td>
                    <td>
                      {s.vehiculo ? (
                        <div>
                          <strong style={{ letterSpacing: '0.5px' }}>{s.vehiculo.placa}</strong>
                          <span style={{ fontSize: '11px', color: 'var(--text-sub)', display: 'block' }}>
                            {s.vehiculo.marca} {s.vehiculo.linea}
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-sub)' }}>Sin vehículo</span>
                      )}
                    </td>
                    <td>{s.cliente?.nombre || 'N/A'}</td>
                    <td>{s.conductor?.nombre || <span style={{ color: 'var(--text-sub)' }}>Sin asignar</span>}</td>
                    <td style={{ fontWeight: 600 }}>{formatCOP(s.precio)}</td>
                    <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {new Date(s.creadoAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td>
                      <Link
                        to={`/servicios/${s.id}`}
                        className="btn btn-secondary"
                        style={{ padding: '6px 12px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <Eye size={13} />
                        <span>Supervisar</span>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderTop: '1px solid var(--border-color)', fontSize: '13px', color: 'var(--text-sub)' }}>
          <div>Total: {total} servicios registrados</div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => {
                setLoading(true);
                setPage((p) => Math.max(1, p - 1));
              }}
              disabled={page === 1 || loading}
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <ChevronLeft size={14} />
              <span>Anterior</span>
            </button>
            <span style={{ padding: '6px 10px', fontWeight: 600, color: 'var(--text-main)' }}>
              Página {page}
            </span>
            <button
              onClick={() => {
                setLoading(true);
                setPage((p) => p + 1);
              }}
              disabled={servicios.length < 15 || loading}
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>Siguiente</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
