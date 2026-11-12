import { useState, useEffect, useCallback, type FC } from 'react';
import { Link } from 'react-router-dom';
import {
  Landmark,
  FileText,
  Building2,
  Users,
  CheckCircle2,
  XCircle,
  Search,
  Copy,
  Check,
  Send,
  ShieldCheck,
  AlertCircle,
  FileSpreadsheet,
  RotateCcw,
} from 'lucide-react';
import { adminApi } from '../api/admin.api';
import type {
  CuentaBancariaAdminDto,
  ResumenNominaConductoresDto,
  ResumenLiquidacionLavaderosDto,
  ItemLiquidacionLavaderoDto,
} from '../api/tipos';

export const NominaPage: FC = () => {
  const [tabActiva, setTabActiva] = useState<'bancos' | 'conductores' | 'lavaderos'>('bancos');

  // Estados Tab 1: Cuentas Bancarias
  const [cuentas, setCuentas] = useState<CuentaBancariaAdminDto[]>([]);
  const [loadingCuentas, setLoadingCuentas] = useState<boolean>(true);
  const [filtroEstadoCuenta, setFiltroEstadoCuenta] = useState<string>('todos');
  const [filtroRolCuenta, setFiltroRolCuenta] = useState<string>('todos');
  const [busquedaCuenta, setBusquedaCuenta] = useState<string>('');
  const [modalRechazo, setModalRechazo] = useState<CuentaBancariaAdminDto | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState<string>('');
  const [procesandoAccionCuenta, setProcesandoAccionCuenta] = useState<boolean>(false);

  // Estados Tab 2: Nómina Mensual Conductores
  const [periodoNomina, setPeriodoNomina] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [resumenNomina, setResumenNomina] = useState<ResumenNominaConductoresDto | null>(null);
  const [loadingNomina, setLoadingNomina] = useState<boolean>(false);
  const [modalDispersarNomina, setModalDispersarNomina] = useState<boolean>(false);
  const [refDispersarNomina, setRefDispersarNomina] = useState<string>('');
  const [procesandoNomina, setProcesandoNomina] = useState<boolean>(false);

  // Estados Tab 3: Liquidación Lavaderos
  const [fechaDesde, setFechaDesde] = useState<string>('');
  const [fechaHasta, setFechaHasta] = useState<string>('');
  const [resumenLavaderos, setResumenLavaderos] = useState<ResumenLiquidacionLavaderosDto | null>(null);
  const [loadingLavaderos, setLoadingLavaderos] = useState<boolean>(false);
  const [modalDispersarLavadero, setModalDispersarLavadero] = useState<ItemLiquidacionLavaderoDto | null>(null);
  const [refDispersarLavadero, setRefDispersarLavadero] = useState<string>('');
  const [procesandoLavadero, setProcesandoLavadero] = useState<boolean>(false);

  // Notificaciones y mensajes
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [errorGlobal, setErrorGlobal] = useState<string | null>(null);
  const [copiadoCampo, setCopiadoCampo] = useState<string | null>(null);

  const notificarExito = (msg: string) => {
    setMensajeExito(msg);
    setTimeout(() => setMensajeExito(null), 4000);
  };

  const copiarTexto = async (clave: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoCampo(clave);
      setTimeout(() => setCopiadoCampo(null), 2000);
    } catch {
      setErrorGlobal('No se pudo copiar automáticamente al portapapeles. Por favor copia manualmente.');
      setTimeout(() => setErrorGlobal(null), 5000);
    }
  };

  // Cargar Cuentas Bancarias
  const cargarCuentas = useCallback(async () => {
    setLoadingCuentas(true);
    setErrorGlobal(null);
    try {
      const data = await adminApi.getCuentasBancarias({
        estado: filtroEstadoCuenta !== 'todos' ? filtroEstadoCuenta : undefined,
        rol: filtroRolCuenta !== 'todos' ? filtroRolCuenta : undefined,
        busqueda: busquedaCuenta.trim() || undefined,
      });
      setCuentas(data ?? []);
    } catch (err: any) {
      setErrorGlobal(err?.message || 'Error al cargar las cuentas bancarias.');
    } finally {
      setLoadingCuentas(false);
    }
  }, [filtroEstadoCuenta, filtroRolCuenta, busquedaCuenta]);

  useEffect(() => {
    let ignore = false;
    adminApi
      .getCuentasBancarias({
        estado: filtroEstadoCuenta !== 'todos' ? filtroEstadoCuenta : undefined,
        rol: filtroRolCuenta !== 'todos' ? filtroRolCuenta : undefined,
        busqueda: busquedaCuenta.trim() || undefined,
      })
      .then((data) => {
        if (!ignore) {
          setCuentas(data ?? []);
          setLoadingCuentas(false);
        }
      })
      .catch((err: any) => {
        if (!ignore) {
          setErrorGlobal(err?.message || 'Error al cargar las cuentas bancarias.');
          setLoadingCuentas(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [filtroEstadoCuenta, filtroRolCuenta, busquedaCuenta]);

  // Cargar Nómina Conductores
  const cargarNomina = useCallback(async () => {
    setLoadingNomina(true);
    setErrorGlobal(null);
    try {
      const data = await adminApi.getNominaConductores(periodoNomina);
      setResumenNomina(data);
    } catch (err: any) {
      setErrorGlobal(err?.message || 'Error al cargar la nómina de conductores.');
    } finally {
      setLoadingNomina(false);
    }
  }, [periodoNomina]);

  useEffect(() => {
    let ignore = false;
    if (tabActiva === 'conductores') {
      adminApi
        .getNominaConductores(periodoNomina)
        .then((data) => {
          if (!ignore) {
            setResumenNomina(data);
            setLoadingNomina(false);
          }
        })
        .catch((err: any) => {
          if (!ignore) {
            setErrorGlobal(err?.message || 'Error al cargar la nómina de conductores.');
            setLoadingNomina(false);
          }
        });
    }

    return () => {
      ignore = true;
    };
  }, [tabActiva, periodoNomina]);

  // Cargar Liquidación Lavaderos
  const cargarLavaderos = useCallback(async () => {
    setLoadingLavaderos(true);
    setErrorGlobal(null);
    try {
      const data = await adminApi.getLiquidacionLavaderos({
        desde: fechaDesde || undefined,
        hasta: fechaHasta || undefined,
      });
      setResumenLavaderos(data);
    } catch (err: any) {
      setErrorGlobal(err?.message || 'Error al consultar liquidación de lavaderos.');
    } finally {
      setLoadingLavaderos(false);
    }
  }, [fechaDesde, fechaHasta]);

  useEffect(() => {
    let ignore = false;
    if (tabActiva === 'lavaderos') {
      adminApi
        .getLiquidacionLavaderos({
          desde: fechaDesde || undefined,
          hasta: fechaHasta || undefined,
        })
        .then((data) => {
          if (!ignore) {
            setResumenLavaderos(data);
            setLoadingLavaderos(false);
          }
        })
        .catch((err: any) => {
          if (!ignore) {
            setErrorGlobal(err?.message || 'Error al consultar liquidación de lavaderos.');
            setLoadingLavaderos(false);
          }
        });
    }

    return () => {
      ignore = true;
    };
  }, [tabActiva, fechaDesde, fechaHasta]);

  // Acciones Cuentas Bancarias
  const handleAprobarCuenta = async (id: string, titular: string) => {
    setProcesandoAccionCuenta(true);
    try {
      await adminApi.aprobarCuentaBancaria(id);
      notificarExito(`Cuenta de «${titular}» aprobada con éxito.`);
      await cargarCuentas();
    } catch (err: any) {
      setErrorGlobal(err?.message || 'Error al aprobar la cuenta bancaria.');
    } finally {
      setProcesandoAccionCuenta(false);
    }
  };

  const handleRechazarCuenta = async () => {
    if (!modalRechazo || !motivoRechazo.trim()) return;
    setProcesandoAccionCuenta(true);
    try {
      await adminApi.rechazarCuentaBancaria(modalRechazo.id, motivoRechazo.trim());
      notificarExito(`Cuenta de «${modalRechazo.titularNombre}» rechazada.`);
      setModalRechazo(null);
      setMotivoRechazo('');
      await cargarCuentas();
    } catch (err: any) {
      setErrorGlobal(err?.message || 'Error al rechazar la cuenta bancaria.');
    } finally {
      setProcesandoAccionCuenta(false);
    }
  };

  const handleVerCertificado = async (cuentaId: string) => {
    try {
      const { url } = await adminApi.getCertificadoBancarioUrl(cuentaId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setErrorGlobal(err?.message || 'No se pudo abrir la certificación bancaria.');
    }
  };

  // Acciones Nómina Conductores
  const handleDispersarNomina = async () => {
    if (!refDispersarNomina.trim()) return;
    setProcesandoNomina(true);
    try {
      await adminApi.dispersarNominaConductor({
        periodo: periodoNomina,
        referencia: refDispersarNomina.trim(),
      });
      notificarExito(`Nómina del periodo ${periodoNomina} marcada como dispersada.`);
      setModalDispersarNomina(false);
      setRefDispersarNomina('');
      await cargarNomina();
    } catch (err: any) {
      setErrorGlobal(err?.message || 'Error al registrar dispersión de nómina.');
    } finally {
      setProcesandoNomina(false);
    }
  };

  // Acciones Liquidación Lavaderos
  const handleDispersarLavadero = async () => {
    if (!modalDispersarLavadero || !refDispersarLavadero.trim()) return;
    setProcesandoLavadero(true);
    try {
      await adminApi.dispersarLiquidacionLavadero({
        lavaderoId: modalDispersarLavadero.lavaderoId,
        referencia: refDispersarLavadero.trim(),
      });
      notificarExito(`Liquidación enviada a «${modalDispersarLavadero.nombre}».`);
      setModalDispersarLavadero(null);
      setRefDispersarLavadero('');
      await cargarLavaderos();
    } catch (err: any) {
      setErrorGlobal(err?.message || 'Error al liquidar lavadero.');
    } finally {
      setProcesandoLavadero(false);
    }
  };

  // Exportar Archivo Plano / CSV de Nómina
  const sanitizarCsv = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return '""';
    let str = String(val).replace(/"/g, '""');
    if (/^[=+\-@]/.test(str)) str = `'${str}`;
    return `"${str}"`;
  };

  const exportarCsvNomina = () => {
    if (!resumenNomina?.items.length) return;
    const encabezados = ['Conductor', 'Cédula', 'Banco', 'Tipo Cuenta', 'Número Cuenta', 'Salario Base', 'Total Neto', 'Estado', 'Referencia'];
    const filas = resumenNomina.items.map((i) => [
      sanitizarCsv(i.nombreCompleto),
      sanitizarCsv(i.cedula),
      sanitizarCsv(i.banco),
      sanitizarCsv(i.tipoCuenta),
      sanitizarCsv(i.numeroCuenta),
      i.salarioBase,
      i.totalNeto,
      sanitizarCsv(i.estadoNomina),
      sanitizarCsv(i.comprobanteReferencia || ''),
    ]);

    const csvContent = '\uFEFFsep=,\r\n' + [encabezados.join(','), ...filas.map((e) => e.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Nomina_Conductores_${periodoNomina}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Exportar Archivo Plano / CSV de Lavaderos
  const exportarCsvLavaderos = () => {
    if (!resumenLavaderos?.items.length) return;
    const encabezados = ['Lavadero', 'NIT', 'Banco', 'Tipo Cuenta', 'Número Cuenta', 'Servicios Atendidos', 'Monto Pendiente', 'Monto Liquidado'];
    const filas = resumenLavaderos.items.map((i) => [
      sanitizarCsv(i.nombre),
      sanitizarCsv(i.nit || ''),
      sanitizarCsv(i.banco),
      sanitizarCsv(i.tipoCuenta),
      sanitizarCsv(i.numeroCuenta),
      i.totalServiciosAtendidos,
      i.montoPendiente,
      i.montoLiquidado,
    ]);

    const csvContent = '\uFEFFsep=,\r\n' + [encabezados.join(','), ...filas.map((e) => e.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Liquidacion_Lavaderos_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', paddingBottom: '60px' }}>
      {/* Encabezado Principal */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'var(--primary-subtle, rgba(37,99,235,0.1))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Landmark size={22} color="var(--primary)" />
            </div>
            <div>
              <h1 style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px', margin: 0 }}>
                Nómina, Cuentas y Dispersiones
              </h1>
              <p style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '2px', margin: 0 }}>
                Supervisión bancaria, nómina mensual de conductores y liquidación por servicios a lavaderos aliados (HU41)
              </p>
            </div>
          </div>
        </div>

        <Link
          to="/devoluciones"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px 14px',
            borderRadius: '8px',
            background: 'var(--card-bg, #fff)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-main, #0f172a)',
            fontSize: '13px',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          <RotateCcw size={15} color="var(--primary)" />
          <span>Devoluciones por Cancelación (HU42)</span>
        </Link>
      </div>

      {/* Alertas y Mensajes */}
      {mensajeExito && (
        <div style={{ background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 500 }}>
          <CheckCircle2 size={18} />
          <span>{mensajeExito}</span>
        </div>
      )}

      {errorGlobal && (
        <div style={{ background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 500 }}>
          <AlertCircle size={18} />
          <span>{errorGlobal}</span>
        </div>
      )}

      {/* Pestañas de Navegación del Módulo */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-color)', marginBottom: '24px', overflowX: 'auto', paddingBottom: '2px' }}>
        <button
          onClick={() => setTabActiva('bancos')}
          style={{
            padding: '10px 18px',
            fontSize: '14px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: 'transparent',
            borderBottom: tabActiva === 'bancos' ? '3px solid var(--primary)' : '3px solid transparent',
            color: tabActiva === 'bancos' ? 'var(--primary)' : 'var(--text-sub)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <ShieldCheck size={16} />
          <span>Auditoría de Cuentas Bancarias</span>
        </button>

        <button
          onClick={() => setTabActiva('conductores')}
          style={{
            padding: '10px 18px',
            fontSize: '14px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: 'transparent',
            borderBottom: tabActiva === 'conductores' ? '3px solid var(--primary)' : '3px solid transparent',
            color: tabActiva === 'conductores' ? 'var(--primary)' : 'var(--text-sub)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Users size={16} />
          <span>Nómina Mensual Conductores</span>
        </button>

        <button
          onClick={() => setTabActiva('lavaderos')}
          style={{
            padding: '10px 18px',
            fontSize: '14px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: 'transparent',
            borderBottom: tabActiva === 'lavaderos' ? '3px solid var(--primary)' : '3px solid transparent',
            color: tabActiva === 'lavaderos' ? 'var(--primary)' : 'var(--text-sub)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Building2 size={16} />
          <span>Liquidación Lavaderos (Por Lavada)</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: AUDITORÍA DE CUENTAS BANCARIAS */}
      {/* ========================================================================= */}
      {tabActiva === 'bancos' && (
        <div>
          {/* Filtros */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <select
                className="input-field"
                value={filtroEstadoCuenta}
                onChange={(e) => setFiltroEstadoCuenta(e.target.value)}
                style={{ padding: '8px 12px', fontSize: '13px' }}
              >
                <option value="todos">Todos los Estados</option>
                <option value="pendiente">Pendientes de Aprobación</option>
                <option value="aprobado">Aprobadas</option>
                <option value="rechazado">Rechazadas</option>
              </select>

              <select
                className="input-field"
                value={filtroRolCuenta}
                onChange={(e) => setFiltroRolCuenta(e.target.value)}
                style={{ padding: '8px 12px', fontSize: '13px' }}
              >
                <option value="todos">Todos los Roles</option>
                <option value="conductor">Conductores</option>
                <option value="lavadero">Lavaderos Aliados</option>
              </select>
            </div>

            <div style={{ position: 'relative', minWidth: '240px' }}>
              <input
                type="text"
                placeholder="Buscar por titular, doc, banco..."
                className="input-field"
                style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: '13px' }}
                value={busquedaCuenta}
                onChange={(e) => setBusquedaCuenta(e.target.value)}
              />
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-sub)' }} />
            </div>
          </div>

          {/* Listado de Cuentas */}
          {loadingCuentas ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-sub)' }}>Cargando cuentas bancarias...</div>
          ) : cuentas.length === 0 ? (
            <div style={{ padding: '40px', textAlign: 'center', background: 'var(--card-bg, #fff)', borderRadius: '12px', border: '1px solid var(--border-color)', color: 'var(--text-sub)' }}>
              No se encontraron cuentas bancarias con los filtros seleccionados.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {cuentas.map((c) => (
                <div
                  key={c.id}
                  style={{
                    background: 'var(--card-bg, #fff)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '12px',
                    padding: '16px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '16px',
                  }}
                >
                  <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                    <div
                      style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '10px',
                        background: c.rol === 'conductor' ? 'rgba(37,99,235,0.1)' : 'rgba(16,185,129,0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: c.rol === 'conductor' ? 'var(--primary)' : '#10b981',
                      }}
                    >
                      {c.rol === 'conductor' ? <Users size={20} /> : <Building2 size={20} />}
                    </div>

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontSize: '15px' }}>{c.titularNombre}</strong>
                        <span style={{ fontSize: '11px', textTransform: 'uppercase', padding: '2px 8px', borderRadius: '4px', background: 'var(--bg-subtle, #f1f5f9)', color: 'var(--text-sub)', fontWeight: 700 }}>
                          {c.rol}
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '12px',
                            background:
                              c.estadoVerificacion === 'aprobado'
                                ? '#ecfdf5'
                                : c.estadoVerificacion === 'rechazado'
                                ? '#fef2f2'
                                : '#fffbeb',
                            color:
                              c.estadoVerificacion === 'aprobado'
                                ? '#065f46'
                                : c.estadoVerificacion === 'rechazado'
                                ? '#991b1b'
                                : '#92400e',
                          }}
                        >
                          {c.estadoVerificacion === 'aprobado' ? 'Aprobada' : c.estadoVerificacion === 'rechazado' ? 'Rechazada' : 'Pendiente'}
                        </span>
                      </div>

                      <div style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '4px' }}>
                        <span>{c.tipoDocumento} {c.numeroDocumento}</span>
                        <span style={{ margin: '0 8px' }}>·</span>
                        <span>{c.banco} ({c.tipoCuenta})</span>
                        <span style={{ margin: '0 8px' }}>·</span>
                        <span>Cuenta: <strong>{c.numeroCuenta}</strong></span>
                        <button
                          onClick={() => copiarTexto(`cta-${c.id}`, c.numeroCuenta)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px 4px', marginLeft: '4px', verticalAlign: 'middle' }}
                          title="Copiar número de cuenta"
                        >
                          {copiadoCampo === `cta-${c.id}` ? <Check size={14} color="#10b981" /> : <Copy size={14} color="var(--text-sub)" />}
                        </button>
                      </div>

                      {c.motivoRechazo && (
                        <div style={{ fontSize: '12px', color: '#dc2626', marginTop: '4px' }}>
                          Motivo rechazo: {c.motivoRechazo}
                        </div>
                      )}

                      {c.verificadoAt && (
                        <div style={{ fontSize: '11px', color: 'var(--text-sub)', marginTop: '2px' }}>
                          Verificado el: {new Date(c.verificadoAt).toLocaleDateString('es-CO')}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    {c.tieneCertificacion ? (
                      <button
                        onClick={() => handleVerCertificado(c.id)}
                        className="btn btn-secondary"
                        style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                      >
                        <FileText size={14} />
                        <span>Ver Certificado PDF</span>
                      </button>
                    ) : (
                      <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontStyle: 'italic' }}>Sin certificado adjunto</span>
                    )}

                    {c.estadoVerificacion !== 'aprobado' && (
                      <button
                        onClick={() => handleAprobarCuenta(c.id, c.titularNombre)}
                        disabled={procesandoAccionCuenta}
                        className="btn btn-primary"
                        style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                      >
                        <CheckCircle2 size={14} />
                        <span>Aprobar</span>
                      </button>
                    )}

                    {c.estadoVerificacion !== 'rechazado' && (
                      <button
                        onClick={() => {
                          setModalRechazo(c);
                          setMotivoRechazo('');
                        }}
                        disabled={procesandoAccionCuenta}
                        style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: '1px solid #fecaca', color: '#dc2626', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer' }}
                      >
                        <XCircle size={14} />
                        <span>Rechazar</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: NÓMINA MENSUAL DE CONDUCTORES */}
      {/* ========================================================================= */}
      {tabActiva === 'conductores' && (
        <div>
          {/* Barra Superior con Selector de Periodo y Exportación */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-sub)' }}>Mes de Nómina:</label>
              <input
                type="month"
                className="input-field"
                value={periodoNomina}
                onChange={(e) => setPeriodoNomina(e.target.value)}
                style={{ padding: '6px 12px', fontSize: '13px' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={exportarCsvNomina}
                className="btn btn-secondary"
                disabled={!resumenNomina?.items.length}
                style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <FileSpreadsheet size={16} />
                <span>Exportar CSV Nómina</span>
              </button>

              <button
                onClick={() => setModalDispersarNomina(true)}
                className="btn btn-primary"
                disabled={!resumenNomina || resumenNomina.totalDispersar <= 0}
                style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Send size={16} />
                <span>Dispersar Nómina del Mes</span>
              </button>
            </div>
          </div>

          {/* Tarjetas KPI */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
            <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Total por Dispersar</span>
              <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>
                ${(resumenNomina?.totalDispersar ?? 0).toLocaleString('es-CO')} COP
              </div>
            </div>

            <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Total Dispersado (Pagado)</span>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                ${(resumenNomina?.totalDispersado ?? 0).toLocaleString('es-CO')} COP
              </div>
            </div>

            <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Conductores con Cuenta Aprobada</span>
              <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                {resumenNomina?.conductoresConCuentaAprobada ?? 0} / {resumenNomina?.totalConductores ?? 0}
              </div>
            </div>
          </div>

          {/* Tabla de Nómina */}
          {loadingNomina ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-sub)' }}>Cargando nómina mensual...</div>
          ) : !resumenNomina?.items.length ? (
            <div style={{ padding: '40px', textAlign: 'center', background: 'var(--card-bg, #fff)', borderRadius: '12px', border: '1px solid var(--border-color)', color: 'var(--text-sub)' }}>
              No hay conductores registrados para este periodo.
            </div>
          ) : (
            <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: '12px', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-subtle, #f8fafc)', borderBottom: '1px solid var(--border-color)', color: 'var(--text-sub)', fontWeight: 700 }}>
                    <th style={{ padding: '12px 16px' }}>Conductor</th>
                    <th style={{ padding: '12px 16px' }}>Cédula</th>
                    <th style={{ padding: '12px 16px' }}>Cuenta Bancaria</th>
                    <th style={{ padding: '12px 16px' }}>Salario Mensual</th>
                    <th style={{ padding: '12px 16px' }}>Total Neto</th>
                    <th style={{ padding: '12px 16px' }}>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {resumenNomina.items.map((i) => (
                    <tr key={i.conductorId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '12px 16px', fontWeight: 600 }}>{i.nombreCompleto}</td>
                      <td style={{ padding: '12px 16px', color: 'var(--text-sub)' }}>{i.cedula}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <div>{i.banco} ({i.tipoCuenta})</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-sub)' }}>
                          {i.numeroCuenta}
                          <button
                            onClick={() => copiarTexto(`cta-nom-${i.conductorId}`, i.numeroCuenta)}
                            style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '0 4px' }}
                            title="Copiar"
                          >
                            {copiadoCampo === `cta-nom-${i.conductorId}` ? <Check size={12} color="#10b981" /> : <Copy size={12} color="var(--text-sub)" />}
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: '12px 16px' }}>${i.salarioBase.toLocaleString('es-CO')}</td>
                      <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--primary)' }}>${i.totalNeto.toLocaleString('es-CO')}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '12px',
                            background: i.estadoNomina === 'pagado' ? '#ecfdf5' : '#fffbeb',
                            color: i.estadoNomina === 'pagado' ? '#065f46' : '#92400e',
                          }}
                        >
                          {i.estadoNomina === 'pagado' ? 'Dispersado' : 'Pendiente'}
                        </span>
                        {i.comprobanteReferencia && (
                          <div style={{ fontSize: '10px', color: 'var(--text-sub)', marginTop: '2px' }}>
                            Ref: {i.comprobanteReferencia}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: LIQUIDACIÓN POR SERVICIOS A LAVADEROS */}
      {/* ========================================================================= */}
      {tabActiva === 'lavaderos' && (
        <div>
          {/* Filtros de Rango de Fechas */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', color: 'var(--text-sub)', fontWeight: 600 }}>Rango de Servicios:</span>
              <input
                type="date"
                className="input-field"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                style={{ padding: '6px 10px', fontSize: '13px' }}
              />
              <span style={{ fontSize: '13px', color: 'var(--text-sub)' }}>hasta</span>
              <input
                type="date"
                className="input-field"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                style={{ padding: '6px 10px', fontSize: '13px' }}
              />
            </div>

            <button
              onClick={exportarCsvLavaderos}
              className="btn btn-secondary"
              disabled={!resumenLavaderos?.items.length}
              style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <FileSpreadsheet size={16} />
              <span>Exportar CSV Liquidación</span>
            </button>
          </div>

          {/* Tarjetas KPI */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
            <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Total Pendiente por Liquidar</span>
              <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>
                ${(resumenLavaderos?.granTotalPendiente ?? 0).toLocaleString('es-CO')} COP
              </div>
            </div>

            <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Total Liquidado Histórico</span>
              <div style={{ fontSize: '22px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                ${(resumenLavaderos?.granTotalLiquidado ?? 0).toLocaleString('es-CO')} COP
              </div>
            </div>

            <div style={{ background: 'var(--card-bg, #fff)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '16px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-sub)', fontWeight: 600 }}>Lavaderos Aliados Registrados</span>
              <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                {resumenLavaderos?.totalLavaderos ?? 0}
              </div>
            </div>
          </div>

          {/* Listado de Lavaderos */}
          {loadingLavaderos ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-sub)' }}>Cargando liquidación por lavada...</div>
          ) : !resumenLavaderos?.items.length ? (
            <div style={{ padding: '40px', textAlign: 'center', background: 'var(--card-bg, #fff)', borderRadius: '12px', border: '1px solid var(--border-color)', color: 'var(--text-sub)' }}>
              No se encontraron registros de lavaderos.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {resumenLavaderos.items.map((l) => (
                <div
                  key={l.lavaderoId}
                  style={{
                    background: 'var(--card-bg, #fff)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '12px',
                    padding: '16px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '16px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ fontSize: '15px' }}>{l.nombre}</strong>
                      <span style={{ fontSize: '12px', color: 'var(--text-sub)' }}>NIT: {l.nit || 'Sin registrar'}</span>
                    </div>

                    <div style={{ fontSize: '13px', color: 'var(--text-sub)', marginTop: '4px' }}>
                      <span>Servicios atendidos: <strong>{l.totalServiciosAtendidos}</strong></span>
                      <span style={{ margin: '0 8px' }}>·</span>
                      <span>Cuenta: {l.banco} ({l.tipoCuenta}) <strong>{l.numeroCuenta}</strong></span>
                      <button
                        onClick={() => copiarTexto(`cta-lav-${l.lavaderoId}`, l.numeroCuenta)}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '0 4px' }}
                        title="Copiar"
                      >
                        {copiadoCampo === `cta-lav-${l.lavaderoId}` ? <Check size={12} color="#10b981" /> : <Copy size={12} color="var(--text-sub)" />}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: '11px', color: 'var(--text-sub)', display: 'block' }}>Saldo Pendiente:</span>
                      <strong style={{ fontSize: '16px', color: l.montoPendiente > 0 ? 'var(--primary)' : 'var(--text-sub)' }}>
                        ${l.montoPendiente.toLocaleString('es-CO')} COP
                      </strong>
                    </div>

                    <button
                      onClick={() => {
                        setModalDispersarLavadero(l);
                        setRefDispersarLavadero('');
                      }}
                      className="btn btn-primary"
                      disabled={l.montoPendiente <= 0}
                      style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Send size={14} />
                      <span>Liquidar Lavadero</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: RECHAZAR CUENTA BANCARIA */}
      {/* ========================================================================= */}
      {modalRechazo && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ background: 'var(--card-bg, #fff)', borderRadius: '14px', maxWidth: '480px', width: '100%', padding: '24px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px' }}>Rechazar Cuenta Bancaria</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-sub)', margin: '0 0 16px' }}>
              Indica la razón por la cual se rechaza la cuenta de <strong>{modalRechazo.titularNombre}</strong> ({modalRechazo.banco}).
            </p>

            <textarea
              className="input-field"
              rows={3}
              placeholder="Ej: El certificado no coincide con el número de cédula, documento ilegible..."
              value={motivoRechazo}
              onChange={(e) => setMotivoRechazo(e.target.value)}
              style={{ width: '100%', padding: '10px', fontSize: '13px', marginBottom: '20px' }}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setModalRechazo(null)}
                className="btn btn-secondary"
                disabled={procesandoAccionCuenta}
              >
                Cancelar
              </button>
              <button
                onClick={handleRechazarCuenta}
                className="btn btn-primary"
                disabled={procesandoAccionCuenta || !motivoRechazo.trim()}
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
              >
                {procesandoAccionCuenta ? 'Rechazando...' : 'Confirmar Rechazo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: DISPERSAR NÓMINA CONDUCTORES */}
      {/* ========================================================================= */}
      {modalDispersarNomina && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ background: 'var(--card-bg, #fff)', borderRadius: '14px', maxWidth: '480px', width: '100%', padding: '24px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px' }}>Dispersar Nómina — Periodo {periodoNomina}</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-sub)', margin: '0 0 16px' }}>
              Monto total a dispersar: <strong>${(resumenNomina?.totalDispersar ?? 0).toLocaleString('es-CO')} COP</strong> a los conductores activos con cuenta verificada.
            </p>

            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Número de Referencia o Comprobante Empresarial *</label>
            <input
              type="text"
              className="input-field"
              placeholder="Ej: DISP-NOM-202611-001"
              value={refDispersarNomina}
              onChange={(e) => setRefDispersarNomina(e.target.value)}
              style={{ width: '100%', padding: '10px', fontSize: '13px', marginBottom: '20px' }}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setModalDispersarNomina(false)}
                className="btn btn-secondary"
                disabled={procesandoNomina}
              >
                Cancelar
              </button>
              <button
                onClick={handleDispersarNomina}
                className="btn btn-primary"
                disabled={procesandoNomina || !refDispersarNomina.trim()}
              >
                {procesandoNomina ? 'Registrando...' : 'Confirmar Dispersión'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: DISPERSAR LAVADERO */}
      {/* ========================================================================= */}
      {modalDispersarLavadero && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ background: 'var(--card-bg, #fff)', borderRadius: '14px', maxWidth: '480px', width: '100%', padding: '24px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px' }}>Liquidar Lavadero</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-sub)', margin: '0 0 16px' }}>
              Establecimiento: <strong>{modalDispersarLavadero.nombre}</strong><br />
              Total a transferir: <strong style={{ color: 'var(--primary)' }}>${modalDispersarLavadero.montoPendiente.toLocaleString('es-CO')} COP</strong><br />
              Cuenta: {modalDispersarLavadero.banco} ({modalDispersarLavadero.tipoCuenta}) <strong>{modalDispersarLavadero.numeroCuenta}</strong>
            </p>

            <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '6px' }}>Número de Comprobante / Transferencia Bancaria *</label>
            <input
              type="text"
              className="input-field"
              placeholder="Ej: TRANSF-893452"
              value={refDispersarLavadero}
              onChange={(e) => setRefDispersarLavadero(e.target.value)}
              style={{ width: '100%', padding: '10px', fontSize: '13px', marginBottom: '20px' }}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setModalDispersarLavadero(null)}
                className="btn btn-secondary"
                disabled={procesandoLavadero}
              >
                Cancelar
              </button>
              <button
                onClick={handleDispersarLavadero}
                className="btn btn-primary"
                disabled={procesandoLavadero || !refDispersarLavadero.trim()}
              >
                {procesandoLavadero ? 'Liquidando...' : 'Confirmar Liquidación'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
