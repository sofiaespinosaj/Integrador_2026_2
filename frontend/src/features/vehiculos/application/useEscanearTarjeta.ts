import { useState, useCallback, useRef, useEffect } from 'react';
import { mensajeDeError } from '@/core/api/client';
import type { DatosTarjetaPropiedad, DatosRuntExtraidos } from '../domain/tipos';
import {
  procesarTarjeta,
  confirmarVehiculo,
  actualizarVehiculo,
  iniciarConsultaRunt,
  consultarEstadoRunt,
  cancelarConsultaRunt,
} from '../infrastructure/vehiculosApi';

type EstadoEscaneo = 'idle' | 'procesando' | 'confirmando' | 'exito' | 'error';
type EstadoRunt = 'idle' | 'Pendiente' | 'Procesando' | 'Procesado' | 'Error';

interface UseEscanearTarjetaResult {
  estado:        EstadoEscaneo;
  datos:         DatosTarjetaPropiedad | null;
  alertas:       string[];
  mensajeError:  string | null;
  /** Estado de la consulta en segundo plano al RUNT */
  runtJobId:     string | null;
  runtEstado:    EstadoRunt;
  runtDatos:     DatosRuntExtraidos | null;
  runtError:     string | null;
  /** Procesa la imagen con OCR y guarda los datos extraídos en `datos`. */
  escanear:      (uri: string, lado?: 'frente' | 'reverso') => Promise<DatosTarjetaPropiedad | null>;
  /** Espera activamente a que termine la consulta al RUNT (ideal tras capturar el reverso). */
  esperarResultadoRunt: (jobId?: string) => Promise<import('../domain/tipos').RuntStatusResponse | null>;
  /** Limpia los datos extraídos (útil si hay error en RUNT para no dejar campos llenos). */
  limpiarDatos:  () => void;
  /** Combina los datos del frente, reverso y RUNT en un único resultado completo. */
  combinarDatos: (
    datosFrente: DatosTarjetaPropiedad,
    datosReverso: DatosTarjetaPropiedad,
    alertasReverso?: string[],
    datosRunt?: DatosRuntExtraidos | null
  ) => DatosTarjetaPropiedad;
  /** Confirma y persiste o actualiza el vehículo en la BD (solo lectura — sin edición). */
  confirmar:     (vehiculoId?: string) => Promise<boolean>;
  /** Descarta el resultado y vuelve al estado inicial para re-escanear. */
  reiniciar:     () => void;
}

/**
 * Hook que encapsula el ciclo de vida completo del escaneo de
 * Tarjeta de Propiedad (HU03):
 *   1. Captura de imagen → OCR → datos de solo lectura.
 *   2. Al leer el frente (placa + cédula), dispara la consulta al RUNT
 *      en segundo plano ("por debajo") y sondea el estado de forma transparente.
 *   3. Al leer el reverso, permite esperar el resultado del RUNT con pantalla de carga.
 *   4. Si hay inconsistencia o error de captcha, no deja los campos llenos y permite re-escanear.
 *   5. Confirmación → persistencia en BD.
 */
