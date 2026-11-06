import { useState, useEffect, type FC } from 'react';
import { adminApi, obtenerTodosLosRegistros } from '../api/admin.api';
import type { ConductorListado } from '../api/tipos';
import { exportarTablaAPdf, type ColumnaPdf } from '../utils/exportarPdf';
import { ExportPdfButton } from '../components/ui/ExportPdfButton';
import { useDebounce } from '../hooks/useDebounce';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  Search,
} from 'lucide-react';

const COLUMNAS_PDF_CONDUCTORES: ColumnaPdf<ConductorListado>[] = [
  { header: 'Nombre del Conductor', accessor: (c) => c.nombre || 'Sin nombre' },
  { header: 'Cédula', accessor: (c) => c.cedula || 'N/A' },
  { header: 'Teléfono', accessor: (c) => c.telefono || 'Sin registrar' },
  { header: 'Estado Verificación', accessor: (c) => c.estadoVerificacion || 'Sin registrar' },
  { header: 'Disponibilidad', accessor: (c) => c.estadoDisponibilidad || 'bloqueado' },
  {
    header: 'Biometría Facial',
    accessor: (c) => (c.rostroVerificado ? 'Verificado' : 'Sin verificar'),
  },
  { header: 'Vencimiento Licencia', accessor: (c) => c.vencimientoLicencia || 'No registrada' },
];

