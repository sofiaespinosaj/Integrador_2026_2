import { useState, useEffect, type FC } from 'react';
import { adminApi, obtenerTodosLosRegistros } from '../api/admin.api';
import type { ClienteListado } from '../api/tipos';
import { exportarTablaAPdf, type ColumnaPdf } from '../utils/exportarPdf';
import { ExportPdfButton } from '../components/ui/ExportPdfButton';
import { useDebounce } from '../hooks/useDebounce';
import {
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  RotateCcw,
  Search,
} from 'lucide-react';

const COLUMNAS_PDF_CLIENTES: ColumnaPdf<ClienteListado>[] = [
  { header: 'Nombre Completo', accessor: (c) => c.nombre || 'Sin nombre' },
  { header: 'Correo Electrónico', accessor: (c) => c.correo || 'N/A' },
  { header: 'Cédula', accessor: (c) => c.cedula || 'N/A' },
  { header: 'Teléfono', accessor: (c) => c.telefono || 'Sin registrar' },
  {
    header: 'Estado Verificación',
    accessor: (c) => (c.rostroVerificado ? 'Verificado' : 'Sin verificar'),
  },
];

export const ClientesPage: FC = () => {
  const [clientes, setClientes] = useState<ClienteListado[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [busqueda, setBusqueda] = useState<string>('');
  const busquedaDebounced = useDebounce(busqueda, 300);
  const [filtroEstado, setFiltroEstado] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [exportando, setExportando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    adminApi
      .getClientes({
        page,
        limit: 15,
        buscar: busquedaDebounced.trim() || undefined,
        estado: filtroEstado || undefined,
      })
      .then((res) => {
        if (!ignore) {
          setClientes(res.items);
          setTotal(res.total);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err.message || 'Error al cargar clientes.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [page, busquedaDebounced, filtroEstado]);

  const handleExportarPdf = async () => {
    setExportando(true);
    setError(null);
    try {
      const todosLosClientes = await obtenerTodosLosRegistros((p, l) =>
        adminApi.getClientes({
          page: p,
          limit: l,
          buscar: busquedaDebounced.trim() || undefined,
          estado: filtroEstado || undefined,
        }),
      );

      const filtrosActivos: string[] = [];
      if (busquedaDebounced.trim()) filtrosActivos.push(`Búsqueda: "${busquedaDebounced.trim()}"`);
      if (filtroEstado === 'verificado') filtrosActivos.push('Estado: Verificados');
      if (filtroEstado === 'sin_verificar') filtrosActivos.push('Estado: Sin verificar');

      exportarTablaAPdf({
        titulo: 'Reporte de Usuarios / Clientes Registrados',
        subtituloFiltros: filtrosActivos.join(' | ') || 'Todos los clientes',
        nombreArchivo: 'reporte-usuarios-clientes',
        columnas: COLUMNAS_PDF_CLIENTES,
        datos: todosLosClientes,
        orientacion: 'landscape',
        formato: 'letter',
      });
    } catch (err: any) {
      setError(err.message || 'Error al exportar los clientes a PDF.');
    } finally {
      setExportando(false);
    }
  };

  const handleCambiarVerificacion = async (id: string, verificado: boolean) => {
    setProcesandoId(id);
    setError(null);
    setMensajeExito(null);
    try {
      const updated = await adminApi.actualizarEstadoCliente(id, verificado);
      setClientes((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setMensajeExito(
        verificado
          ? 'El cliente ha sido marcado como verificado exitosamente.'
          : 'Se ha revocado la verificación del cliente.',
      );
      setTimeout(() => setMensajeExito(null), 4000);
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar el estado de verificación del cliente.');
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
            Clientes Registrados
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Supervisión de usuarios y gestión de verificación en la plataforma
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minWidth: '240px' }}>
            <input
              type="text"
              placeholder="Buscar por nombre, correo o cédula..."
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
            value={filtroEstado}
            onChange={(e) => {
              setFiltroEstado(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos los estados</option>
            <option value="verificado">Verificados</option>
            <option value="sin_verificar">Sin verificar</option>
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
                <th>Nombre Completo</th>
                <th>Correo Electrónico</th>
                <th>Cédula</th>
                <th>Teléfono</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {loading && clientes.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    Cargando listado de clientes...
                  </td>
                </tr>
              ) : clientes.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    No se encontraron clientes bajo los filtros aplicados.
                  </td>
                </tr>
              ) : (
                clientes.map((c) => {
                  const estaVerificado = Boolean(c.rostroVerificado);
                  return (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 600 }}>{c.nombre || 'Sin nombre'}</td>
                      <td>{c.correo || 'N/A'}</td>
                      <td>
                        <code>{c.cedula || 'N/A'}</code>
                      </td>
                      <td>{c.telefono || 'Sin registrar'}</td>
                      <td>
                        {estaVerificado ? (
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'rgba(16, 185, 129, 0.12)',
                              color: '#34d399',
                              border: '1px solid rgba(16, 185, 129, 0.3)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <CheckCircle2 size={12} />
                            <span>Verificado</span>
                          </span>
                        ) : (
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'rgba(148, 163, 184, 0.12)',
                              color: '#94a3b8',
                              border: '1px solid rgba(148, 163, 184, 0.25)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <span>Sin verificar</span>
                          </span>
                        )}
                      </td>
                      <td>
                        {estaVerificado ? (
                          <button
                            onClick={() => handleCambiarVerificacion(c.id, false)}
                            disabled={procesandoId === c.id}
                            className="btn btn-secondary"
                            style={{
                              padding: '6px 12px',
                              fontSize: '12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              color: '#f87171',
                            }}
                            title="Revocar verificación del cliente"
                          >
                            <RotateCcw size={13} />
                            <span>{procesandoId === c.id ? 'Guardando...' : 'Revocar'}</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleCambiarVerificacion(c.id, true)}
                            disabled={procesandoId === c.id}
                            className="btn btn-secondary"
                            style={{
                              padding: '6px 12px',
                              fontSize: '12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              color: '#34d399',
                            }}
                          >
                            <UserCheck size={14} />
                            <span>{procesandoId === c.id ? 'Guardando...' : 'Aprobar Manual'}</span>
                          </button>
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
            Mostrando {clientes.length} de {total} clientes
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
