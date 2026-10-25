import { useState, useEffect, type FC, type FormEvent } from 'react';
import { adminApi } from '../api/admin.api';
import type {
  LavaderoListado,
  TipoLavadoAdmin,
  CrearLavaderoAdminInput,
  ActualizarLavaderoAdminInput,
} from '../api/tipos';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  Sparkles,
  Trash2,
  X,
  Store,
  Layers,
} from 'lucide-react';

export const LavaderosPage: FC = () => {
  const [lavaderos, setLavaderos] = useState<LavaderoListado[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  // Modal Crear Lavadero
  const [modalCrearAbierto, setModalCrearAbierto] = useState<boolean>(false);
  const [creando, setCreando] = useState<boolean>(false);
  const [formCrear, setFormCrear] = useState<CrearLavaderoAdminInput>({
    nombre: '',
    nit: '',
    telefono: '',
    horarios: 'Lunes a Sábado: 07:30 - 18:30',
    direccion: '',
    latitud: 5.0689,
    longitud: -75.5173,
    estado: 'activo',
    visibleEnCatalogo: true,
  });

  // Modal Editar Lavadero
  const [modalEditarAbierto, setModalEditarAbierto] = useState<boolean>(false);
  const [lavaderoAEditar, setLavaderoAEditar] = useState<LavaderoListado | null>(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState<boolean>(false);
  const [formEditar, setFormEditar] = useState<ActualizarLavaderoAdminInput>({});

  // Modal Catálogo de Tipos de Lavado
  const [modalCatalogoAbierto, setModalCatalogoAbierto] = useState<boolean>(false);
  const [lavaderoCatalogo, setLavaderoCatalogo] = useState<LavaderoListado | null>(null);
  const [tiposLavado, setTiposLavado] = useState<TipoLavadoAdmin[]>([]);
  const [cargandoTipos, setCargandoTipos] = useState<boolean>(false);
  const [errorCatalogo, setErrorCatalogo] = useState<string | null>(null);

  // Formulario dentro del modal catálogo (Crear / Editar Paquete)
  const [tipoAEditar, setTipoAEditar] = useState<TipoLavadoAdmin | null>(null);
  const [mostrarFormTipo, setMostrarFormTipo] = useState<boolean>(false);
  const [guardandoTipo, setGuardandoTipo] = useState<boolean>(false);
  const [eliminandoTipoId, setEliminandoTipoId] = useState<string | null>(null);
  const [formTipo, setFormTipo] = useState({
    nombre: '',
    descripcion: '',
    precioBase: 35000,
    duracionMinutos: 45,
    activo: true,
  });

  const cargarLavaderos = () => {
    setLoading(true);
    adminApi
      .getLavaderos(page, 15)
      .then((res) => {
        setLavaderos(res.items);
        setTotal(res.total);
        setLoading(false);
        setError(null);
      })
      .catch((err: any) => {
        setError(err.message || 'Error al cargar lavaderos.');
        setLoading(false);
      });
  };

  useEffect(() => {
    cargarLavaderos();
  }, [page]);

  // Manejador Crear Lavadero
  const handleCrearLavadero = async (e: FormEvent) => {
    e.preventDefault();
    if (!formCrear.nombre.trim()) {
      setError('El nombre del establecimiento es obligatorio.');
      return;
    }
    setCreando(true);
    setError(null);
    try {
      await adminApi.crearLavadero({
        ...formCrear,
        nombre: formCrear.nombre.trim(),
        nit: formCrear.nit?.trim() || undefined,
        telefono: formCrear.telefono?.trim() || undefined,
        horarios: formCrear.horarios?.trim() || undefined,
        direccion: formCrear.direccion?.trim() || undefined,
      });
      setModalCrearAbierto(false);
      setMensajeExito('Lavadero institucional creado exitosamente con usuario_id = NULL.');
      setTimeout(() => setMensajeExito(null), 4000);
      cargarLavaderos();
      setFormCrear({
        nombre: '',
        nit: '',
        telefono: '',
        horarios: 'Lunes a Sábado: 07:30 - 18:30',
        direccion: '',
        latitud: 5.0689,
        longitud: -75.5173,
        estado: 'activo',
        visibleEnCatalogo: true,
      });
    } catch (err: any) {
      setError(err.message || 'Error al crear el lavadero.');
    } finally {
      setCreando(false);
    }
  };

  // Abrir Modal Edición
  const abrirEditarLavadero = (l: LavaderoListado) => {
    setLavaderoAEditar(l);
    setFormEditar({
      nombre: l.nombre,
      nit: l.nit || '',
      telefono: l.telefono || '',
      horarios: l.horarios || '',
      direccion: l.direccion || '',
      latitud: l.latitud ?? 5.0689,
      longitud: l.longitud ?? -75.5173,
      estado: (l.estado as any) || 'activo',
      visibleEnCatalogo: l.visibleEnCatalogo ?? true,
    });
    setModalEditarAbierto(true);
  };

  // Guardar Edición Lavadero
  const handleGuardarEdicion = async (e: FormEvent) => {
    e.preventDefault();
    if (!lavaderoAEditar) return;
    setGuardandoEdicion(true);
    setError(null);
    try {
      const actualizado = await adminApi.actualizarLavadero(lavaderoAEditar.id, formEditar);
      setLavaderos((prev) => prev.map((item) => (item.id === actualizado.id ? actualizado : item)));
      setModalEditarAbierto(false);
      setMensajeExito(`Lavadero «${actualizado.nombre}» actualizado correctamente.`);
      setTimeout(() => setMensajeExito(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Error al actualizar el lavadero.');
    } finally {
      setGuardandoEdicion(false);
    }
  };

  // Abrir Modal de Catálogo
  const abrirCatalogoLavadero = async (l: LavaderoListado) => {
    setLavaderoCatalogo(l);
    setModalCatalogoAbierto(true);
    setCargandoTipos(true);
    setErrorCatalogo(null);
    setMostrarFormTipo(false);
    setTipoAEditar(null);
    try {
      const data = await adminApi.getTiposLavado(l.id);
      setTiposLavado(data);
    } catch (err: any) {
      setErrorCatalogo(err.message || 'Error al cargar catálogo de servicios.');
    } finally {
      setCargandoTipos(false);
    }
  };

  // Iniciar creación de nuevo paquete
  const iniciarNuevoTipo = () => {
    setTipoAEditar(null);
    setFormTipo({
      nombre: '',
      descripcion: '',
      precioBase: 35000,
      duracionMinutos: 45,
      activo: true,
    });
    setMostrarFormTipo(true);
  };

  // Iniciar edición de paquete existente
  const iniciarEditarTipo = (t: TipoLavadoAdmin) => {
    setTipoAEditar(t);
    setFormTipo({
      nombre: t.nombre,
      descripcion: t.descripcion,
      precioBase: t.precioBase,
      duracionMinutos: t.duracionMinutos,
      activo: t.activo,
    });
    setMostrarFormTipo(true);
  };

  // Guardar paquete (Crear o Actualizar)
  const handleGuardarTipo = async (e: FormEvent) => {
    e.preventDefault();
    if (!lavaderoCatalogo) return;
    if (!formTipo.nombre.trim()) {
      setErrorCatalogo('El nombre del paquete es obligatorio.');
      return;
    }
    setGuardandoTipo(true);
    setErrorCatalogo(null);
    try {
      if (tipoAEditar) {
        const actualizado = await adminApi.actualizarTipoLavado(
          lavaderoCatalogo.id,
          tipoAEditar.id,
          {
            nombre: formTipo.nombre.trim(),
            descripcion: formTipo.descripcion.trim(),
            precioBase: Number(formTipo.precioBase),
            duracionMinutos: Number(formTipo.duracionMinutos),
            activo: formTipo.activo,
          },
        );
        setTiposLavado((prev) => prev.map((t) => (t.id === actualizado.id ? actualizado : t)));
      } else {
        const creado = await adminApi.crearTipoLavado(lavaderoCatalogo.id, {
          nombre: formTipo.nombre.trim(),
          descripcion: formTipo.descripcion.trim(),
          precioBase: Number(formTipo.precioBase),
          duracionMinutos: Number(formTipo.duracionMinutos),
          activo: formTipo.activo,
        });
        setTiposLavado((prev) => [...prev, creado]);
      }
      setMostrarFormTipo(false);
      setTipoAEditar(null);
    } catch (err: any) {
      setErrorCatalogo(err.message || 'Error al guardar el tipo de lavado.');
    } finally {
      setGuardandoTipo(false);
    }
  };

  // Eliminar paquete
  const handleEliminarTipo = async (tipoId: string) => {
    if (!lavaderoCatalogo) return;
    if (!confirm('¿Estás seguro de que deseas eliminar este tipo de lavado?')) return;
    setEliminandoTipoId(tipoId);
    setErrorCatalogo(null);
    try {
      await adminApi.eliminarTipoLavado(lavaderoCatalogo.id, tipoId);
      setTiposLavado((prev) => prev.filter((t) => t.id !== tipoId));
    } catch (err: any) {
      setErrorCatalogo(err.message || 'Error al eliminar el paquete.');
    } finally {
      setEliminandoTipoId(null);
    }
  };

  return (
    <div>
      {/* Header con título y botón de acción */}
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
            Lavaderos Aliados e Institucionales
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px' }}>
            Control administrativo y configuración operativa de establecimientos y catálogos
          </p>
        </div>

        <button
          onClick={() => setModalCrearAbierto(true)}
          className="btn btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} />
          <span>Nuevo Lavadero</span>
        </button>
      </div>

      {error && (
        <div
          style={{
            padding: '14px',
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#f87171',
            borderRadius: '12px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {mensajeExito && (
        <div
          style={{
            padding: '14px',
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#34d399',
            borderRadius: '12px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <CheckCircle2 size={18} />
          <span>{mensajeExito}</span>
        </div>
      )}

      {/* Tabla de Lavaderos */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrapper" style={{ border: 'none', borderRadius: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Establecimiento</th>
                <th>Dirección</th>
                <th>Teléfono</th>
                <th>Horarios</th>
                <th>Estado</th>
                <th>Catálogo</th>
                <th>Tipo</th>
                <th style={{ textAlign: 'right' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    Cargando catálogo de lavaderos...
                  </td>
                </tr>
              ) : lavaderos.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)' }}>
                    No hay lavaderos registrados.
                  </td>
                </tr>
              ) : (
                lavaderos.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.nombre}</div>
                      {l.nit ? (
                        <div style={{ fontSize: '11px', color: 'var(--text-sub)' }}>NIT: {l.nit}</div>
                      ) : null}
                    </td>
                    <td>{l.direccion || 'N/A'}</td>
                    <td>{l.telefono || 'N/A'}</td>
                    <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{l.horarios || 'No definidos'}</td>
                    <td>
                      <span className={`badge ${l.estado === 'activo' ? 'badge-success' : 'badge-neutral'}`}>
                        {l.estado || 'activo'}
                      </span>
                    </td>
                    <td>
                      {l.visibleEnCatalogo ? (
                        <span className="badge badge-info">Visible</span>
                      ) : (
                        <span className="badge badge-neutral">Oculto</span>
                      )}
                    </td>
                    <td>
                      {l.usuarioId == null ? (
                        <span className="badge badge-warning" title="Lavadero creado por administrador sin credenciales">
                          Institucional
                        </span>
                      ) : (
                        <span className="badge badge-info" title="Encargado externo afiliado">
                          Aliado
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button
                          onClick={() => abrirCatalogoLavadero(l)}
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          title="Gestionar tipos de lavado de este establecimiento"
                        >
                          <Layers size={13} color="var(--primary)" />
                          <span>Catálogo</span>
                        </button>
                        <button
                          onClick={() => abrirEditarLavadero(l)}
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          title="Editar información del lavadero"
                        >
                          <Pencil size={13} />
                          <span>Editar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 20px',
            borderTop: '1px solid var(--border-color)',
            fontSize: '13px',
            color: 'var(--text-sub)',
          }}
        >
          <div>Total: {total} lavaderos</div>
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
              disabled={lavaderos.length < 15 || loading}
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>Siguiente</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* MODAL: Crear Nuevo Lavadero */}
      {modalCrearAbierto && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(13, 27, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: '560px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '28px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Store size={22} color="var(--primary)" />
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>Nuevo Lavadero Institucional</h3>
              </div>
              <button
                onClick={() => setModalCrearAbierto(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-sub)' }}
              >
                <X size={20} />
              </button>
            </div>

            <div
              style={{
                fontSize: '12px',
                color: 'var(--primary)',
                background: 'var(--primary-subtle)',
                padding: '10px 14px',
                borderRadius: '8px',
                marginBottom: '18px',
                lineHeight: 1.4,
              }}
            >
              <strong>Requerimiento MVP (HU24):</strong> Este lavadero se creará bajo control administrativo exclusivo con <code>usuario_id = NULL</code>.
            </div>

            <form onSubmit={handleCrearLavadero} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Nombre Comercial *
                </label>
                <input
                  type="text"
                  required
                  className="input-field"
                  placeholder="Ej.: LavaCarTi Express Centro"
                  value={formCrear.nombre}
                  onChange={(e) => setFormCrear({ ...formCrear, nombre: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    NIT / Identificación
                  </label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="900.123.456-1"
                    value={formCrear.nit || ''}
                    onChange={(e) => setFormCrear({ ...formCrear, nit: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Teléfono *
                  </label>
                  <input
                    type="text"
                    required
                    className="input-field"
                    placeholder="310 123 4567"
                    value={formCrear.telefono || ''}
                    onChange={(e) => setFormCrear({ ...formCrear, telefono: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Dirección Física *
                </label>
                <input
                  type="text"
                  required
                  className="input-field"
                  placeholder="Carrera 23 # 45-67, Manizales"
                  value={formCrear.direccion || ''}
                  onChange={(e) => setFormCrear({ ...formCrear, direccion: e.target.value })}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Horarios de Atención
                </label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Lunes a Sábado: 07:30 - 18:30"
                  value={formCrear.horarios || ''}
                  onChange={(e) => setFormCrear({ ...formCrear, horarios: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Latitud
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    className="input-field"
                    value={formCrear.latitud || 5.0689}
                    onChange={(e) => setFormCrear({ ...formCrear, latitud: parseFloat(e.target.value) })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Longitud
                  </label>
                  <input
                    type="number"
                    step="0.000001"
                    className="input-field"
                    value={formCrear.longitud || -75.5173}
                    onChange={(e) => setFormCrear({ ...formCrear, longitud: parseFloat(e.target.value) })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '20px', alignItems: 'center', marginTop: '6px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={formCrear.visibleEnCatalogo ?? true}
                    onChange={(e) => setFormCrear({ ...formCrear, visibleEnCatalogo: e.target.checked })}
                  />
                  <span>Visible en catálogo para clientes</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => setModalCrearAbierto(false)}
                  className="btn btn-secondary"
                  disabled={creando}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={creando}>
                  {creando ? 'Creando lavadero...' : 'Registrar Lavadero'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Editar Lavadero */}
      {modalEditarAbierto && lavaderoAEditar && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(13, 27, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: '560px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '28px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Pencil size={20} color="var(--primary)" />
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>Editar Establecimiento</h3>
              </div>
              <button
                onClick={() => setModalEditarAbierto(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-sub)' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleGuardarEdicion} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Nombre Comercial *
                </label>
                <input
                  type="text"
                  required
                  className="input-field"
                  value={formEditar.nombre || ''}
                  onChange={(e) => setFormEditar({ ...formEditar, nombre: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    NIT
                  </label>
                  <input
                    type="text"
                    className="input-field"
                    value={formEditar.nit || ''}
                    onChange={(e) => setFormEditar({ ...formEditar, nit: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Teléfono *
                  </label>
                  <input
                    type="text"
                    required
                    className="input-field"
                    value={formEditar.telefono || ''}
                    onChange={(e) => setFormEditar({ ...formEditar, telefono: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Dirección Física *
                </label>
                <input
                  type="text"
                  required
                  className="input-field"
                  value={formEditar.direccion || ''}
                  onChange={(e) => setFormEditar({ ...formEditar, direccion: e.target.value })}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Horarios de Atención
                </label>
                <input
                  type="text"
                  className="input-field"
                  value={formEditar.horarios || ''}
                  onChange={(e) => setFormEditar({ ...formEditar, horarios: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Estado Operativo
                  </label>
                  <select
                    className="input-field"
                    value={formEditar.estado || 'activo'}
                    onChange={(e) => setFormEditar({ ...formEditar, estado: e.target.value as any })}
                  >
                    <option value="activo">Activo</option>
                    <option value="inactivo">Inactivo</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', marginTop: '20px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={formEditar.visibleEnCatalogo ?? true}
                      onChange={(e) => setFormEditar({ ...formEditar, visibleEnCatalogo: e.target.checked })}
                    />
                    <span>Visible en catálogo</span>
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => setModalEditarAbierto(false)}
                  className="btn btn-secondary"
                  disabled={guardandoEdicion}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={guardandoEdicion}>
                  {guardandoEdicion ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Gestionar Catálogo de Servicios (tipos_lavado) */}
      {modalCatalogoAbierto && lavaderoCatalogo && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(13, 27, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            className="card"
            style={{
              maxWidth: '720px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '28px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={20} color="var(--primary)" />
                  <span>Catálogo de Servicios: {lavaderoCatalogo.nombre}</span>
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-sub)', marginTop: '2px' }}>
                  Configura los tipos de lavado vinculados a este establecimiento
                </p>
              </div>
              <button
                onClick={() => setModalCatalogoAbierto(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-sub)' }}
              >
                <X size={20} />
              </button>
            </div>

            {errorCatalogo && (
              <div
                style={{
                  padding: '12px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#f87171',
                  borderRadius: '10px',
                  marginBottom: '16px',
                  fontSize: '13px',
                }}
              >
                {errorCatalogo}
              </div>
            )}

            {!mostrarFormTipo && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
                <button
                  onClick={iniciarNuevoTipo}
                  className="btn btn-primary"
                  style={{ padding: '8px 14px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Plus size={15} />
                  <span>Añadir Paquete</span>
                </button>
              </div>
            )}

            {/* Formulario Inline de Creación / Edición de Tipo de Lavado */}
            {mostrarFormTipo && (
              <form
                onSubmit={handleGuardarTipo}
                style={{
                  background: 'var(--bg-surface)',
                  padding: '16px',
                  borderRadius: '12px',
                  border: '1.5px solid var(--border-color)',
                  marginBottom: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Sparkles size={16} color="var(--primary)" />
                  <span>{tipoAEditar ? 'Editar Paquete' : 'Nuevo Paquete de Lavado'}</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                      Nombre del Servicio *
                    </label>
                    <input
                      type="text"
                      required
                      className="input-field"
                      placeholder="Ej.: Básico, Premium, Detallado"
                      value={formTipo.nombre}
                      onChange={(e) => setFormTipo({ ...formTipo, nombre: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                      Precio Base (COP) *
                    </label>
                    <input
                      type="number"
                      required
                      min="5000"
                      step="1000"
                      className="input-field"
                      value={formTipo.precioBase}
                      onChange={(e) => setFormTipo({ ...formTipo, precioBase: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                      Duración (min) *
                    </label>
                    <input
                      type="number"
                      required
                      min="5"
                      step="5"
                      className="input-field"
                      value={formTipo.duracionMinutos}
                      onChange={(e) => setFormTipo({ ...formTipo, duracionMinutos: parseInt(e.target.value, 10) || 0 })}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>
                    Descripción del Servicio *
                  </label>
                  <input
                    type="text"
                    required
                    className="input-field"
                    placeholder="Incluye lavado exterior con cera, aspirado y silicona"
                    value={formTipo.descripcion}
                    onChange={(e) => setFormTipo({ ...formTipo, descripcion: e.target.value })}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={formTipo.activo}
                      onChange={(e) => setFormTipo({ ...formTipo, activo: e.target.checked })}
                    />
                    <span>Servicio activo para agendamiento</span>
                  </label>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarFormTipo(false);
                        setTipoAEditar(null);
                      }}
                      className="btn btn-secondary"
                      style={{ padding: '6px 12px', fontSize: '12px' }}
                      disabled={guardandoTipo}
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      style={{ padding: '6px 14px', fontSize: '12px' }}
                      disabled={guardandoTipo}
                    >
                      {guardandoTipo ? 'Guardando...' : tipoAEditar ? 'Actualizar' : 'Crear'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Listado de Paquetes */}
            {cargandoTipos ? (
              <div style={{ padding: '30px', textAlign: 'center', color: 'var(--text-sub)' }}>
                Cargando servicios del catálogo...
              </div>
            ) : tiposLavado.length === 0 ? (
              <div
                style={{
                  padding: '30px',
                  textAlign: 'center',
                  background: 'var(--bg-subtle)',
                  borderRadius: '12px',
                  color: 'var(--text-sub)',
                }}
              >
                No hay paquetes de lavado configurados para este establecimiento.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {tiposLavado.map((tipo) => (
                  <div
                    key={tipo.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '14px 16px',
                      background: '#FFFFFF',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '14px' }}>
                          {tipo.nombre}
                        </span>
                        <span className={`badge ${tipo.activo ? 'badge-success' : 'badge-neutral'}`}>
                          {tipo.activo ? 'Activo' : 'Inactivo'}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {tipo.descripcion}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-sub)', marginTop: '4px' }}>
                        Duración estimada: {tipo.duracionMinutos} min
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--primary)' }}>
                        ${tipo.precioBase.toLocaleString('es-CO')}
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          onClick={() => iniciarEditarTipo(tipo)}
                          className="btn btn-secondary"
                          style={{ padding: '6px 8px' }}
                          title="Editar paquete"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => handleEliminarTipo(tipo.id)}
                          className="btn btn-secondary"
                          style={{ padding: '6px 8px', color: '#f87171' }}
                          title="Eliminar paquete"
                          disabled={eliminandoTipoId === tipo.id}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