export const ConductoresPage: FC = () => {
  const [conductores, setConductores] = useState<ConductorListado[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [estado, setEstado] = useState<string>('');
  const [disponibilidad, setDisponibilidad] = useState<string>('');
  const [busqueda, setBusqueda] = useState<string>('');
  const busquedaDebounced = useDebounce(busqueda, 300);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportando, setExportando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    adminApi
      .getConductores({
        estado: estado || undefined,
        disponibilidad: disponibilidad || undefined,
        buscar: busquedaDebounced.trim() || undefined,
        page,
        limit: 15,
      })
      .then((res) => {
        if (!ignore) {
          setConductores(res.items);
          setTotal(res.total);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err.message || 'Error al cargar conductores.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [page, estado, disponibilidad, busquedaDebounced]);

  const handleExportarPdf = async () => {
    setExportando(true);
    setError(null);
    try {
      const todosLosConductores = await obtenerTodosLosRegistros((p, l) =>
        adminApi.getConductores({
          estado: estado || undefined,
          disponibilidad: disponibilidad || undefined,
          buscar: busquedaDebounced.trim() || undefined,
          page: p,
          limit: l,
        }),
      );

      const filtrosActivos: string[] = [];
      if (estado) filtrosActivos.push(`Verificación: ${estado}`);
      if (disponibilidad) filtrosActivos.push(`Disponibilidad: ${disponibilidad}`);
      if (busquedaDebounced.trim()) filtrosActivos.push(`Búsqueda: "${busquedaDebounced.trim()}"`);

      exportarTablaAPdf({
        titulo: 'Reporte de Conductores Registrados',
        subtituloFiltros: filtrosActivos.join(' | ') || 'Todos los conductores',
        nombreArchivo: 'reporte-conductores',
        columnas: COLUMNAS_PDF_CONDUCTORES,
        datos: todosLosConductores,
        orientacion: 'landscape',
        formato: 'letter',
      });
    } catch (err: any) {
      setError(err.message || 'Error al exportar conductores a PDF.');
    } finally {
      setExportando(false);
    }
  };

  const handleCambiarEstado = async (
    id: string,
    nuevoEstado: 'verificado' | 'aprobado' | 'pendiente' | 'rechazado',
  ) => {
    setProcesandoId(id);
    setError(null);
    setMensajeExito(null);
    try {
      const updated = await adminApi.actualizarEstadoConductor(id, nuevoEstado);
      setConductores((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setMensajeExito(`El estado del conductor se actualizó exitosamente a «${nuevoEstado}».`);
      setTimeout(() => setMensajeExito(null), 4000);
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar el estado del conductor.');
    } finally {
      setProcesandoId(null);
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '24px',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px' }}>
            Conductores Registrados
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Supervisión y verificación manual de conductores en la plataforma
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minWidth: '220px' }}>
            <input
              type="text"
              placeholder="Buscar por nombre, cédula o tel..."
              className="input-field"
              style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: '13px' }}
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setPage(1);
              }}
            />
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: '10px',
                top: '11px',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
          </div>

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
            <option value="">Todos los estados de verificación</option>
            <option value="pendiente">Pendientes de Aprobación</option>
            <option value="verificado">Verificados</option>
            <option value="aprobado">Aprobados</option>
            <option value="rechazado">Rechazados</option>
            <option value="sin_registrar">Sin Registrar</option>
          </select>

          <select
            className="input-field"
            style={{ width: 'auto', padding: '8px 14px', fontSize: '13px' }}
            value={disponibilidad}
            onChange={(e) => {
              setLoading(true);
              setDisponibilidad(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas las disponibilidades</option>
            <option value="disponible">Disponibles</option>
            <option value="ocupado">Ocupados</option>
            <option value="inactivo">Inactivos</option>
            <option value="bloqueado">Bloqueados</option>
          </select>

          <ExportPdfButton
            onClick={handleExportarPdf}
            disabled={loading || total === 0}
            cargando={exportando}
            totalRegistros={total}
          />
        </div>
      </div>

      {error && (
        <div style={{ padding: '14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#f87171', borderRadius: '12px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {mensajeExito && (
        <div style={{ padding: '14px', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#34d399', borderRadius: '12px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={18} />
          <span>{mensajeExito}</span>
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrapper" style={{ border: 'none', borderRadius: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre del Conductor</th>
                <th>Cédula</th>
                <th>Teléfono</th>
                <th>Estado Verificación</th>
                <th>Disponibilidad</th>
                <th>Biometría Facial</th>
                <th>Vencimiento Licencia</th>
                <th>Verificación Manual</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    Cargando listado de conductores...
                  </td>
                </tr>
              ) : conductores.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    No se encontraron conductores bajo este filtro.
                  </td>
                </tr>
              ) : (
                conductores.map((c) => {
                  const esVerificado = c.estadoVerificacion === 'verificado' || c.estadoVerificacion === 'aprobado';
                  return (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 600 }}>{c.nombre || 'Sin nombre'}</td>
                      <td>
                        <code>{c.cedula || 'N/A'}</code>
                      </td>
                      <td>{c.telefono || 'Sin registrar'}</td>
                      <td>
                        <span className={`badge ${c.estadoVerificacion === 'pendiente' ? 'badge-warning' : esVerificado ? 'badge-success' : 'badge-neutral'}`}>
                          {c.estadoVerificacion || 'Sin registrar'}
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-info">{c.estadoDisponibilidad || 'bloqueado'}</span>
                      </td>
                      <td>
                        {c.rostroVerificado ? (
                          <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCircle2 size={12} />
                            <span>Verificado</span>
                          </span>
                        ) : (
                          <span className="badge badge-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <XCircle size={12} />
                            <span>Sin verificar</span>
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {c.vencimientoLicencia || 'No registrada'}
                      </td>
                      <td>
                        {!esVerificado ? (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              onClick={() => handleCambiarEstado(c.id, 'verificado')}
                              disabled={procesandoId === c.id}
                              className="btn btn-primary"
                              style={{ padding: '6px 12px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                            >
                              <UserCheck size={14} />
                              <span>{procesandoId === c.id ? 'Guardando...' : 'Aprobar'}</span>
                            </button>
                            <button
                              onClick={() => handleCambiarEstado(c.id, 'rechazado')}
                              disabled={procesandoId === c.id || c.estadoVerificacion === 'rechazado'}
                              className="btn btn-secondary"
                              style={{ padding: '6px 10px', fontSize: '12px', color: '#f87171' }}
                              title="Rechazar conductor"
                            >
                              Rechazar
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '12px', color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                              <CheckCircle2 size={13} />
                              <span>Aprobado</span>
                            </span>
                            <button
                              onClick={() => handleCambiarEstado(c.id, 'pendiente')}
                              disabled={procesandoId === c.id}
                              className="btn btn-secondary"
                              style={{ padding: '4px 8px', fontSize: '11px', color: 'var(--text-sub)' }}
                              title="Revocar aprobación y pasar a pendiente"
                            >
                              Revocar
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderTop: '1px solid var(--border-color)', fontSize: '13px', color: 'var(--text-sub)' }}>
          <div>
            Mostrando {conductores.length} de {total} conductores
          </div>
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
              disabled={page * 15 >= total || loading}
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
