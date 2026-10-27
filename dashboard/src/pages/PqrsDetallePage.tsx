import { useState, useEffect, type FC } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { adminApi } from '../api/admin.api';
import type { EstadoPqrs, PqrsDetalleAdmin } from '../api/tipos';
import { PqrsEstadoBadge, PqrsTipoBadge } from '../components/ui/Badge';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  Save,
  Send,
  User,
  Car,
} from 'lucide-react';

export const PqrsDetallePage: FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [pqrs, setPqrs] = useState<PqrsDetalleAdmin | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Formulario de gestión
  const [nuevoEstado, setNuevoEstado] = useState<EstadoPqrs>('abierto');
  const [respuestaAdmin, setRespuestaAdmin] = useState<string>('');
  const [guardando, setGuardando] = useState<boolean>(false);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    adminApi
      .getPqrsDetalle(id)
      .then((data) => {
        setPqrs(data);
        setNuevoEstado(data.estado);
        setRespuestaAdmin(data.respuesta_admin || '');
        setLoading(false);
      })
      .catch((err: any) => {
        setError(err?.message || 'Error al cargar los detalles de la PQRS.');
        setLoading(false);
      });
  }, [id]);

  const handleGuardarCambios = async (cambiarEstado: boolean) => {
    if (!id || guardando) return;
    try {
      setGuardando(true);
      setMensajeExito(null);
      setErrorAccion(null);

      const payload: { estado?: EstadoPqrs; respuesta_admin?: string } = {};

      if (cambiarEstado) {
        payload.estado = nuevoEstado;
      }
      if (respuestaAdmin.trim()) {
        payload.respuesta_admin = respuestaAdmin.trim();
        // Si responde y estaba abierta, pasar automáticamente a resuelto si el admin no eligió otro
        if (nuevoEstado === 'abierto') {
          payload.estado = 'resuelto';
          setNuevoEstado('resuelto');
        }
      }

      const actualizada = await adminApi.actualizarPqrs(id, payload);
      setPqrs((prev) =>
        prev
          ? {
              ...prev,
              ...actualizada,
              usuario: actualizada.usuario ?? prev.usuario,
              servicio: actualizada.servicio ?? prev.servicio,
            }
          : actualizada,
      );
      setNuevoEstado(actualizada.estado);
      setMensajeExito('Cambios guardados exitosamente.');
      setTimeout(() => setMensajeExito(null), 4000);
    } catch (e: any) {
      setErrorAccion(e?.message || 'Error al guardar los cambios.');
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--text-sub)' }}>
        <p>Cargando información del radicado...</p>
      </div>
    );
  }

  if (error || !pqrs) {
    return (
      <div className="card" style={{ padding: '32px', textAlign: 'center', color: 'var(--danger)' }}>
        <AlertTriangle size={36} style={{ margin: '0 auto 10px' }} />
        <p style={{ fontWeight: 700, fontSize: '16px' }}>{error || 'PQRS no encontrada'}</p>
        <button className="btn btn-secondary" style={{ marginTop: '16px' }} onClick={() => navigate('/pqrs')}>
          Volver a la bandeja
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Botón Volver y Encabezado */}
      <div style={{ marginBottom: '20px' }}>
        <Link
          to="/pqrs"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            color: 'var(--text-sub)',
            textDecoration: 'none',
            fontSize: '13px',
            fontWeight: 600,
            marginBottom: '12px',
          }}
        >
          <ArrowLeft size={16} /> Volver a la bandeja de PQRS
        </Link>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2 style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.5px' }}>
                Radicado #{pqrs.radicado}
              </h2>
              <PqrsTipoBadge tipo={pqrs.tipo} />
              <PqrsEstadoBadge estado={pqrs.estado} />
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '4px' }}>
              Radicada el {new Date(pqrs.created_at).toLocaleString('es-CO')} • Última actualización:{' '}
              {new Date(pqrs.updated_at).toLocaleString('es-CO')}
            </p>
          </div>
        </div>
      </div>

      {errorAccion && (
        <div
          style={{
            backgroundColor: '#fef2f2',
            color: '#dc2626',
            border: '1px solid #fecaca',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: 600,
          }}
        >
          <AlertTriangle size={18} /> {errorAccion}
        </div>
      )}

      {mensajeExito && (
        <div
          style={{
            backgroundColor: '#dcfce7',
            color: '#15803d',
            border: '1px solid #86efac',
            padding: '12px 16px',
            borderRadius: '10px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={18} /> {mensajeExito}
        </div>
      )}

      {/* Grid Principal */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '20px', alignItems: 'start' }}>
        {/* Columna Izquierda: Detalles del requerimiento y Respuesta */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Card Requerimiento */}
          <div className="card" style={{ padding: '24px' }}>
            <h3 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
              Asunto de la Solicitud
            </h3>
            <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-main)', marginBottom: '16px' }}>
              {pqrs.asunto}
            </div>

            <h3 style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
              Descripción / Hechos
            </h3>
            <div
              style={{
                fontSize: '14px',
                lineHeight: 1.6,
                color: 'var(--text-main)',
                backgroundColor: 'var(--bg-main)',
                padding: '16px',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                whiteSpace: 'pre-wrap',
              }}
            >
              {pqrs.descripcion}
            </div>
          </div>

          {/* Card Respuesta Oficial del Administrador */}
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
              <MessageSquare size={20} color="var(--primary)" />
              <h3 style={{ fontSize: '16px', fontWeight: 800 }}>Respuesta Oficial del Administrador</h3>
            </div>

            <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginBottom: '12px' }}>
              Esta respuesta será visible inmediatamente para el usuario solicitante en su aplicación móvil.
            </p>

            <textarea
              className="input-field"
              style={{
                width: '100%',
                minHeight: '160px',
                padding: '12px',
                fontSize: '14px',
                lineHeight: 1.5,
                marginBottom: '14px',
              }}
              placeholder="Redacta la respuesta formal a esta solicitud..."
              value={respuestaAdmin}
              onChange={(e) => setRespuestaAdmin(e.target.value)}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                className="btn btn-primary"
                disabled={guardando || !respuestaAdmin.trim()}
                onClick={() => handleGuardarCambios(false)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
              >
                <Send size={15} /> {guardando ? 'Guardando...' : 'Enviar Respuesta Oficial'}
              </button>
            </div>
          </div>
        </div>

        {/* Columna Derecha: Estado, Solicitante y Servicio Vinculado */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Card Cambio de Estado */}
          <div className="card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <Clock size={18} color="var(--primary)" />
              <h3 style={{ fontSize: '15px', fontWeight: 800 }}>Estado del Radicado</h3>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                Actualizar Estado:
              </label>
              <select
                className="input-field"
                style={{ width: '100%' }}
                value={nuevoEstado}
                onChange={(e) => setNuevoEstado(e.target.value as EstadoPqrs)}
              >
                <option value="abierto">Radicada (Abierta)</option>
                <option value="en_proceso">En gestión</option>
                <option value="resuelto">Respondida</option>
                <option value="cerrado">Cerrada</option>
              </select>
            </div>

            <button
              className="btn btn-secondary"
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              disabled={guardando || nuevoEstado === pqrs.estado}
              onClick={() => handleGuardarCambios(true)}
            >
              <Save size={14} /> Guardar Estado
            </button>
          </div>

          {/* Card Solicitante */}
          <div className="card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
              <User size={18} color="var(--primary)" />
              <h3 style={{ fontSize: '15px', fontWeight: 800 }}>Datos del Solicitante</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
              <div>
                <span style={{ color: 'var(--text-sub)', fontSize: '11px', display: 'block' }}>Nombre</span>
                <span style={{ fontWeight: 700 }}>
                  {pqrs.usuario?.nombre ? `${pqrs.usuario.nombre} ${pqrs.usuario.apellido || ''}`.trim() : 'Usuario sin perfil'}
                </span>
              </div>

              <div>
                <span style={{ color: 'var(--text-sub)', fontSize: '11px', display: 'block' }}>Correo</span>
                <span style={{ fontWeight: 600 }}>{pqrs.usuario?.email || 'No registrado'}</span>
              </div>

              <div>
                <span style={{ color: 'var(--text-sub)', fontSize: '11px', display: 'block' }}>Teléfono</span>
                <span style={{ fontWeight: 600 }}>{pqrs.usuario?.telefono || 'No registrado'}</span>
              </div>

              <div>
                <span style={{ color: 'var(--text-sub)', fontSize: '11px', display: 'block' }}>Rol en plataforma</span>
                <span style={{ textTransform: 'capitalize', fontWeight: 600, color: 'var(--primary)' }}>
                  {pqrs.usuario?.rol || 'Cliente'}
                </span>
              </div>
            </div>
          </div>

          {/* Card Servicio Vinculado */}
          <div className="card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <Car size={18} color="var(--primary)" />
              <h3 style={{ fontSize: '15px', fontWeight: 800 }}>Servicio Vinculado</h3>
            </div>

            {pqrs.servicio_id ? (
              <div>
                <p style={{ fontSize: '12px', color: 'var(--text-sub)', marginBottom: '8px' }}>
                  El usuario asoció este servicio a su reclamo para contextualizar los hechos.
                </p>

                <div
                  style={{
                    backgroundColor: 'var(--bg-main)',
                    borderRadius: '8px',
                    padding: '12px',
                    border: '1px solid var(--border)',
                    fontSize: '12px',
                    marginBottom: '14px',
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
                    Servicio ID: {pqrs.servicio_id.slice(0, 8)}...
                  </div>
                  {pqrs.servicio?.estado && (
                    <div style={{ color: 'var(--text-sub)' }}>
                      Estado: <strong style={{ textTransform: 'capitalize' }}>{pqrs.servicio.estado}</strong>
                    </div>
                  )}
                  {pqrs.servicio?.created_at && (
                    <div style={{ color: 'var(--text-sub)' }}>
                      Fecha: {new Date(pqrs.servicio.created_at).toLocaleDateString()}
                    </div>
                  )}
                </div>

                <Link
                  to={`/servicios/${pqrs.servicio_id}`}
                  className="btn btn-secondary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    width: '100%',
                    textDecoration: 'none',
                    fontWeight: 700,
                  }}
                >
                  Ver Servicio Completo (HU26) <ExternalLink size={14} />
                </Link>
              </div>
            ) : (
              <p style={{ fontSize: '13px', color: 'var(--text-sub)' }}>
                Esta solicitud es de carácter general y no fue asociada a ningún servicio específico.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
