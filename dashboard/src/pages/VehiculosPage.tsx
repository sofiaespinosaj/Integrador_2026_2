import { useState, useEffect, type FC } from 'react';
import { adminApi, obtenerTodosLosRegistros } from '../api/admin.api';
import type { VehiculoListado } from '../api/tipos';
import { exportarTablaAPdf, type ColumnaPdf } from '../utils/exportarPdf';
import { ExportPdfButton } from '../components/ui/ExportPdfButton';
import { useDebounce } from '../hooks/useDebounce';
import { AlertTriangle, ChevronLeft, ChevronRight, Search } from 'lucide-react';

const COLUMNAS_PDF_VEHICULOS: ColumnaPdf<VehiculoListado>[] = [
  { header: 'Placa', accessor: (v) => v.placa },
  { header: 'Marca', accessor: (v) => v.marca || 'N/A' },
  {
    header: 'Línea / Modelo',
    accessor: (v) => `${v.linea || 'N/A'}${v.modelo ? ` (${v.modelo})` : ''}`,
  },
  { header: 'Color', accessor: (v) => v.color || 'Sin color' },
];

export const VehiculosPage: FC = () => {
  const [vehiculos, setVehiculos] = useState<VehiculoListado[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [busqueda, setBusqueda] = useState<string>('');
  const busquedaDebounced = useDebounce(busqueda, 300);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportando, setExportando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    adminApi
      .getVehiculos({
        page,
        limit: 15,
        buscar: busquedaDebounced.trim() || undefined,
      })
      .then((res) => {
        if (!ignore) {
          setVehiculos(res.items);
          setTotal(res.total);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err.message || 'Error al cargar vehículos.');
          setLoading(false);
        }
      });
    return () => {
      ignore = true;
    };
  }, [page, busquedaDebounced]);

  const handleExportarPdf = async () => {
    setExportando(true);
    setError(null);
    try {
      const todosLosVehiculos = await obtenerTodosLosRegistros((p, l) =>
        adminApi.getVehiculos({
          page: p,
          limit: l,
          buscar: busquedaDebounced.trim() || undefined,
        }),
      );

      exportarTablaAPdf({
        titulo: 'Reporte de Vehículos Vinculados',
        subtituloFiltros: busquedaDebounced.trim()
          ? `Búsqueda: "${busquedaDebounced.trim()}"`
          : 'Todos los vehículos',
        nombreArchivo: 'reporte-vehiculos',
        columnas: COLUMNAS_PDF_VEHICULOS,
        datos: todosLosVehiculos,
        orientacion: 'landscape',
        formato: 'letter',
      });
    } catch (err: any) {
      setError(err.message || 'Error al exportar los vehículos a PDF.');
    } finally {
      setExportando(false);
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
            Vehículos Vinculados
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Inventario automotriz habilitado para el servicio de lavado
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', minWidth: '240px' }}>
            <input
              type="text"
              placeholder="Filtrar por placa, marca, línea o color..."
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

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrapper" style={{ border: 'none', borderRadius: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Placa</th>
                <th>Marca</th>
                <th>Línea / Modelo</th>
                <th>Color</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    Cargando listado de vehículos...
                  </td>
                </tr>
              ) : vehiculos.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    No se encontraron vehículos bajo los filtros aplicados.
                  </td>
                </tr>
              ) : (
                vehiculos.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <strong style={{ fontSize: '15px', letterSpacing: '1px', color: 'var(--primary)' }}>
                        {v.placa}
                      </strong>
                    </td>
                    <td>{v.marca || 'N/A'}</td>
                    <td>
                      {v.linea || 'N/A'} {v.modelo ? `(${v.modelo})` : ''}
                    </td>
                    <td>
                      <span className="badge badge-neutral">{v.color || 'Sin color'}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderTop: '1px solid var(--border-color)', fontSize: '13px', color: 'var(--text-sub)' }}>
          <div>
            Mostrando {vehiculos.length} de {total} vehículos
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
