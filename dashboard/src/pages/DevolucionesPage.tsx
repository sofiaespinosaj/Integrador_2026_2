import { useState, useEffect, useMemo, type FC } from 'react';
import { Link } from 'react-router-dom';
import {
  RotateCcw,
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Check,
  Search,
  ExternalLink,
  DollarSign,
  Building2,
  FileText,
  User,
  XCircle,
} from 'lucide-react';
import { adminApi } from '../api/admin.api';
import type { DevolucionAdminDto, EstadoDevolucion } from '../api/tipos';

export const DevolucionesPage: FC = () => {
  const [devoluciones, setDevoluciones] = useState<DevolucionAdminDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filtroEstado, setFiltroEstado] = useState<EstadoDevolucion | 'todos'>('todos');
  const [busqueda, setBusqueda] = useState<string>('');
  const [copiadoCampo, setCopiadoCampo] = useState<string | null>(null);

  // Modales de acción administrativa
  const [modalReembolso, setModalReembolso] = useState<DevolucionAdminDto | null>(null);
  const [referencia, setReferencia] = useState('');
  const [comprobanteUrl, setComprobanteUrl] = useState('');
  const [procesandoReembolso, setProcesandoReembolso] = useState(false);
  const [errorModalReembolso, setErrorModalReembolso] = useState<string | null>(null);

  const [modalRechazo, setModalRechazo] = useState<DevolucionAdminDto | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [procesandoRechazo, setProcesandoRechazo] = useState(false);
  const [errorModalRechazo, setErrorModalRechazo] = useState<string | null>(null);

  const cargarDevoluciones = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getDevoluciones();
      setDevoluciones(data ?? []);
    } catch (err: any) {
      setError(err?.message || 'Error al cargar las solicitudes de devolución.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;
    adminApi
      .getDevoluciones()
      .then((data) => {
        if (!ignore) {
          setDevoluciones(data ?? []);
          setLoading(false);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err?.message || 'Error al cargar las solicitudes de devolución.');
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, []);

  const copiarTexto = async (clave: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoCampo(clave);
      setTimeout(() => setCopiadoCampo(null), 2000);
    } catch {
      // Fallback
    }
  };

  // KPIs globales: calculados SIEMPRE sobre todas las devoluciones sin importar la pestaña activa
  const kpis = useMemo(() => {
    let pendientes = 0;
    let enProceso = 0;
    let reembolsados = 0;
    let rechazados = 0;
    let totalMontoReembolsado = 0;

    for (const d of devoluciones) {
      if (d.estado === 'pendiente') pendientes++;
      else if (d.estado === 'en_proceso') enProceso++;
      else if (d.estado === 'reembolsado') {
        reembolsados++;
        totalMontoReembolsado += Number(d.montoADevolver || 0);
      } else if (d.estado === 'rechazado') rechazados++;
    }

    return { pendientes, enProceso, reembolsados, rechazados, totalMontoReembolsado };
  }, [devoluciones]);

  // Lista visible filtrada por la pestaña activa y el término de búsqueda
  const devolucionesFiltradas = useMemo(() => {
    return devoluciones.filter((d) => {
      if (filtroEstado !== 'todos' && d.estado !== filtroEstado) return false;
      if (busqueda.trim()) {
        const term = busqueda.trim().toLowerCase();
        const coincideRadicado = d.radicado?.toLowerCase().includes(term);
        const coincideTitular = d.titularNombre?.toLowerCase().includes(term);
        const coincideDoc = d.numeroDocumento?.toLowerCase().includes(term);
        return Boolean(coincideRadicado || coincideTitular || coincideDoc);
      }
      return true;
    });
  }, [devoluciones, filtroEstado, busqueda]);

  const confirmarReembolso = async () => {
    if (!modalReembolso) return;
    if (!referencia.trim()) {
      setErrorModalReembolso('Debes ingresar el número de referencia o comprobante bancario.');
      return;
    }

    setProcesandoReembolso(true);
    setErrorModalReembolso(null);
    try {
      await adminApi.gestionarDevolucion(modalReembolso.id, {
        estado: 'reembolsado',
        referenciaTransferencia: referencia.trim(),
        comprobanteUrl: comprobanteUrl.trim() || undefined,
      });
      setModalReembolso(null);
      setReferencia('');
      setComprobanteUrl('');
      await cargarDevoluciones();
    } catch (err: any) {
      setErrorModalReembolso(err?.message || 'No se pudo registrar el reembolso.');
    } finally {
      setProcesandoReembolso(false);
    }
  };

  const confirmarRechazo = async () => {
    if (!modalRechazo) return;
    if (!motivoRechazo.trim()) {
      setErrorModalRechazo('Debes especificar el motivo del rechazo.');
      return;
    }

    setProcesandoRechazo(true);
    setErrorModalRechazo(null);
    try {
      await adminApi.gestionarDevolucion(modalRechazo.id, {
        estado: 'rechazado',
        motivoRechazo: motivoRechazo.trim(),
      });
      setModalRechazo(null);
      setMotivoRechazo('');
      await cargarDevoluciones();
    } catch (err: any) {
      setErrorModalRechazo(err?.message || 'No se pudo rechazar la solicitud.');
    } finally {
      setProcesandoRechazo(false);
    }
  };

  const marcarEnProceso = async (id: string) => {
    try {
      await adminApi.gestionarDevolucion(id, { estado: 'en_proceso' });
      await cargarDevoluciones();
    } catch (err: any) {
      alert(err?.message || 'Error al actualizar el estado a En Proceso');
    }
  };

  const getBadgeEstado = (estado: EstadoDevolucion) => {
    switch (estado) {
      case 'reembolsado':
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'var(--success-bg)', color: 'var(--success-text)', border: '1px solid var(--success-border)', padding: '4px 10px', borderRadius: '14px', fontSize: '12px', fontWeight: 600 }}>
            <CheckCircle2 size={14} /> Reembolsado
          </span>
        );
      case 'en_proceso':
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#E3F2FD', color: '#1565C0', border: '1px solid #90CAF9', padding: '4px 10px', borderRadius: '14px', fontSize: '12px', fontWeight: 600 }}>
            <Clock size={14} /> En Transferencia
          </span>
        );
      case 'rechazado':
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#FFEBEE', color: '#C62828', border: '1px solid #FFCDD2', padding: '4px 10px', borderRadius: '14px', fontSize: '12px', fontWeight: 600 }}>
            <XCircle size={14} /> Rechazado
          </span>
        );
      case 'pendiente':
      default:
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'var(--warning-bg)', color: 'var(--warning-text)', border: '1px solid var(--warning-border)', padding: '4px 10px', borderRadius: '14px', fontSize: '12px', fontWeight: 600 }}>
            <AlertCircle size={14} /> Pendiente por dispersar
          </span>
        );
    }
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', paddingBottom: '60px' }}>
      {/* Encabezado */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--primary-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}>
            <RotateCcw size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px', color: 'var(--text-main)', margin: 0 }}>
              Gestión de Devoluciones & Reembolsos
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Supervisión de solicitudes por cancelación y dispersión manual a cuentas bancarias de clientes (HU42/HU41)
            </p>
          </div>
        </div>
      </div>

      {/* Tarjetas KPI */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '24px' }}>
        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: 'var(--warning-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--warning-text)' }}>
            <Clock size={22} />
          </div>
          <div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Pendientes</span>
            <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '2px 0 0', color: 'var(--text-main)' }}>{kpis.pendientes}</h3>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: '#E3F2FD', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1565C0' }}>
            <Building2 size={22} />
          </div>
          <div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>En Proceso</span>
            <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '2px 0 0', color: 'var(--text-main)' }}>{kpis.enProceso}</h3>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: 'var(--success-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--success)' }}>
            <DollarSign size={22} />
          </div>
          <div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Total Reembolsado</span>
            <h3 style={{ fontSize: '20px', fontWeight: 800, margin: '2px 0 0', color: 'var(--success)' }}>
              ${kpis.totalMontoReembolsado.toLocaleString('es-CO')}
            </h3>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: '#FFEBEE', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#C62828' }}>
            <XCircle size={22} />
          </div>
          <div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Rechazadas</span>
            <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '2px 0 0', color: 'var(--text-main)' }}>{kpis.rechazados}</h3>
          </div>
        </div>
      </div>

      {/* Filtros y Buscador */}
      <div className="card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
          {/* Tabs de estado */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {(['todos', 'pendiente', 'en_proceso', 'reembolsado', 'rechazado'] as const).map((est) => (
              <button
                key={est}
                onClick={() => setFiltroEstado(est)}
                className="btn"
                style={{
                  fontSize: '13px',
                  padding: '6px 14px',
                  borderRadius: '20px',
                  fontWeight: filtroEstado === est ? 700 : 500,
                  backgroundColor: filtroEstado === est ? 'var(--primary)' : 'transparent',
                  color: filtroEstado === est ? '#FFFFFF' : 'var(--text-muted)',
                  border: filtroEstado === est ? 'none' : '1px solid var(--border-color)',
                }}
              >
                {est === 'todos' ? 'Todas' : est === 'pendiente' ? 'Pendientes' : est === 'en_proceso' ? 'En Proceso' : est === 'reembolsado' ? 'Reembolsadas' : 'Rechazadas'}
              </button>
            ))}
          </div>

          {/* Barra de búsqueda */}
          <div style={{ position: 'relative', width: '300px' }}>
            <Search size={16} color="var(--text-sub)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              className="input-field"
              placeholder="Buscar radicado, cliente, cédula..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              style={{ paddingLeft: '36px', fontSize: '13px', width: '100%' }}
            />
          </div>
        </div>
      </div>

      {/* Mensaje de error general */}
      {error && (
        <div style={{ padding: '14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#f87171', borderRadius: '12px', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Listado de Solicitudes de Devolución */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-sub)' }}>
          <div style={{ width: '32px', height: '32px', border: '3px solid var(--primary)', borderTopColor: 'transparent', borderRadius: '50%', margin: '0 auto 12px', animation: 'spin 1s linear infinite' }} />
          <p style={{ fontSize: '13px' }}>Cargando solicitudes de devolución...</p>
        </div>
      ) : devolucionesFiltradas.length === 0 ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <CheckCircle2 size={36} color="var(--success)" style={{ margin: '0 auto 12px' }} />
          <h4 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 4px', color: 'var(--text-main)' }}>No hay solicitudes bajo este filtro</h4>
          <p style={{ fontSize: '13px', margin: 0 }}>No hay solicitudes de reembolso en este estado o que coincidan con la búsqueda.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {devolucionesFiltradas.map((dev) => {
            const radicadoClave = `rad-${dev.id}`;
            const cuentaClave = `cta-${dev.id}`;
            const cedulaClave = `ced-${dev.id}`;

            return (
              <div
                key={dev.id}
                className="card"
                style={{
                  padding: '20px',
                  borderLeft: dev.estado === 'pendiente' ? '4px solid #F59E0B' : dev.estado === 'en_proceso' ? '4px solid #2563EB' : dev.estado === 'reembolsado' ? '4px solid #10B981' : '4px solid #EF4444',
                }}
              >
                {/* Cabecera de la ficha */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '14px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '16px', fontWeight: 800, color: 'var(--primary)', letterSpacing: '-0.3px' }}>
                      {dev.radicado}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void copiarTexto(radicadoClave, dev.radicado)}
                      style={{ fontSize: '11px', padding: '3px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', borderRadius: '6px' }}
                    >
                      {copiadoCampo === radicadoClave ? <Check size={12} color="var(--success)" /> : <Copy size={12} />}
                      <span>{copiadoCampo === radicadoClave ? 'Copiado' : 'Copiar radicado'}</span>
                    </button>
                    {getBadgeEstado(dev.estado)}
                  </div>

                  <div style={{ fontSize: '12px', color: 'var(--text-sub)' }}>
                    Radicada el {new Date(dev.createdAt).toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>

                {/* Contenido en dos columnas: Datos del Cliente/Cuenta vs Desglose y Liquidación */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', marginBottom: '16px' }}>
                  {/* Columna Izquierda: Información de Titular y Dispersión Bancaria */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ background: 'var(--bg-surface)', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--primary)', fontWeight: 700, fontSize: '13px', marginBottom: '8px' }}>
                        <User size={15} />
                        <span>Titular Oficial de la Cuenta</span>
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>
                        {dev.titularNombre}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', fontSize: '12px', color: 'var(--text-muted)' }}>
                        <span>Doc: <strong>{dev.tipoDocumento} {dev.numeroDocumento}</strong></span>
                        <button
                          type="button"
                          onClick={() => void copiarTexto(cedulaClave, dev.numeroDocumento)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: '11px' }}
                        >
                          {copiadoCampo === cedulaClave ? <Check size={11} color="var(--success)" /> : <Copy size={11} />}
                          <span>{copiadoCampo === cedulaClave ? 'Copiado' : 'Copiar doc'}</span>
                        </button>
                      </div>
                      {dev.correoNotificacion && (
                        <div style={{ fontSize: '12px', color: 'var(--text-sub)', marginTop: '2px' }}>
                          Email: {dev.correoNotificacion}
                        </div>
                      )}
                    </div>

                    {/* Ficha bancaria de dispersión */}
                    <div style={{ background: '#F8FAFC', padding: '14px', borderRadius: '10px', border: '1.5px dashed #CBD5E1' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#1E293B', fontWeight: 700, fontSize: '13px', marginBottom: '8px' }}>
                        <Building2 size={16} color="var(--primary)" />
                        <span>Datos de Dispersión Manual</span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '13px', marginBottom: '10px' }}>
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-sub)', display: 'block' }}>Entidad / Banco</span>
                          <strong style={{ color: 'var(--text-main)' }}>{dev.banco}</strong>
                        </div>
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-sub)', display: 'block' }}>Tipo de Cuenta</span>
                          <strong style={{ color: 'var(--text-main)' }}>{dev.tipoCuenta}</strong>
                        </div>
                      </div>

                      {/* NÚMERO DE CUENTA COMPLETO CON BOTÓN DE UN CLIC */}
                      <div style={{ background: '#FFFFFF', padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-sub)', display: 'block' }}>Número de Cuenta para Transferir</span>
                          <span style={{ fontFamily: 'monospace', fontSize: '15px', fontWeight: 800, color: 'var(--text-main)', letterSpacing: '0.5px' }}>
                            {dev.numeroCuenta || dev.numeroCuentaMascara}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void copiarTexto(cuentaClave, dev.numeroCuenta || dev.numeroCuentaMascara)}
                          style={{ fontSize: '12px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                          title="Copiar número de cuenta al portapapeles"
                        >
                          {copiadoCampo === cuentaClave ? <Check size={14} color="#FFFFFF" /> : <Copy size={14} />}
                          <span>{copiadoCampo === cuentaClave ? '¡Copiado!' : 'Copiar cuenta'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Columna Derecha: Desglose Económico y Estado de Liquidación */}
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div style={{ background: 'var(--bg-surface)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-main)', fontWeight: 700, fontSize: '13px', marginBottom: '10px' }}>
                        <FileText size={15} color="var(--primary)" />
                        <span>Liquidación Económica</span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                        <span style={{ color: 'var(--text-muted)' }}>Monto original abonado:</span>
                        <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>${dev.montoPagado.toLocaleString('es-CO')}</span>
                      </div>

                      {dev.esCancelacionTardia ? (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px', color: 'var(--danger)' }}>
                          <span>Penalización tardía ({dev.porcentajePenalizacion}%):</span>
                          <span style={{ fontWeight: 600 }}>−${dev.montoPenalizacion.toLocaleString('es-CO')}</span>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px', color: 'var(--success)' }}>
                          <span>Cancelación anticipada:</span>
                          <span style={{ fontWeight: 600 }}>100% Reembolso</span>
                        </div>
                      )}

                      <div style={{ borderTop: '1px solid var(--border-color)', marginTop: '8px', paddingTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-main)' }}>MONTO A TRANSFERIR:</span>
                        <span style={{ fontSize: '20px', fontWeight: 900, color: '#16a34a' }}>
                          ${dev.montoADevolver.toLocaleString('es-CO')} COP
                        </span>
                      </div>
                    </div>

                    {/* Motivo o Auditoría de Liquidación */}
                    <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      {dev.motivoCancelacion && (
                        <p style={{ margin: '0 0 6px' }}>
                          <strong>Motivo de cancelación:</strong> {dev.motivoCancelacion}
                        </p>
                      )}

                      {dev.estado === 'reembolsado' && (
                        <div style={{ background: 'var(--success-bg)', border: '1px solid var(--success-border)', borderRadius: '8px', padding: '10px', color: 'var(--success-text)' }}>
                          <p style={{ margin: 0, fontWeight: 700 }}>
                            Reembolso completado
                          </p>
                          <p style={{ margin: '2px 0 0' }}>
                            Comprobante / Ref: <strong>{dev.referenciaTransferencia || 'N/A'}</strong>
                          </p>
                          {dev.gestionadoAt && (
                            <p style={{ margin: '2px 0 0', fontSize: '11px', color: 'var(--text-sub)' }}>
                              Fecha: {new Date(dev.gestionadoAt).toLocaleString('es-CO')}
                            </p>
                          )}
                        </div>
                      )}

                      {dev.estado === 'rechazado' && (
                        <div style={{ background: '#FFEBEE', border: '1px solid #FFCDD2', borderRadius: '8px', padding: '10px', color: '#C62828' }}>
                          <p style={{ margin: 0, fontWeight: 700 }}>
                            Solicitud rechazada
                          </p>
                          <p style={{ margin: '2px 0 0' }}>
                            Motivo: <strong>{dev.motivoRechazo || 'No especificado'}</strong>
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Barra inferior de acciones del Administrador */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '12px', flexWrap: 'wrap', gap: '10px' }}>
                  <Link
                    to={`/servicios/${encodeURIComponent(dev.servicioId)}`}
                    className="btn btn-secondary"
                    style={{ fontSize: '12px', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <span>Ver Servicio Cancelado</span>
                    <ExternalLink size={13} />
                  </Link>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    {dev.estado === 'pendiente' && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void marcarEnProceso(dev.id)}
                        style={{ fontSize: '12px', padding: '6px 12px' }}
                      >
                        Pasar a "En Proceso"
                      </button>
                    )}

                    {(dev.estado === 'pendiente' || dev.estado === 'en_proceso') && (
                      <>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => {
                            setModalRechazo(dev);
                            setMotivoRechazo('');
                            setErrorModalRechazo(null);
                          }}
                          style={{ fontSize: '12px', padding: '6px 12px' }}
                        >
                          Rechazar
                        </button>

                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setModalReembolso(dev);
                            setReferencia('');
                            setComprobanteUrl('');
                            setErrorModalReembolso(null);
                          }}
                          style={{ fontSize: '12px', padding: '6px 14px', background: '#16a34a', borderColor: '#15803d' }}
                        >
                          Registrar Reembolso Realizado
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Registrar Reembolso Realizado */}
      {modalReembolso && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div className="card" style={{ maxWidth: '500px', width: '100%', padding: '24px', borderRadius: '14px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px', color: 'var(--text-main)' }}>
              Confirmar Reembolso Bancario
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Radicado: <strong>{modalReembolso.radicado}</strong> — Monto: <strong style={{ color: '#16a34a' }}>${modalReembolso.montoADevolver.toLocaleString('es-CO')} COP</strong>
            </p>

            {errorModalReembolso && (
              <div style={{ padding: '10px', background: '#FEE2E2', color: '#B91C1C', borderRadius: '8px', fontSize: '12px', marginBottom: '12px' }}>
                {errorModalReembolso}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: 'var(--text-main)' }}>
                  Número de Referencia o Comprobante Bancario *
                </label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Ej: TRANSF-892341, APROB-102934"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  style={{ width: '100%', fontSize: '13px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: 'var(--text-main)' }}>
                  URL del Comprobante (Opcional)
                </label>
                <input
                  type="url"
                  className="input-field"
                  placeholder="https://..."
                  value={comprobanteUrl}
                  onChange={(e) => setComprobanteUrl(e.target.value)}
                  style={{ width: '100%', fontSize: '13px' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={procesandoReembolso}
                onClick={() => setModalReembolso(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={procesandoReembolso}
                onClick={() => void confirmarReembolso()}
                style={{ background: '#16a34a', borderColor: '#15803d' }}
              >
                {procesandoReembolso ? 'Registrando...' : 'Confirmar Reembolso'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Rechazar Devolución */}
      {modalRechazo && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div className="card" style={{ maxWidth: '500px', width: '100%', padding: '24px', borderRadius: '14px', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px', color: 'var(--danger)' }}>
              Rechazar Solicitud de Devolución
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Radicado: <strong>{modalRechazo.radicado}</strong> a nombre de <strong>{modalRechazo.titularNombre}</strong>
            </p>

            {errorModalRechazo && (
              <div style={{ padding: '10px', background: '#FEE2E2', color: '#B91C1C', borderRadius: '8px', fontSize: '12px', marginBottom: '12px' }}>
                {errorModalRechazo}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: 'var(--text-main)' }}>
                Motivo del Rechazo *
              </label>
              <textarea
                className="input-field"
                rows={4}
                placeholder="Indica el motivo por el cual se rechaza la solicitud..."
                value={motivoRechazo}
                onChange={(e) => setMotivoRechazo(e.target.value)}
                style={{ width: '100%', fontSize: '13px', resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={procesandoRechazo}
                onClick={() => setModalRechazo(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={procesandoRechazo}
                onClick={() => void confirmarRechazo()}
              >
                {procesandoRechazo ? 'Rechazando...' : 'Confirmar Rechazo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