export function useEscanearTarjeta(): UseEscanearTarjetaResult {
  const [estado, setEstado]       = useState<EstadoEscaneo>('idle');
  const [datos, setDatos]         = useState<DatosTarjetaPropiedad | null>(null);
  const [alertas, setAlertas]     = useState<string[]>([]);
  const [mensajeError, setError]  = useState<string | null>(null);

  // Estados del microservicio RUNT (por debajo del flujo del usuario)
  const [runtJobId, setRuntJobId]   = useState<string | null>(null);
  const [runtEstado, setRuntEstado] = useState<EstadoRunt>('idle');
  const [runtDatos, setRuntDatos]   = useState<DatosRuntExtraidos | null>(null);
  const [runtError, setRuntError]   = useState<string | null>(null);

  const runtPollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const runtJobIdRef   = useRef<string | null>(null);

  // Limpiar intervalo de sondeo y cancelar trabajo RUNT al desmontar la pantalla
  useEffect(() => {
    return () => {
      if (runtPollingRef.current) {
        clearInterval(runtPollingRef.current);
        runtPollingRef.current = null;
      }
      if (runtJobIdRef.current) {
        cancelarConsultaRunt(runtJobIdRef.current).catch(() => {});
        runtJobIdRef.current = null;
      }
    };
  }, []);

  /**
   * Inicia el sondeo en segundo plano del microservicio RUNT cada 2.5s
   * sin interferir con la navegación ni la cámara del usuario.
   */
  const iniciarMonitoreoRunt = useCallback((jobId: string) => {
    if (runtPollingRef.current) {
      clearInterval(runtPollingRef.current);
    }

    runtJobIdRef.current = jobId;
    setRuntJobId(jobId);
    setRuntEstado('Pendiente');

    runtPollingRef.current = setInterval(async () => {
      try {
        const resp = await consultarEstadoRunt(jobId);
        setRuntEstado(resp.estado);

        if (resp.estado === 'Procesado') {
          if (runtPollingRef.current) clearInterval(runtPollingRef.current);
          runtPollingRef.current = null;
          setRuntDatos(resp.resultado ?? null);
          if (resp.error) {
            setRuntError(resp.error);
          }
        } else if (resp.estado === 'Error') {
          if (runtPollingRef.current) clearInterval(runtPollingRef.current);
          runtPollingRef.current = null;
          setRuntError(resp.error || 'Error durante la consulta al RUNT');
        }
      } catch (err) {
        // Silencioso para no bloquear al usuario
        console.warn('[RUNT Background Polling Error]', err);
      }
    }, 2500);
  }, []);

  /**
   * Espera activamente a que finalice la consulta al RUNT (hasta 50s máx).
   * Se utiliza cuando el usuario captura el reverso para mostrar la pantalla
   * de "Validando información" hasta obtener respuesta oficial.
   */
  const esperarResultadoRunt = useCallback(async (jobIdToWait?: string): Promise<import('../domain/tipos').RuntStatusResponse | null> => {
    const targetJobId = jobIdToWait || runtJobIdRef.current || runtJobId;
    if (!targetJobId) {
      return null;
    }

    // Detener intervalo de fondo para no duplicar peticiones
    if (runtPollingRef.current) {
      clearInterval(runtPollingRef.current);
      runtPollingRef.current = null;
    }

    const maxWaitMs = 50000;
    const intervalMs = 2000;
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitMs) {
      try {
        const resp = await consultarEstadoRunt(targetJobId);
        setRuntEstado(resp.estado);

        if (resp.estado === 'Procesado') {
          setRuntDatos(resp.resultado ?? null);
          if (resp.error) setRuntError(resp.error);
          return resp;
        }

        if (resp.estado === 'Error') {
          setRuntError(resp.error || 'Error durante la consulta al RUNT');
          return resp;
        }
      } catch (err) {
        console.warn('[esperarResultadoRunt] Consulta temporal falló:', err);
      }

      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    // Si venció el tiempo de espera
    const timeoutResp: import('../domain/tipos').RuntStatusResponse = {
      jobId: targetJobId,
      estado: 'Error',
      placa: '',
      cedula: '',
      resultado: null,
      error: 'Se agotó el tiempo de espera al consultar el RUNT. Por favor intenta nuevamente.',
      createdAt: '',
      updatedAt: '',
    };
    setRuntEstado('Error');
    setRuntError(timeoutResp.error ?? null);
    return timeoutResp;
  }, [runtJobId]);

  const limpiarDatos = useCallback(() => {
    if (runtPollingRef.current) {
      clearInterval(runtPollingRef.current);
      runtPollingRef.current = null;
    }
    if (runtJobIdRef.current) {
      cancelarConsultaRunt(runtJobIdRef.current).catch(() => {});
      runtJobIdRef.current = null;
    }
    setDatos(null);
    setAlertas([]);
    setError(null);
  }, []);

  const escanear = useCallback(async (uri: string, lado?: 'frente' | 'reverso'): Promise<DatosTarjetaPropiedad | null> => {
    setEstado('procesando');
    setDatos(null);
    setAlertas([]);
    setError(null);

    try {
      const resultado = await procesarTarjeta(uri, lado);

      if (resultado.success && resultado.datos) {
        if (lado === 'frente' || !lado) {
          setDatos(resultado.datos);
          setAlertas(resultado.alertas ?? []);
          setEstado('idle');

          // Conexión por debajo al RUNT al capturar el frente
          if (resultado.runtJobId) {
            runtJobIdRef.current = resultado.runtJobId;
            iniciarMonitoreoRunt(resultado.runtJobId);
          } else if (resultado.datos.placa && resultado.datos.cedulaPropietario) {
            // Si el backend no lo disparó automáticamente, el cliente lo arranca por debajo
            iniciarConsultaRunt(resultado.datos.placa, resultado.datos.cedulaPropietario)
              .then((job) => {
                runtJobIdRef.current = job.jobId;
                iniciarMonitoreoRunt(job.jobId);
              })
              .catch((err) => console.warn('No se pudo iniciar RUNT por debajo:', err));
          }
        } else {
          // Lado reverso: NO llamamos a setDatos para que la pantalla de confirmación
          // NO se muestre antes de validar con el RUNT.
          setAlertas((prev) => Array.from(new Set([...prev, ...(resultado.alertas ?? [])])));
          setEstado('idle');
        }

        return resultado.datos;
      }

      // El servidor respondió OK pero la imagen era ilegible
      setError(resultado.message || 'No se pudo leer la tarjeta. Intenta de nuevo.');
      setEstado('error');
      return null;
    } catch (e) {
      setError(mensajeDeError(e));
      setEstado('error');
      return null;
    }
  }, [iniciarMonitoreoRunt]);

  const confirmar = useCallback(async (vehiculoId?: string): Promise<boolean> => {
    if (!datos) return false;
    setEstado('confirmando');
    setError(null);

    try {
      if (vehiculoId) {
        await actualizarVehiculo(vehiculoId, datos);
      } else {
        await confirmarVehiculo(datos);
      }
      setEstado('exito');
      return true;
    } catch (e) {
      setError(mensajeDeError(e));
      setEstado('error');
      return false;
    }
  }, [datos]);

  const combinarDatos = useCallback(
    (
      datosFrente: DatosTarjetaPropiedad,
      datosReverso: DatosTarjetaPropiedad,
      alertasReverso: string[] = [],
      datosRunt?: DatosRuntExtraidos | null
    ): DatosTarjetaPropiedad => {
      // 1. Regla de negocio: VIN y Chasis son el mismo identificador unificado
      const vinChasisRunt = datosRunt?.informacion_general?.numero_vin || datosRunt?.informacion_general?.numero_chasis;
      const vinChasisOcr = datosReverso.vin || datosFrente.vin || datosReverso.chasis || datosFrente.chasis;
      const vinChasisUnificado = vinChasisRunt || vinChasisOcr || null;

      // 2. Conciliación estricta: RUNT prevalece ante discrepancias o campos vacíos del OCR
      const combinados: DatosTarjetaPropiedad = {
        placa:
          datosRunt?.vehiculo?.placa ||
          datosRunt?.placa ||
          datosFrente.placa ||
          datosReverso.placa ||
          '',

        marca:
          datosRunt?.informacion_general?.marca ||
          datosFrente.marca ||
          datosReverso.marca ||
          null,

        linea:
          datosRunt?.informacion_general?.linea ||
          datosFrente.linea ||
          datosReverso.linea ||
          null,

        modelo:
          (datosRunt?.informacion_general?.modelo
            ? parseInt(String(datosRunt.informacion_general.modelo), 10)
            : null) ??
          datosFrente.modelo ??
          datosReverso.modelo ??
          null,

        color:
          datosRunt?.informacion_general?.color ||
          datosFrente.color ||
          datosReverso.color ||
          null,

        claseVehiculo:
          datosRunt?.vehiculo?.clase_vehiculo ||
          datosFrente.claseVehiculo ||
          datosReverso.claseVehiculo ||
          null,

        tipoCarroceria:
          datosRunt?.informacion_general?.tipo_carroceria ||
          datosFrente.tipoCarroceria ||
          datosReverso.tipoCarroceria ||
          null,

        combustible:
          datosRunt?.informacion_general?.tipo_combustible ||
          datosFrente.combustible ||
          datosReverso.combustible ||
          null,

        servicio:
          datosRunt?.vehiculo?.tipo_servicio ||
          datosFrente.servicio ||
          datosReverso.servicio ||
          null,

        cilindraje:
          datosRunt?.informacion_general?.cilindraje ||
          datosFrente.cilindraje ||
          datosReverso.cilindraje ||
          null,

        capacidadCarga:
          datosRunt?.datos_tecnicos?.capacidad_carga ||
          datosFrente.capacidadCarga ||
          datosReverso.capacidadCarga ||
          null,

        numeroEjes:
          (datosRunt?.datos_tecnicos?.numero_ejes
            ? parseInt(String(datosRunt.datos_tecnicos.numero_ejes), 10)
            : null) ??
          datosFrente.numeroEjes ??
          datosReverso.numeroEjes ??
          null,

        vin: vinChasisUnificado,
        chasis: vinChasisUnificado,

        numeroMotor:
          datosRunt?.informacion_general?.numero_motor ||
          datosReverso.numeroMotor ||
          datosFrente.numeroMotor ||
          null,

        licenciaTransito:
          datosRunt?.vehiculo?.nro_licencia_transito ||
          datosReverso.licenciaTransito ||
          datosFrente.licenciaTransito ||
          null,

        fechaMatricula:
          datosRunt?.informacion_general?.fecha_matricula_inicial ||
          datosReverso.fechaMatricula ||
          datosFrente.fechaMatricula ||
          null,

        autoridadTransito:
          datosRunt?.informacion_general?.autoridad_transito ||
          datosReverso.autoridadTransito ||
          datosFrente.autoridadTransito ||
          null,

        puertas:
          (datosRunt?.informacion_general?.puertas
            ? parseInt(String(datosRunt.informacion_general.puertas), 10)
            : null) ??
          datosReverso.puertas ??
          datosFrente.puertas ??
          null,

        // Campos complementarios del documento físico
        cedulaPropietario:
          datosReverso.cedulaPropietario ||
          datosFrente.cedulaPropietario ||
          datosRunt?.cedula ||
          null,

        propietarioNombres:
          datosReverso.propietarioNombres ||
          datosFrente.propietarioNombres ||
          null,

        fechaExpedicion:
          datosReverso.fechaExpedicion ||
          datosFrente.fechaExpedicion ||
          null,

        declaracionImportacion:
          datosReverso.declaracionImportacion ||
          datosFrente.declaracionImportacion ||
          null,

        // Información completa de póliza SOAT y revisión técnico-mecánica extraídas del RUNT
        soatInfo: datosRunt?.soat ?? null,
        rtmInfo:  datosRunt?.rtm ?? null,

        confianzaGeneral:
          datosReverso.confianzaGeneral && datosFrente.confianzaGeneral
            ? (datosReverso.confianzaGeneral + datosFrente.confianzaGeneral) / 2
            : (datosReverso.confianzaGeneral ?? datosFrente.confianzaGeneral ?? null),
      };

      setDatos(combinados);
      setAlertas((prev) => Array.from(new Set([...prev, ...alertasReverso])));
      setEstado('idle');
      return combinados;
    },
    []
  );

  const reiniciar = useCallback(() => {
    if (runtPollingRef.current) {
      clearInterval(runtPollingRef.current);
      runtPollingRef.current = null;
    }
    if (runtJobIdRef.current) {
      cancelarConsultaRunt(runtJobIdRef.current).catch(() => {});
      runtJobIdRef.current = null;
    }
    setEstado('idle');
    setDatos(null);
    setAlertas([]);
    setError(null);
    setRuntJobId(null);
    setRuntEstado('idle');
    setRuntDatos(null);
    setRuntError(null);
  }, []);

  return {
    estado,
    datos,
    alertas,
    mensajeError,
    runtJobId,
    runtEstado,
    runtDatos,
    runtError,
    escanear,
    esperarResultadoRunt,
    limpiarDatos,
    combinarDatos,
    confirmar,
    reiniciar,
  };
}
