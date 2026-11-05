import { useState, useEffect, type FC } from 'react';
import { useParams, Link } from 'react-router-dom';
import { adminApi } from '../api/admin.api';
import type {
  ServicioDetalleAdmin,
  TrazabilidadAdminRespuesta,
  HistorialChatAdminRespuesta,
  TelemetriaServicioDto,
} from '../api/tipos';
import { EstadoBadge } from '../components/ui/Badge';
import { LineaTiempo } from '../components/servicio/LineaTiempo';
import { ChatDisputa } from '../components/servicio/ChatDisputa';
import { TelemetriaIA } from '../components/servicio/TelemetriaIA';
import { descargarHistorialChatTxt, descargarHistorialChatPdf } from '../utils/exportarChat';
import { Clock, Activity, MessageSquare, ChevronLeft, AlertTriangle, FileText, Download } from 'lucide-react';

export const ServicioDetallePage: FC = () => {
  const { id } = useParams<{ id: string }>();
  const [servicio, setServicio] = useState<ServicioDetalleAdmin | null>(null);
  const [trazabilidad, setTrazabilidad] = useState<TrazabilidadAdminRespuesta | null>(null);
  const [chat, setChat] = useState<HistorialChatAdminRespuesta | null>(null);
  const [telemetria, setTelemetria] = useState<TelemetriaServicioDto | null>(null);

  const [errorTrazabilidad, setErrorTrazabilidad] = useState<string | null>(null);
  const [errorTelemetria, setErrorTelemetria] = useState<string | null>(null);
  const [errorChat, setErrorChat] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'timeline' | 'telemetria' | 'chat'>('timeline');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;

    const cargarDetalle = async () => {
      setLoading(true);
      setError(null);
      setErrorTrazabilidad(null);
      setErrorTelemetria(null);
      setErrorChat(null);
      try {
        const [det, trazaResult, telResult, chResult] = await Promise.all([
          adminApi.getServicioDetalle(id),
          adminApi.getServicioTrazabilidad(id).then(
            (data) => ({ ok: true as const, data }),
            (err) => ({ ok: false as const, error: err?.message || 'Error al cargar trazabilidad' }),
          ),
          adminApi.getServicioTelemetria(id).then(
            (data) => ({ ok: true as const, data }),
            (err) => ({ ok: false as const, error: err?.message || 'Error al cargar telemetría' }),
          ),
          adminApi.getServicioChat(id).then(
            (data) => ({ ok: true as const, data }),
            (err) => ({ ok: false as const, error: err?.message || 'Error al cargar chat' }),
          ),
        ]);
        setServicio(det);

        if ('data' in trazaResult) setTrazabilidad(trazaResult.data);
        else setErrorTrazabilidad(trazaResult.error);

        if ('data' in telResult) setTelemetria(telResult.data);
        else setErrorTelemetria(telResult.error);

        if ('data' in chResult) setChat(chResult.data);
        else setErrorChat(chResult.error);
      } catch (err: any) {
        setError(err.message || 'Error al cargar detalles del servicio.');
      } finally {
        setLoading(false);
      }
    };

    cargarDetalle();
  }, [id]);

  const formatCOP = (val: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(val);

  const tieneMensajes = Boolean(chat?.mensajes && chat.mensajes.length > 0);

  const handleDescargarChatTxt = () => {
    if (!chat || !tieneMensajes) return;
    descargarHistorialChatTxt(chat, servicio);
  };

  const handleDescargarChatPdf = () => {
    if (!chat || !tieneMensajes) return;
    descargarHistorialChatPdf(chat, servicio);
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-sub)' }}>
        <p>Cargando información integral del servicio...</p>
      </div>
    );
  }

  if (error || !servicio) {
    return (
      <div className="card" style={{ padding: '32px', textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: '#f87171', marginBottom: '16px' }}>
          <AlertTriangle size={18} />
          <span>{error || 'Servicio no encontrado.'}</span>
        </div>
        <Link to="/servicios" className="btn btn-secondary">
          Volver a la Lista de Servicios
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Botón Volver y Encabezado */}
      <div style={{ marginBottom: '20px' }}>
        <Link to="/servicios" style={{ fontSize: '13px', color: 'var(--text-sub)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <ChevronLeft size={14} />
          <span>Volver a Servicios</span>
        </Link>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px' }}>
            <h2 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px' }}>
              Servicio {servicio.id.slice(0, 8)}...
            </h2>
            <EstadoBadge estado={servicio.estado} />
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)' }}>
            Creado el {new Date(servicio.creadoAt).toLocaleString()}
          </p>
        </div>

        <div style={{ textAlign: 'right' }}>
          <span style={{ fontSize: '12px', color: 'var(--text-sub)', display: 'block' }}>Monto Operativo (Tarifa)</span>
          <strong style={{ fontSize: '22px', color: '#34d399' }}>{formatCOP(servicio.precio)}</strong>
          {servicio.montoCobroDesplazamiento > 0 && (
            <span style={{ fontSize: '11px', color: 'var(--text-sub)', display: 'block' }}>
              Cobro desplazamiento: {formatCOP(servicio.montoCobroDesplazamiento)}
            </span>
          )}
        </div>
      </div>

      {/* Tarjeta de Resumen de Participantes */}
      <div className="card" style={{ marginBottom: '28px', padding: '20px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '18px', fontSize: '13px' }}>
          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '4px' }}>Cliente</span>
            <strong style={{ color: 'var(--text-main)' }}>{servicio.cliente?.nombre || 'No disponible'}</strong>
          </div>

          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '4px' }}>Conductor Asignado</span>
            <strong style={{ color: 'var(--text-main)' }}>{servicio.conductor?.nombre || 'Pendiente de asignación'}</strong>
          </div>

          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '4px' }}>Vehículo Registrado</span>
            <strong style={{ color: 'var(--text-main)' }}>
              {servicio.vehiculo ? `${servicio.vehiculo.placa} (${servicio.vehiculo.marca} ${servicio.vehiculo.linea})` : 'N/A'}
            </strong>
          </div>

          <div>
            <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '4px' }}>Lavadero Aliado</span>
            <strong style={{ color: 'var(--text-main)' }}>{servicio.lavadero?.nombre || 'Flujo express'}</strong>
          </div>
        </div>

        {servicio.direccion && (
          <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--border-color)', fontSize: '13px' }}>
            <span style={{ color: 'var(--text-sub)' }}>Dirección de recogida: </span>
            <span>{servicio.direccion}</span>
            {servicio.indicacionesAcceso && (
              <span style={{ color: 'var(--text-sub)', marginLeft: '12px' }}>
                (Indicaciones: {servicio.indicacionesAcceso})
              </span>
            )}
          </div>
        )}

        <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--border-color)', fontSize: '13px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
            <FileText size={16} style={{ color: servicio.notas ? '#8b5cf6' : 'var(--text-sub)', marginTop: '2px', flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <span style={{ color: 'var(--text-sub)', display: 'block', marginBottom: '4px', fontWeight: 600 }}>
                Notas o recomendaciones especiales del cliente:
              </span>
              {servicio.notas ? (
                <div style={{ margin: 0, color: 'var(--text-main)', whiteSpace: 'pre-wrap', lineHeight: 1.5, background: 'rgba(139, 92, 246, 0.08)', padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(139, 92, 246, 0.2)' }}>
                  {servicio.notas}
                </div>
              ) : (
                <span style={{ color: 'var(--text-sub)', fontStyle: 'italic' }}>
                  Sin instrucciones o recomendaciones especiales del cliente.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Navegación por Pestañas */}
      <div style={{ display: 'flex', gap: '10px', borderBottom: '1px solid var(--border-color)', marginBottom: '24px' }}>
        <button
          onClick={() => setActiveTab('timeline')}
          className={`btn ${activeTab === 'timeline' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ borderRadius: '10px 10px 0 0', borderBottom: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Clock size={15} />
          <span>Línea de Tiempo de Estados</span>
        </button>

        <button
          onClick={() => setActiveTab('telemetria')}
          className={`btn ${activeTab === 'telemetria' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ borderRadius: '10px 10px 0 0', borderBottom: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Activity size={15} />
          <span>Telemetría de IA & Daños</span>
        </button>

        <button
          onClick={() => setActiveTab('chat')}
          className={`btn ${activeTab === 'chat' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ borderRadius: '10px 10px 0 0', borderBottom: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <MessageSquare size={15} />
          <span>Historial de Mensajes</span>
        </button>
      </div>

      {/* Contenido de la Pestaña Activa */}
      <div className="card">
        {activeTab === 'timeline' && (
          <div>
            <h3 className="card-title">Secuencia de Transiciones del Servicio</h3>
            {errorTrazabilidad ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#f87171', padding: '12px 0' }}>
                <AlertTriangle size={16} />
                <span>{errorTrazabilidad}</span>
              </div>
            ) : trazabilidad ? (
              <LineaTiempo trazabilidad={trazabilidad} />
            ) : (
              <p style={{ color: 'var(--text-sub)', fontSize: '13px' }}>
                No se encontró registro de trazabilidad para este servicio.
              </p>
            )}
          </div>
        )}

        {activeTab === 'telemetria' && (
          <div>
            {errorTelemetria ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#f87171', padding: '12px 0' }}>
                <AlertTriangle size={16} />
                <span>{errorTelemetria}</span>
              </div>
            ) : telemetria ? (
              <TelemetriaIA telemetria={telemetria} />
            ) : (
              <p style={{ color: 'var(--text-sub)', fontSize: '13px' }}>
                No se registraron reportes de inspección de IA para este servicio.
              </p>
            )}
          </div>
        )}

        {activeTab === 'chat' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <h3 className="card-title" style={{ margin: 0 }}>
                Auditoría del Chat Cliente - Conductor
              </h3>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleDescargarChatTxt}
                  disabled={!tieneMensajes}
                  className="btn btn-secondary"
                  title={
                    !tieneMensajes
                      ? 'No hay mensajes en este servicio para exportar'
                      : 'Descargar historial de conversación en archivo de texto (.txt)'
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    opacity: tieneMensajes ? 1 : 0.6,
                    cursor: tieneMensajes ? 'pointer' : 'not-allowed',
                  }}
                >
                  <FileText size={15} />
                  <span>Descargar Chat</span>
                  {!tieneMensajes && (
                    <span
                      style={{
                        fontSize: '11px',
                        background: 'rgba(239, 68, 68, 0.15)',
                        color: '#ef4444',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontWeight: 600,
                      }}
                    >
                      Sin mensajes
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDescargarChatPdf}
                  disabled={!tieneMensajes}
                  className="btn btn-secondary"
                  title={
                    !tieneMensajes
                      ? 'No hay mensajes en este servicio para exportar'
                      : 'Exportar historial de conversación en PDF (.pdf)'
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    opacity: tieneMensajes ? 1 : 0.6,
                    cursor: tieneMensajes ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Download size={15} />
                  <span>Exportar a PDF</span>
                </button>
              </div>
            </div>

            {errorChat ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#f87171', padding: '12px 0' }}>
                <AlertTriangle size={16} />
                <span>{errorChat}</span>
              </div>
            ) : chat ? (
              <ChatDisputa chat={chat} />
            ) : (
              <p style={{ color: 'var(--text-sub)', fontSize: '13px' }}>
                No se encontraron registros de chat para este servicio.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
