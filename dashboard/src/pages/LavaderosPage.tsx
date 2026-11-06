import { useState, useEffect, type FC, type FormEvent } from 'react';
import { adminApi, obtenerTodosLosRegistros } from '../api/admin.api';
import type {
  LavaderoListado,
  TipoLavadoAdmin,
  CrearLavaderoAdminInput,
  ActualizarLavaderoAdminInput,
  DatosBancariosLavaderoAdmin,
  GuardarDatosBancariosLavaderoInput,
} from '../api/tipos';
import { exportarTablaAPdf, type ColumnaPdf } from '../utils/exportarPdf';
import { ExportPdfButton } from '../components/ui/ExportPdfButton';
import { MapboxDireccionInput } from '../components/MapboxDireccionInput';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  Trash2,
  X,
  Store,
  Layers,
  Landmark,
} from 'lucide-react';

const PAQUETES_PREDETERMINADOS = [
  {
    nombre: 'Lavado Básico',
    descripcion: 'Lavado exterior con espuma activa, secado con microfibra y silicona en llantas.',
    precioBase: 25000,
    duracionMinutos: 30,
    activo: true,
  },
  {
    nombre: 'Lavado General',
    descripcion: 'Lavado exterior detallado, aspirado profundo de cabina y baúl, limpieza de paneles y vidrios interiores.',
    precioBase: 38000,
    duracionMinutos: 45,
    activo: true,
  },
  {
    nombre: 'Lavado Premium y Cera',
    descripcion: 'Lavado general profundo más aplicación de cera hidrofóbica protectora, polichado manual y aromatizante.',
    precioBase: 55000,
    duracionMinutos: 60,
    activo: true,
  },
];

const BANCOS_COLOMBIA = [
  'Bancolombia',
  'Davivienda',
  'Banco de Bogotá',
  'BBVA Colombia',
  'Banco de Occidente',
  'Banco Popular',
  'Scotiabank Colpatria',
  'Banco AV Villas',
  'Nequi',
  'Daviplata',
  'Lulo Bank',
  'Nu Colombia',
  'Banco Caja Social',
  'Bancoomeva',
];

const COLUMNAS_PDF_LAVADEROS: ColumnaPdf<LavaderoListado>[] = [
  { header: 'Establecimiento', accessor: (l) => l.nombre },
  { header: 'NIT', accessor: (l) => l.nit || 'N/A' },
  { header: 'Dirección', accessor: (l) => l.direccion || 'N/A' },
  { header: 'Teléfono', accessor: (l) => l.telefono || 'Sin registrar' },
  { header: 'Horarios', accessor: (l) => l.horarios || 'No definidos' },
  { header: 'Estado', accessor: (l) => l.estado || 'activo' },
  { header: 'Catálogo', accessor: (l) => (l.visibleEnCatalogo ? 'Visible' : 'Oculto') },
  { header: 'Tipo', accessor: (l) => (l.usuarioId == null ? 'Institucional' : 'Aliado') },
];

