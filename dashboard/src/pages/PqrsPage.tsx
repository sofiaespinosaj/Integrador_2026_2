import { useState, useEffect, type FC } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, obtenerTodosLosRegistros } from '../api/admin.api';
import type { EstadoPqrs, PqrsDetalleAdmin, TipoPqrs } from '../api/tipos';
import { PqrsEstadoBadge, PqrsTipoBadge } from '../components/ui/Badge';
import { exportarTablaAPdf, type ColumnaPdf } from '../utils/exportarPdf';
import { ExportPdfButton } from '../components/ui/ExportPdfButton';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Search,
  MessageSquareWarning,
  CheckCircle2,
  Clock,
  ExternalLink,
} from 'lucide-react';

const COLUMNAS_PDF_PQRS: ColumnaPdf<PqrsDetalleAdmin>[] = [
  { header: 'Radicado', accessor: (p) => `#${p.radicado}` },
  { header: 'Tipo', accessor: (p) => p.tipo?.toUpperCase() || 'N/A' },
  { header: 'Asunto', accessor: (p) => p.asunto || 'Sin asunto' },
  {
    header: 'Solicitante',
    accessor: (p) =>
      p.usuario?.nombre
        ? `${p.usuario.nombre} ${p.usuario.apellido || ''}`.trim()
        : p.usuario?.email || 'N/A',
  },
  { header: 'Servicio', accessor: (p) => (p.servicio_id ? `...${p.servicio_id.slice(-8)}` : 'N/A') },
  { header: 'Estado', accessor: (p) => p.estado?.replace('_', ' ') || 'N/A' },
  {
    header: 'Fecha Radicación',
    accessor: (p) =>
      p.created_at
        ? new Date(p.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
        : 'N/A',
  },
];

export const PqrsPage: FC = () => {
  const [items, setItems] = useState<PqrsDetalleAdmin[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [estado, setEstado] = useState<string>('');
  const [tipo, setTipo] = useState<string>('');
  const [buscar, setBuscar] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [exportando, setExportando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    adminApi
      .getPqrs({
        estado: (estado as EstadoPqrs) || undefined,
        tipo: (tipo as TipoPqrs) || undefined,
        buscar: buscar.trim() || undefined,
        page,
        limit: 15,
      })
      .then((res) => {
        if (!ignore) {
          setItems(res.items);
          setTotal(res.total);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err?.message || 'Error al cargar las PQRS.');
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [page, estado, tipo, buscar]);

  const abiertas = items.filter((i) => i.estado === 'abierto').length;
  const enGestion = items.filter((i) => i.estado === 'en_proceso').length;
  const respondidas = items.filter((i) => i.estado === 'resuelto' || i.estado === 'cerrado').length;

  const handleExportarPdf = async () => {
    setExportando(true);
    setError(null);
    try {
      const todasLasPqrs = await obtenerTodosLosRegistros((p, l) =>
        adminApi.getPqrs({
          estado: (estado as EstadoPqrs) || undefined,
          tipo: (tipo as TipoPqrs) || undefined,
          buscar: buscar.trim() || undefined,
          page: p,
          limit: l,
        }),
      );

      const filtrosActivos: string[] = [];
      if (buscar.trim()) filtrosActivos.push(`Búsqueda: "${buscar.trim()}"`);
      if (estado) filtrosActivos.push(`Estado: ${estado}`);
      if (tipo) filtrosActivos.push(`Tipo: ${tipo}`);

      exportarTablaAPdf({
        titulo: 'Reporte de Gestión de PQRS',
        subtituloFiltros: filtrosActivos.join(' | ') || 'Todas las PQRS',
        nombreArchivo: 'reporte-pqrs',
        columnas: COLUMNAS_PDF_PQRS,
        datos: todasLasPqrs,
        orientacion: 'landscape',
        formato: 'letter',
      });
    } catch (err: any) {
      setError(err?.message || 'Error al exportar las PQRS a PDF.');
    } finally {
      setExportando(false);
    }
  };

  return (
    <div>
      {/* Encabezado */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px' }}>
            Bandeja de Gestión de PQRS
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Supervisión, radicación y respuesta formal a peticiones, quejas, reclamos y sugerencias
          </p>
        </div>

        <ExportPdfButton
          onClick={handleExportarPdf}
          disabled={loading || total === 0}
          cargando={exportando}
          totalRegistros={total}
        />
      </div>

      {/* KPI Cards Rápidos */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '24px' }}>
        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', backgroundColor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FileText size={22} color="#0369a1" />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Total en Página</div>
            <div style={{ fontSize: '20px', fontWeight: 800 }}>{items.length} <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-sub)' }}>de {total}</span></div>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', backgroundColor: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Clock size={22} color="#b45309" />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Radicadas Nuevas</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#b45309' }}>{abiertas}</div>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', backgroundColor: '#fed7aa', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <MessageSquareWarning size={22} color="#c2410c" />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>En Gestión</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#c2410c' }}>{enGestion}</div>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '42px', height: '42px', borderRadius: '10px', backgroundColor: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CheckCircle2 size={22} color="#15803d" />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Respondidas / Cerradas</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#15803d' }}>{respondidas}</div>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
          <Search size={16} color="var(--text-sub)" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            type="text"
            className="input-field"
            style={{ width: '100%', paddingLeft: '32px' }}
            placeholder="Buscar por radicado o asunto..."
            value={buscar}
            onChange={(e) => {
              setBuscar(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className="input-field"
          style={{ width: 'auto', minWidth: '160px' }}
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todos los Estados</option>
          <option value="abierto">Radicada (Abierta)</option>
          <option value="en_proceso">En gestión</option>
          <option value="resuelto">Respondida</option>
          <option value="cerrado">Cerrada</option>
        </select>

        <select
          className="input-field"
          style={{ width: 'auto', minWidth: '150px' }}
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todos los Tipos</option>
          <option value="peticion">Petición</option>
          <option value="queja">Queja</option>
          <option value="reclamo">Reclamo</option>
          <option value="sugerencia">Sugerencia</option>
        </select>
      </div>

      {/* Contenido Tabla */}
      {error ? (
        <div className="card" style={{ padding: '24px', textAlign: 'center', color: 'var(--danger)' }}>
          <AlertTriangle size={32} style={{ margin: '0 auto 8px' }} />
          <p>{error}</p>
        </div>
      ) : loading ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-sub)' }}>
          <p>Cargando registros de PQRS...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-sub)' }}>
          <FileText size={40} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
          <p style={{ fontWeight: 600, fontSize: '15px' }}>No se encontraron radicados de PQRS</p>
          <p style={{ fontSize: '12px', marginTop: '4px' }}>Prueba ajustando los filtros o el término de búsqueda</p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr>
                  <th style={{ padding: '12px 16px' }}>Radicado</th>
                  <th style={{ padding: '12px 16px' }}>Tipo</th>
                  <th style={{ padding: '12px 16px' }}>Asunto</th>
                  <th style={{ padding: '12px 16px' }}>Solicitante</th>
                  <th style={{ padding: '12px 16px' }}>Servicio Vinculado</th>
                  <th style={{ padding: '12px 16px' }}>Fecha</th>
                  <th style={{ padding: '12px 16px' }}>Estado</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 800, color: 'var(--primary)' }}>
                      #{item.radicado}
                    </td>

                    <td style={{ padding: '12px 16px' }}>
                      <PqrsTipoBadge tipo={item.tipo} />
                    </td>

                    <td style={{ padding: '12px 16px', maxWidth: '280px' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.asunto}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-sub)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.descripcion}
                      </div>
                    </td>

                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600 }}>
                        {item.usuario?.nombre ? `${item.usuario.nombre} ${item.usuario.apellido || ''}`.trim() : 'Usuario'}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-sub)' }}>
                        {item.usuario?.email ? (
                          <>
                            <span>{item.usuario.email}</span>
                            {item.usuario.rol && (
                              <span style={{ marginLeft: '4px', textTransform: 'capitalize', color: 'var(--primary)', fontWeight: 600 }}>
                                • {item.usuario.rol}
                              </span>
                            )}
                          </>
                        ) : (
                          <span style={{ textTransform: 'capitalize' }}>{item.usuario?.rol || 'Cliente'}</span>
                        )}
                      </div>
                    </td>

                    <td style={{ padding: '12px 16px' }}>
                      {item.servicio_id ? (
                        <Link
                          to={`/servicios/${item.servicio_id}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            color: 'var(--primary)',
                            fontSize: '12px',
                            fontWeight: 700,
                            textDecoration: 'none',
                          }}
                        >
                          Ver Servicio <ExternalLink size={12} />
                        </Link>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--text-sub)' }}>Ninguno</span>
                      )}
                    </td>

                    <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--text-sub)' }}>
                      {new Date(item.created_at).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </td>

                    <td style={{ padding: '12px 16px' }}>
                      <PqrsEstadoBadge estado={item.estado} />
                    </td>

                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <Link
                        to={`/pqrs/${item.id}`}
                        className="btn btn-secondary"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          fontSize: '12px',
                          fontWeight: 700,
                          textDecoration: 'none',
                        }}
                      >
                        <Eye size={14} /> Gestionar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Paginación */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderTop: '1px solid var(--border)' }}>
            <span style={{ fontSize: '12px', color: 'var(--text-sub)' }}>
              Mostrando {items.length} de {total} radicados
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                <ChevronLeft size={14} /> Anterior
              </button>
              <button
                className="btn btn-secondary"
                disabled={items.length < 15 || page * 15 >= total}
                onClick={() => setPage((p) => p + 1)}
                style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                Siguiente <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
