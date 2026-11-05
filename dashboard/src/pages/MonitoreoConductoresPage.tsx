import { useState, useMemo, type FC } from 'react';
import { useConductoresEnVivo } from '../hooks/useConductoresEnVivo';
import { MapaConductoresEnVivo } from '../components/mapa/MapaConductoresEnVivo';
import {
  Navigation,
  RefreshCw,
  Search,
  Car,
  Phone,
  Clock,
  AlertCircle,
} from 'lucide-react';

export const MonitoreoConductoresPage: FC = () => {
  const { conductores, cargando, error, enLinea, refrescar, ultimoEventoAt } =
    useConductoresEnVivo();

  const [busqueda, setBusqueda] = useState<string>('');
  const [conductorSeleccionadoId, setConductorSeleccionadoId] = useState<string | null>(null);

  // Si el conductor seleccionado ya no figura entre los disponibles, se anula la selección
  const idSeleccionadoValido = conductores.some((c) => c.id === conductorSeleccionadoId)
    ? conductorSeleccionadoId
    : null;

  // Filtrado reactivo por nombre de conductor o teléfono
  const conductoresFiltrados = useMemo(() => {
    if (!busqueda.trim()) return conductores;
    const q = busqueda.toLowerCase().trim();
    return conductores.filter(
      (c) =>
        c.nombreCompleto.toLowerCase().includes(q) ||
        (c.telefono && c.telefono.includes(q)),
    );
  }, [conductores, busqueda]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 110px)', gap: '16px' }}>
      {/* Encabezado y Barra de Métricas */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: 'var(--primary-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Navigation size={20} color="var(--primary)" />
            </div>
            <div>
              <h2 style={{ fontSize: '22px', fontWeight: 800, letterSpacing: '-0.4px', margin: 0 }}>
                Monitoreo de Conductores en Vivo
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-sub)', margin: '2px 0 0' }}>
                Mapa geoespacial en tiempo real de conductores con disponibilidad activa en Manizales
              </p>
            </div>
          </div>
        </div>

        {/* Indicadores de Estado y Acciones */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Badge de Estado Realtime */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 14px',
              borderRadius: '20px',
              background: enLinea ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
              border: `1px solid ${enLinea ? '#10B981' : '#EF4444'}`,
            }}
          >
            <div
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: enLinea ? '#10B981' : '#EF4444',
                boxShadow: enLinea ? '0 0 8px #10B981' : 'none',
              }}
            />
            <span
              style={{
                fontSize: '12px',
                fontWeight: 700,
                color: enLinea ? '#065F46' : '#991B1B',
              }}
            >
              {enLinea ? 'Realtime Activo' : 'Reconectando'}
            </span>
          </div>

          {ultimoEventoAt && (
            <div
              style={{
                fontSize: '12px',
                color: 'var(--text-sub)',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Clock size={13} />
              <span>
                {ultimoEventoAt.toLocaleTimeString('es-CO', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </div>
          )}

          {/* Botón de Refresco Manual */}
          <button
            type="button"
            onClick={() => void refrescar()}
            disabled={cargando}
            className="btn btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              padding: '8px 14px',
              borderRadius: '8px',
              cursor: cargando ? 'not-allowed' : 'pointer',
            }}
            title="Refrescar datos de la API"
          >
            <RefreshCw size={15} className={cargando ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Alerta de error si ocurre */}
      {error && (
        <div
          style={{
            padding: '12px 16px',
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            color: 'var(--danger-text)',
            fontSize: '13px',
          }}
        >
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Contenedor Principal: Mapa + Panel Lateral de Conductores */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '16px', flex: 1, minHeight: 0 }}>
        {/* Mapa Interactivo de Mapbox */}
        <div style={{ height: '100%', minHeight: 0 }}>
          <MapaConductoresEnVivo
            conductores={conductoresFiltrados}
            conductorSeleccionadoId={idSeleccionadoValido}
            onSeleccionarConductor={(c) => setConductorSeleccionadoId(c?.id ?? null)}
          />
        </div>

        {/* Panel Lateral con Listado y Búsqueda */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            borderRadius: '14px',
            overflow: 'hidden',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          {/* Cabecera del Panel */}
          <div style={{ padding: '16px', borderBottom: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Car size={18} color="var(--primary)" />
                <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                  Disponibles ({conductores.length})
                </h3>
              </div>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '12px',
                  background: 'var(--success-bg)',
                  color: 'var(--success-text)',
                  border: '1px solid var(--success-border)',
                }}
              >
                Solo Disponibles
              </span>
            </div>

            {/* Buscador de Conductores */}
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                color="var(--text-sub)"
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                type="text"
                placeholder="Buscar por nombre o teléfono..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 10px 8px 32px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-color)',
                  fontSize: '13px',
                  outline: 'none',
                  background: 'var(--bg-main)',
                }}
              />
            </div>
          </div>

          {/* Lista scrolleable de conductores */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {cargando && conductores.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px 10px', color: 'var(--text-sub)' }}>
                <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 10px' }} />
                <p style={{ fontSize: '13px', margin: 0 }}>Cargando conductores...</p>
              </div>
            ) : conductoresFiltrados.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-sub)' }}>
                <Car size={32} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
                <p style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', margin: '0 0 4px' }}>
                  {busqueda ? 'No se encontraron resultados' : 'No hay conductores disponibles'}
                </p>
                <p style={{ fontSize: '12px', margin: 0 }}>
                  {busqueda
                    ? 'Intenta con otro término de búsqueda.'
                    : 'Cuando un conductor se conecte a la app, aparecerá automáticamente aquí.'}
                </p>
              </div>
            ) : (
              conductoresFiltrados.map((c) => {
                const esSeleccionado = idSeleccionadoValido === c.id;
                const horaReporte = c.ultimaActualizacion
                  ? new Date(c.ultimaActualizacion).toLocaleTimeString('es-CO', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })
                  : null;

                return (
                  <div
                    key={c.id}
                    onClick={() => setConductorSeleccionadoId(c.id)}
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      border: `1.5px solid ${esSeleccionado ? 'var(--primary)' : 'var(--border-color)'}`,
                      background: esSeleccionado ? 'var(--primary-subtle)' : 'var(--bg-main)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            background: '#10B981',
                          }}
                        />
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                          {c.nombreCompleto}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          color: '#047857',
                          background: '#ECFDF5',
                          padding: '2px 6px',
                          borderRadius: '4px',
                        }}
                      >
                        Disponible
                      </span>
                    </div>

                    {c.telefono && (
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Phone size={12} />
                        <span>{c.telefono}</span>
                      </p>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: 'var(--text-sub)', borderTop: '1px dashed var(--border-color)', paddingTop: '6px' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={11} />
                        <span>{horaReporte ? `GPS: ${horaReporte}` : 'Reciente'}</span>
                      </span>
                      <span style={{ fontWeight: 600, color: 'var(--primary)' }}>Ver en mapa →</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pie de Panel con Resumen */}
          <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-color)', background: 'var(--bg-card-hover)', fontSize: '12px', color: 'var(--text-sub)' }}>
            <span>Filtro activo: </span>
            <strong style={{ color: 'var(--text-main)' }}>estado_disponibilidad = disponible</strong>
          </div>
        </div>
      </div>
    </div>
  );
};