export const LavaderosPage: FC = () => {
  const [lavaderos, setLavaderos] = useState<LavaderoListado[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportando, setExportando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  // Wizard Crear Lavadero (3 Pasos)
  const [modalCrearAbierto, setModalCrearAbierto] = useState<boolean>(false);
  const [pasoWizard, setPasoWizard] = useState<1 | 2 | 3>(1);
  const [creando, setCreando] = useState<boolean>(false);

  // Paso 1: Datos Generales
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

  // Paso 2: Paquetes Iniciales (mismo esquema de la app móvil: nombre, descripción, precio, duración)
  const [paquetesWizard, setPaquetesWizard] = useState(PAQUETES_PREDETERMINADOS);
  const [mostrarFormNuevoPaquete, setMostrarFormNuevoPaquete] = useState<boolean>(false);
  const [paqueteEditandoIdx, setPaqueteEditandoIdx] = useState<number | null>(null);
  const [formPaqueteWizard, setFormPaqueteWizard] = useState({
    nombre: '',
    descripcion: '',
    precioBase: 25000,
    duracionMinutos: 30,
  });

  // Paso 3: Información Bancaria
  const [formBancario, setFormBancario] = useState({
    titularNombre: '',
    tipoDocumento: 'NIT',
    numeroDocumento: '',
    banco: 'Bancolombia',
    tipoCuenta: 'Ahorros',
    numeroCuenta: '',
    confirmacionCuenta: '',
    correoNotificacion: '',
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

  // Modal Gestionar Cuenta Bancaria
  const [modalBancoAbierto, setModalBancoAbierto] = useState<boolean>(false);
  const [lavaderoBanco, setLavaderoBanco] = useState<LavaderoListado | null>(null);
  const [cargandoBanco, setCargandoBanco] = useState<boolean>(false);
  const [guardandoBanco, setGuardandoBanco] = useState<boolean>(false);
  const [errorBanco, setErrorBanco] = useState<string | null>(null);
  const [datosBancariosActuales, setDatosBancariosActuales] = useState<DatosBancariosLavaderoAdmin | null>(null);
  const [formBancoEditar, setFormBancoEditar] = useState<GuardarDatosBancariosLavaderoInput>({
    titularNombre: '',
    tipoDocumento: 'NIT',
    numeroDocumento: '',
    banco: 'Bancolombia',
    tipoCuenta: 'Ahorros',
    numeroCuenta: '',
    correoNotificacion: '',
  });

  const [recarga, setRecarga] = useState<number>(0);

  const cargarLavaderos = () => {
    setLoading(true);
    setRecarga((r) => r + 1);
  };

  useEffect(() => {
    let ignore = false;
    adminApi
      .getLavaderos(page, 15)
      .then((res) => {
        if (!ignore) {
          setLavaderos(res.items);
          setTotal(res.total);
          setLoading(false);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setError(err.message || 'Error al cargar lavaderos.');
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [page, recarga]);

  // Abrir Modal Crear Lavadero con Wizard limpio
  const abrirCrearLavadero = () => {
    setPasoWizard(1);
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
    setPaquetesWizard(PAQUETES_PREDETERMINADOS);
    setMostrarFormNuevoPaquete(false);
    setPaqueteEditandoIdx(null);
    setFormBancario({
      titularNombre: '',
      tipoDocumento: 'NIT',
      numeroDocumento: '',
      banco: 'Bancolombia',
      tipoCuenta: 'Ahorros',
      numeroCuenta: '',
      confirmacionCuenta: '',
      correoNotificacion: '',
    });
    setError(null);
    setModalCrearAbierto(true);
  };

  // Handlers para gestionar paquetes en el Paso 2 del Wizard (mismo esquema de la app móvil)
  const abrirCrearPaqueteWizard = () => {
    setPaqueteEditandoIdx(null);
    setFormPaqueteWizard({
      nombre: '',
      descripcion: '',
      precioBase: 30000,
      duracionMinutos: 40,
    });
    setMostrarFormNuevoPaquete(true);
  };

  const abrirEditarPaqueteWizard = (idx: number) => {
    const pkg = paquetesWizard[idx];
    setPaqueteEditandoIdx(idx);
    setFormPaqueteWizard({
      nombre: pkg.nombre,
      descripcion: pkg.descripcion,
      precioBase: pkg.precioBase,
      duracionMinutos: pkg.duracionMinutos,
    });
    setMostrarFormNuevoPaquete(true);
  };

  const handleGuardarPaqueteWizard = (e: FormEvent) => {
    e.preventDefault();
    if (!formPaqueteWizard.nombre.trim()) {
      setError('El nombre del tipo de lavado es obligatorio.');
      return;
    }
    if (!formPaqueteWizard.descripcion.trim()) {
      setError('La descripción del tipo de lavado es obligatoria.');
      return;
    }
    if (formPaqueteWizard.precioBase <= 0) {
      setError('El precio base debe ser mayor a 0 COP.');
      return;
    }
    if (formPaqueteWizard.duracionMinutos < 5) {
      setError('La duración estimada debe ser de al menos 5 minutos.');
      return;
    }

    if (paqueteEditandoIdx !== null) {
      setPaquetesWizard((prev) =>
        prev.map((p, i) =>
          i === paqueteEditandoIdx
            ? {
                ...p,
                nombre: formPaqueteWizard.nombre.trim(),
                descripcion: formPaqueteWizard.descripcion.trim(),
                precioBase: formPaqueteWizard.precioBase,
                duracionMinutos: formPaqueteWizard.duracionMinutos,
              }
            : p,
        ),
      );
    } else {
      setPaquetesWizard((prev) => [
        ...prev,
        {
          id: `p-${Date.now()}`,
          nombre: formPaqueteWizard.nombre.trim(),
          descripcion: formPaqueteWizard.descripcion.trim(),
          precioBase: formPaqueteWizard.precioBase,
          duracionMinutos: formPaqueteWizard.duracionMinutos,
          activo: true,
        },
      ]);
    }
    setMostrarFormNuevoPaquete(false);
    setPaqueteEditandoIdx(null);
    setError(null);
  };

  const eliminarPaqueteWizard = (idx: number) => {
    setPaquetesWizard((prev) => prev.filter((_, i) => i !== idx));
  };

  // Validaciones y avance de pasos en el Wizard
  const avanzarPaso1 = (e: FormEvent) => {
    e.preventDefault();
    if (!formCrear.nombre.trim()) {
      setError('El nombre del establecimiento es obligatorio.');
      return;
    }
    if (!formCrear.telefono?.trim()) {
      setError('El teléfono de contacto es obligatorio.');
      return;
    }
    setError(null);

    // Precargar datos bancarios con la información del paso 1
    setFormBancario((prev) => ({
      ...prev,
      titularNombre: prev.titularNombre || formCrear.nombre.trim(),
      numeroDocumento: prev.numeroDocumento || formCrear.nit?.trim() || '',
    }));

    setPasoWizard(2);
  };

  const avanzarPaso2 = () => {
    const activos = paquetesWizard.filter((p) => p.activo && p.nombre.trim());
    if (activos.length === 0) {
      setError('Debes configurar al menos un tipo de lavado activo (con nombre, descripción, precio y duración) para el establecimiento.');
      return;
    }
    for (const p of activos) {
      if (!p.descripcion?.trim()) {
        setError(`El tipo de lavado «${p.nombre}» requiere una descripción detallada.`);
        return;
      }
      if (Number(p.precioBase) <= 0) {
        setError(`El precio del tipo de lavado «${p.nombre}» debe ser mayor a 0 COP.`);
        return;
      }
      if (Number(p.duracionMinutos) < 5) {
        setError(`La duración del tipo de lavado «${p.nombre}» debe ser de al menos 5 minutos.`);
        return;
      }
    }
    setError(null);
    setPasoWizard(3);
  };

  // Enviar y Registrar Lavadero Completo (Paso 3)
  const handleFinalizarCrearLavadero = async (e: FormEvent) => {
    e.preventDefault();
    if (!formBancario.titularNombre.trim()) {
      setError('El titular de la cuenta bancaria es obligatorio.');
      return;
    }
    if (!formBancario.numeroDocumento.trim()) {
      setError('El documento o NIT del titular es obligatorio.');
      return;
    }
    if (!formBancario.numeroCuenta.trim()) {
      setError('El número de cuenta bancaria es obligatorio.');
      return;
    }
    if (formBancario.numeroCuenta.trim() !== formBancario.confirmacionCuenta.trim()) {
      setError('El número de cuenta y su confirmación no coinciden.');
      return;
    }

    setCreando(true);
    setError(null);
    try {
      // 1. Crear el lavadero
      const nuevoLavadero = await adminApi.crearLavadero({
        ...formCrear,
        nombre: formCrear.nombre.trim(),
        nit: formCrear.nit?.trim() || undefined,
        telefono: formCrear.telefono?.trim() || undefined,
        horarios: formCrear.horarios?.trim() || undefined,
        direccion: formCrear.direccion?.trim() || undefined,
      });

      // 2. Crear los paquetes activos configurados
      const paquetesActivos = paquetesWizard.filter((p) => p.activo);
      for (const pkg of paquetesActivos) {
        await adminApi.crearTipoLavado(nuevoLavadero.id, {
          nombre: pkg.nombre.trim(),
          descripcion: pkg.descripcion.trim(),
          precioBase: Number(pkg.precioBase),
          duracionMinutos: Number(pkg.duracionMinutos),
          activo: true,
        });
      }

      // 3. Registrar información bancaria del establecimiento
      await adminApi.guardarDatosBancariosLavadero(nuevoLavadero.id, {
        titularNombre: formBancario.titularNombre.trim(),
        tipoDocumento: formBancario.tipoDocumento,
        numeroDocumento: formBancario.numeroDocumento.trim(),
        banco: formBancario.banco,
        tipoCuenta: formBancario.tipoCuenta,
        numeroCuenta: formBancario.numeroCuenta.trim(),
        correoNotificacion: formBancario.correoNotificacion?.trim() || undefined,
      });

      setModalCrearAbierto(false);
      setMensajeExito(
        `Lavadero «${nuevoLavadero.nombre}» creado exitosamente con ${paquetesActivos.length} paquetes y cuenta bancaria aprobada.`,
      );
      setTimeout(() => setMensajeExito(null), 5000);
      cargarLavaderos();
    } catch (err: any) {
      setError(err.message || 'Error al registrar el establecimiento.');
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

  // Abrir Modal Gestionar Cuenta Bancaria
  const abrirBancoLavadero = async (l: LavaderoListado) => {
    setLavaderoBanco(l);
    setModalBancoAbierto(true);
    setCargandoBanco(true);
    setErrorBanco(null);
    try {
      const data = await adminApi.getDatosBancariosLavadero(l.id);
      setDatosBancariosActuales(data);
      if (data) {
        setFormBancoEditar({
          titularNombre: data.titularNombre || l.nombre,
          tipoDocumento: data.tipoDocumento || 'NIT',
          numeroDocumento: data.numeroDocumento || l.nit || '',
          banco: data.banco || 'Bancolombia',
          tipoCuenta: data.tipoCuenta || 'Ahorros',
          numeroCuenta: '',
          correoNotificacion: data.correoNotificacion || '',
        });
      } else {
        setFormBancoEditar({
          titularNombre: l.nombre,
          tipoDocumento: 'NIT',
          numeroDocumento: l.nit || '',
          banco: 'Bancolombia',
          tipoCuenta: 'Ahorros',
          numeroCuenta: '',
          correoNotificacion: '',
        });
      }
    } catch (err: any) {
      setErrorBanco(err.message || 'Error al consultar información bancaria.');
    } finally {
      setCargandoBanco(false);
    }
  };

  // Guardar Cuenta Bancaria
  const handleGuardarBanco = async (e: FormEvent) => {
    e.preventDefault();
    if (!lavaderoBanco) return;
    if (!formBancoEditar.numeroCuenta.trim() && !datosBancariosActuales?.numeroCuentaMascara) {
      setErrorBanco('El número de cuenta bancaria es obligatorio.');
      return;
    }
    setGuardandoBanco(true);
    setErrorBanco(null);
    try {
      const resp = await adminApi.guardarDatosBancariosLavadero(lavaderoBanco.id, formBancoEditar);
      setDatosBancariosActuales(resp);
      setMensajeExito(`Cuenta bancaria del establecimiento «${lavaderoBanco.nombre}» guardada exitosamente.`);
      setTimeout(() => setMensajeExito(null), 4000);
      setModalBancoAbierto(false);
    } catch (err: any) {
      setErrorBanco(err.message || 'Error al guardar datos bancarios.');
    } finally {
      setGuardandoBanco(false);
    }
  };

  const handleExportarPdf = async () => {
    setExportando(true);
    try {
      const todosLosLavaderos = await obtenerTodosLosRegistros((p, l) =>
        adminApi.getLavaderos(p, l),
      );

      exportarTablaAPdf({
        titulo: 'Reporte de Lavaderos Aliados e Institucionales',
        subtituloFiltros: 'Inventario completo',
        nombreArchivo: 'reporte-lavaderos',
        columnas: COLUMNAS_PDF_LAVADEROS,
        datos: todosLosLavaderos,
        orientacion: 'landscape',
        formato: 'letter',
      });
    } catch (err: any) {
      setError(err.message || 'Error al exportar lavaderos a PDF.');
    } finally {
      setExportando(false);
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
            Control administrativo, geolocalización Mapbox y configuración operativa de catálogos y nómina
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <ExportPdfButton
            onClick={handleExportarPdf}
            disabled={loading || total === 0}
            cargando={exportando}
            totalRegistros={total}
          />
          <button
            onClick={abrirCrearLavadero}
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <Plus size={16} />
            <span>Nuevo Lavadero</span>
          </button>
        </div>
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
                          onClick={() => abrirBancoLavadero(l)}
                          className="btn btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          title="Gestionar cuenta bancaria para dispersión"
                        >
                          <Landmark size={13} color="#10b981" />
                          <span>Banco</span>
                        </button>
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

      {/* MODAL: Wizard Crear Nuevo Lavadero (Paso 1, 2 y 3) */}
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
              maxWidth: '640px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '28px',
            }}
          >
            {/* Header del Modal */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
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

            {/* Stepper Wizard Indicator */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: '8px',
                marginBottom: '22px',
                borderBottom: '1px solid var(--border-color)',
                paddingBottom: '14px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: pasoWizard >= 1 ? 'var(--primary)' : 'var(--text-sub)',
                  fontWeight: pasoWizard === 1 ? 700 : 500,
                  fontSize: '12px',
                }}
              >
                <span
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '12px',
                    backgroundColor: pasoWizard >= 1 ? 'var(--primary)' : 'var(--border-color)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  1
                </span>
                <span>Establecimiento</span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: pasoWizard >= 2 ? 'var(--primary)' : 'var(--text-sub)',
                  fontWeight: pasoWizard === 2 ? 700 : 500,
                  fontSize: '12px',
                }}
              >
                <span
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '12px',
                    backgroundColor: pasoWizard >= 2 ? 'var(--primary)' : 'var(--border-color)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  2
                </span>
                <span>Paquetes ({paquetesWizard.filter((p) => p.activo).length})</span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: pasoWizard >= 3 ? 'var(--primary)' : 'var(--text-sub)',
                  fontWeight: pasoWizard === 3 ? 700 : 500,
                  fontSize: '12px',
                }}
              >
                <span
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '12px',
                    backgroundColor: pasoWizard >= 3 ? 'var(--primary)' : 'var(--border-color)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  3
                </span>
                <span>Datos Bancarios</span>
              </div>
            </div>

            {/* PASO 1: Datos del Establecimiento + Mapbox Geocoding */}
            {pasoWizard === 1 && (
              <form onSubmit={avanzarPaso1} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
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
                    Dirección Física (Búsqueda inteligente con Mapbox) *
                  </label>
                  <MapboxDireccionInput
                    valor={formCrear.direccion || ''}
                    coordenadas={{ latitud: formCrear.latitud, longitud: formCrear.longitud }}
                    onChange={(direccion, coords) => {
                      setFormCrear((prev) => ({
                        ...prev,
                        direccion,
                        latitud: coords?.latitud ?? prev.latitud,
                        longitud: coords?.longitud ?? prev.longitud,
                      }));
                    }}
                    required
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

                <div style={{ display: 'flex', gap: '20px', alignItems: 'center', marginTop: '6px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={formCrear.visibleEnCatalogo ?? true}
                      onChange={(e) => setFormCrear({ ...formCrear, visibleEnCatalogo: e.target.checked })}
                    />
                    <span>Visible en catálogo público de clientes</span>
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
                  <button type="button" onClick={() => setModalCrearAbierto(false)} className="btn btn-secondary">
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary">
                    <span>Siguiente: Configurar Paquetes</span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              </form>
            )}

            {/* PASO 2: Tipos de Lavado del Catálogo (mismo esquema de la app móvil) */}
            {pasoWizard === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <h4 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>
                      Catálogo de Tipos de Lavado
                    </h4>
                    <p style={{ fontSize: '12px', color: 'var(--text-sub)', margin: '2px 0 0' }}>
                      Registra los servicios con nombre, descripción, precio y duración estimada.
                    </p>
                  </div>
                  {!mostrarFormNuevoPaquete && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {paquetesWizard.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setPaquetesWizard(PAQUETES_PREDETERMINADOS)}
                          className="btn btn-secondary"
                          style={{ fontSize: '12px', padding: '6px 10px' }}
                        >
                          Cargar sugeridos
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={abrirCrearPaqueteWizard}
                        className="btn btn-primary"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 12px' }}
                      >
                        <Plus size={14} />
                        <span>Agregar Tipo de Lavado</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Formulario Inline para Agregar / Editar Tipo de Lavado en el Wizard */}
                {mostrarFormNuevoPaquete && (
                  <form
                    onSubmit={handleGuardarPaqueteWizard}
                    style={{
                      background: 'var(--bg-subtle, rgba(0,0,0,0.02))',
                      border: '1.5px solid var(--primary)',
                      borderRadius: '12px',
                      padding: '16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--primary)' }}>
                        {paqueteEditandoIdx !== null ? 'Editar Tipo de Lavado' : 'Nuevo Tipo de Lavado'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMostrarFormNuevoPaquete(false);
                          setPaqueteEditandoIdx(null);
                        }}
                        style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-sub)' }}
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Nombre del Tipo de Lavado *
                      </label>
                      <input
                        type="text"
                        required
                        className="input-field"
                        placeholder="Ej.: Lavado Básico, Lavado Especial, Encerado Premium"
                        value={formPaqueteWizard.nombre}
                        onChange={(e) => setFormPaqueteWizard({ ...formPaqueteWizard, nombre: e.target.value })}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Descripción del Servicio *
                      </label>
                      <textarea
                        required
                        className="input-field"
                        rows={2}
                        placeholder="Detalla lo que incluye (ej.: lavado exterior, secado microfibra, aspirado y silicona)"
                        value={formPaqueteWizard.descripcion}
                        onChange={(e) => setFormPaqueteWizard({ ...formPaqueteWizard, descripcion: e.target.value })}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                          Precio Base (COP) *
                        </label>
                        <input
                          type="number"
                          required
                          min={1000}
                          step={1000}
                          className="input-field"
                          value={formPaqueteWizard.precioBase}
                          onChange={(e) => setFormPaqueteWizard({ ...formPaqueteWizard, precioBase: parseFloat(e.target.value) || 0 })}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                          Duración Estimada (Minutos) *
                        </label>
                        <input
                          type="number"
                          required
                          min={5}
                          max={1440}
                          className="input-field"
                          value={formPaqueteWizard.duracionMinutos}
                          onChange={(e) => setFormPaqueteWizard({ ...formPaqueteWizard, duracionMinutos: parseInt(e.target.value, 10) || 5 })}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setMostrarFormNuevoPaquete(false);
                          setPaqueteEditandoIdx(null);
                        }}
                        className="btn btn-secondary"
                        style={{ fontSize: '12px', padding: '6px 12px' }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        style={{ fontSize: '12px', padding: '6px 14px' }}
                      >
                        {paqueteEditandoIdx !== null ? 'Guardar Cambios' : 'Agregar al Listado'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Listado de Servicios Configurados */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '340px', overflowY: 'auto' }}>
                  {paquetesWizard.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '30px 20px', border: '1.5px dashed var(--border-color)', borderRadius: '10px', color: 'var(--text-sub)' }}>
                      <p style={{ margin: 0, fontSize: '13px' }}>Aún no has agregado tipos de lavado.</p>
                      <button
                        type="button"
                        onClick={abrirCrearPaqueteWizard}
                        className="btn btn-primary"
                        style={{ marginTop: '10px', fontSize: '12px' }}
                      >
                        <Plus size={14} style={{ marginRight: '4px' }} />
                        Agregar Primer Tipo de Lavado
                      </button>
                    </div>
                  ) : (
                    paquetesWizard.map((pkg, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: '12px 16px',
                          border: '1.5px solid',
                          borderColor: pkg.activo ? 'var(--primary)' : 'var(--border-color)',
                          borderRadius: '10px',
                          backgroundColor: pkg.activo ? 'var(--primary-subtle, rgba(59, 130, 246, 0.05))' : 'transparent',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={pkg.activo}
                              onChange={(e) => {
                                const nuevo = [...paquetesWizard];
                                nuevo[idx].activo = e.target.checked;
                                setPaquetesWizard(nuevo);
                              }}
                            />
                            <span>{pkg.nombre}</span>
                            {!pkg.activo && <span className="badge badge-neutral" style={{ fontSize: '10px' }}>Inactivo</span>}
                          </label>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--primary)' }}>
                              ${Number(pkg.precioBase).toLocaleString('es-CO')}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              · {pkg.duracionMinutos} min
                            </span>
                            <button
                              type="button"
                              onClick={() => abrirEditarPaqueteWizard(idx)}
                              className="btn btn-secondary"
                              style={{ padding: '4px 6px', marginLeft: '4px' }}
                              title="Editar servicio"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => eliminarPaqueteWizard(idx)}
                              className="btn btn-secondary"
                              style={{ padding: '4px 6px', color: '#ef4444' }}
                              title="Eliminar servicio"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <p style={{ fontSize: '12px', color: 'var(--text-sub)', margin: '2px 0 0' }}>
                          {pkg.descripcion}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                  <button type="button" onClick={() => setPasoWizard(1)} className="btn btn-secondary">
                    <ChevronLeft size={16} />
                    <span>Anterior</span>
                  </button>
                  <button type="button" onClick={avanzarPaso2} className="btn btn-primary">
                    <span>Siguiente: Datos Bancarios</span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {/* PASO 3: Información Bancaria del Establecimiento */}
            {pasoWizard === 3 && (
              <form onSubmit={handleFinalizarCrearLavadero} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    fontSize: '12px',
                    color: '#065f46',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <CheckCircle2 size={16} color="#10b981" />
                  <span>
                    La cuenta quedará verificada y aprobada para liquidación y dispersión de nómina institucional.
                  </span>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Titular de la Cuenta (Razón Social o Encargado) *
                  </label>
                  <input
                    type="text"
                    required
                    className="input-field"
                    value={formBancario.titularNombre}
                    onChange={(e) => setFormBancario({ ...formBancario, titularNombre: e.target.value })}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Tipo Doc. *
                    </label>
                    <select
                      className="input-field"
                      value={formBancario.tipoDocumento}
                      onChange={(e) => setFormBancario({ ...formBancario, tipoDocumento: e.target.value })}
                    >
                      <option value="NIT">NIT</option>
                      <option value="CC">Cédula (CC)</option>
                      <option value="CE">Cédula Ext. (CE)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Número de Identificación *
                    </label>
                    <input
                      type="text"
                      required
                      className="input-field"
                      value={formBancario.numeroDocumento}
                      onChange={(e) => setFormBancario({ ...formBancario, numeroDocumento: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Entidad Bancaria *
                    </label>
                    <select
                      className="input-field"
                      value={formBancario.banco}
                      onChange={(e) => setFormBancario({ ...formBancario, banco: e.target.value })}
                    >
                      {BANCOS_COLOMBIA.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Tipo de Cuenta *
                    </label>
                    <select
                      className="input-field"
                      value={formBancario.tipoCuenta}
                      onChange={(e) => setFormBancario({ ...formBancario, tipoCuenta: e.target.value })}
                    >
                      <option value="Ahorros">Ahorros</option>
                      <option value="Corriente">Corriente</option>
                      <option value="Deposito_Bajo_Monto">Depósito Bajo Monto</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Número de Cuenta *
                    </label>
                    <input
                      type="text"
                      required
                      className="input-field"
                      placeholder="Ej: 1234567890"
                      value={formBancario.numeroCuenta}
                      onChange={(e) => setFormBancario({ ...formBancario, numeroCuenta: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Confirmar Número de Cuenta *
                    </label>
                    <input
                      type="text"
                      required
                      className="input-field"
                      placeholder="Confirmar número"
                      value={formBancario.confirmacionCuenta}
                      onChange={(e) => setFormBancario({ ...formBancario, confirmacionCuenta: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Correo para Comprobantes de Pago
                  </label>
                  <input
                    type="email"
                    className="input-field"
                    placeholder="pagos@lavadero.com"
                    value={formBancario.correoNotificacion}
                    onChange={(e) => setFormBancario({ ...formBancario, correoNotificacion: e.target.value })}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                  <button type="button" onClick={() => setPasoWizard(2)} className="btn btn-secondary" disabled={creando}>
                    <ChevronLeft size={16} />
                    <span>Anterior</span>
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={creando}>
                    {creando ? 'Registrando todo...' : 'Finalizar y Registrar Lavadero ✓'}
                  </button>
                </div>
              </form>
            )}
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
                  Dirección Física (Actualizar con Mapbox) *
                </label>
                <MapboxDireccionInput
                  valor={formEditar.direccion || ''}
                  coordenadas={{ latitud: formEditar.latitud, longitud: formEditar.longitud }}
                  onChange={(direccion, coords) => {
                    setFormEditar((prev) => ({
                      ...prev,
                      direccion,
                      latitud: coords?.latitud ?? prev.latitud,
                      longitud: coords?.longitud ?? prev.longitud,
                    }));
                  }}
                  required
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

      {/* MODAL: Gestionar Cuenta Bancaria del Establecimiento */}
      {modalBancoAbierto && lavaderoBanco && (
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
                <Landmark size={22} color="#10b981" />
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: 700 }}>Cuenta Bancaria</h3>
                  <div style={{ fontSize: '12px', color: 'var(--text-sub)' }}>{lavaderoBanco.nombre}</div>
                </div>
              </div>
              <button
                onClick={() => setModalBancoAbierto(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-sub)' }}
              >
                <X size={20} />
              </button>
            </div>

            {errorBanco && (
              <div
                style={{
                  padding: '10px 14px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#f87171',
                  borderRadius: '8px',
                  marginBottom: '14px',
                  fontSize: '13px',
                }}
              >
                {errorBanco}
              </div>
            )}

            {cargandoBanco ? (
              <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-sub)' }}>
                Cargando información bancaria...
              </div>
            ) : (
              <>
                {datosBancariosActuales?.numeroCuentaMascara && (
                  <div
                    style={{
                      padding: '12px 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      background: 'rgba(16, 185, 129, 0.08)',
                      marginBottom: '18px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                        {datosBancariosActuales.banco} · {datosBancariosActuales.tipoCuenta}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-sub)', marginTop: '2px' }}>
                        Cuenta: <strong>{datosBancariosActuales.numeroCuentaMascara}</strong> ({datosBancariosActuales.titularNombre})
                      </div>
                    </div>
                    <span className="badge badge-success">Aprobada</span>
                  </div>
                )}

                <form onSubmit={handleGuardarBanco} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Titular de la Cuenta *
                    </label>
                    <input
                      type="text"
                      required
                      className="input-field"
                      value={formBancoEditar.titularNombre}
                      onChange={(e) => setFormBancoEditar({ ...formBancoEditar, titularNombre: e.target.value })}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Tipo Doc. *
                      </label>
                      <select
                        className="input-field"
                        value={formBancoEditar.tipoDocumento}
                        onChange={(e) => setFormBancoEditar({ ...formBancoEditar, tipoDocumento: e.target.value })}
                      >
                        <option value="NIT">NIT</option>
                        <option value="CC">Cédula (CC)</option>
                        <option value="CE">Cédula Ext. (CE)</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Número Identificación *
                      </label>
                      <input
                        type="text"
                        required
                        className="input-field"
                        value={formBancoEditar.numeroDocumento}
                        onChange={(e) => setFormBancoEditar({ ...formBancoEditar, numeroDocumento: e.target.value })}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Banco *
                      </label>
                      <select
                        className="input-field"
                        value={formBancoEditar.banco}
                        onChange={(e) => setFormBancoEditar({ ...formBancoEditar, banco: e.target.value })}
                      >
                        {BANCOS_COLOMBIA.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                        Tipo de Cuenta *
                      </label>
                      <select
                        className="input-field"
                        value={formBancoEditar.tipoCuenta}
                        onChange={(e) => setFormBancoEditar({ ...formBancoEditar, tipoCuenta: e.target.value })}
                      >
                        <option value="Ahorros">Ahorros</option>
                        <option value="Corriente">Corriente</option>
                        <option value="Deposito_Bajo_Monto">Depósito Bajo Monto</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      {datosBancariosActuales?.numeroCuentaMascara
                        ? 'Actualizar Número de Cuenta (Dejar vacío para conservar actual)'
                        : 'Número de Cuenta *'}
                    </label>
                    <input
                      type="text"
                      required={!datosBancariosActuales?.numeroCuentaMascara}
                      className="input-field"
                      placeholder={datosBancariosActuales?.numeroCuentaMascara || 'Ej: 1234567890'}
                      value={formBancoEditar.numeroCuenta}
                      onChange={(e) => setFormBancoEditar({ ...formBancoEditar, numeroCuenta: e.target.value })}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Correo Electrónico para Liquidación y Soporte
                    </label>
                    <input
                      type="email"
                      className="input-field"
                      placeholder="pagos@lavadero.com"
                      value={formBancoEditar.correoNotificacion || ''}
                      onChange={(e) => setFormBancoEditar({ ...formBancoEditar, correoNotificacion: e.target.value })}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
                    <button
                      type="button"
                      onClick={() => setModalBancoAbierto(false)}
                      className="btn btn-secondary"
                      disabled={guardandoBanco}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={guardandoBanco}>
                      {guardandoBanco ? 'Guardando...' : 'Guardar Cuenta Bancaria'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Catálogo de Servicios */}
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
              maxWidth: '680px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '28px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 700 }}>
                  Catálogo de Servicios: {lavaderoCatalogo.nombre}
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-sub)', marginTop: '2px' }}>
                  Configuración de tarifas base y paquetes de lavado del establecimiento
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
                  padding: '10px 14px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#f87171',
                  borderRadius: '8px',
                  marginBottom: '14px',
                  fontSize: '13px',
                }}
              >
                {errorCatalogo}
              </div>
            )}

            {!mostrarFormTipo && (
              <div style={{ marginBottom: '16px', display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  onClick={iniciarNuevoTipo}
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', padding: '8px 14px' }}
                >
                  <Plus size={15} />
                  <span>Nuevo Paquete</span>
                </button>
              </div>
            )}

            {/* Formulario Crear / Editar Tipo */}
            {mostrarFormTipo && (
              <form
                onSubmit={handleGuardarTipo}
                style={{
                  background: 'var(--bg-subtle, rgba(0,0,0,0.02))',
                  border: '1.5px solid var(--border-color)',
                  borderRadius: '12px',
                  padding: '18px',
                  marginBottom: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 700 }}>
                    {tipoAEditar ? 'Editar Paquete' : 'Nuevo Paquete de Lavado'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setMostrarFormTipo(false);
                      setTipoAEditar(null);
                    }}
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-sub)' }}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Nombre del Paquete *
                  </label>
                  <input
                    type="text"
                    required
                    className="input-field"
                    placeholder="Ej.: Lavado Premium Encerado"
                    value={formTipo.nombre}
                    onChange={(e) => setFormTipo({ ...formTipo, nombre: e.target.value })}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Descripción Operativa
                  </label>
                  <textarea
                    className="input-field"
                    rows={2}
                    placeholder="Incluye aspirado profundo, silicona en partes plásticas y aromatizante"
                    value={formTipo.descripcion}
                    onChange={(e) => setFormTipo({ ...formTipo, descripcion: e.target.value })}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Precio Base (COP) *
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      step={1000}
                      className="input-field"
                      value={formTipo.precioBase}
                      onChange={(e) => setFormTipo({ ...formTipo, precioBase: parseFloat(e.target.value) })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Duración Estimada (Minutos) *
                    </label>
                    <input
                      type="number"
                      required
                      min={5}
                      max={1440}
                      className="input-field"
                      value={formTipo.duracionMinutos}
                      onChange={(e) => setFormTipo({ ...formTipo, duracionMinutos: parseInt(e.target.value, 10) })}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={formTipo.activo}
                      onChange={(e) => setFormTipo({ ...formTipo, activo: e.target.checked })}
                    />
                    <span>Activo para selección en la aplicación móvil</span>
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setMostrarFormTipo(false);
                      setTipoAEditar(null);
                    }}
                    className="btn btn-secondary"
                    disabled={guardandoTipo}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={guardandoTipo}>
                    {guardandoTipo ? 'Guardando...' : tipoAEditar ? 'Guardar Cambios' : 'Crear Paquete'}
                  </button>
                </div>
              </form>
            )}

            {/* Listado de Paquetes */}
            {cargandoTipos ? (
              <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-sub)' }}>
                Cargando servicios del catálogo...
              </div>
            ) : tiposLavado.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-sub)' }}>
                Este lavadero aún no tiene paquetes configurados.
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
                      padding: '12px 16px',
                      border: '1px solid var(--border-color)',
                      borderRadius: '10px',
                      backgroundColor: tipo.activo ? 'transparent' : 'rgba(0,0,0,0.02)',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 700, fontSize: '14px' }}>{tipo.nombre}</span>
                        {!tipo.activo && <span className="badge badge-neutral">Inactivo</span>}
                      </div>
                      {tipo.descripcion ? (
                        <div style={{ fontSize: '12px', color: 'var(--text-sub)', marginTop: '2px', maxWidth: '380px' }}>
                          {tipo.descripcion}
                        </div>
                      ) : null}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--primary)' }}>
                          ${tipo.precioBase?.toLocaleString('es-CO')}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {tipo.duracionMinutos} min
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          onClick={() => iniciarEditarTipo(tipo)}
                          className="btn btn-secondary"
                          style={{ padding: '6px' }}
                          title="Editar paquete"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => handleEliminarTipo(tipo.id)}
                          className="btn btn-secondary"
                          style={{ padding: '6px', color: '#ef4444' }}
                          title="Eliminar paquete"
                          disabled={eliminandoTipoId === tipo.id}
                        >
                          <Trash2 size={14} />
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
