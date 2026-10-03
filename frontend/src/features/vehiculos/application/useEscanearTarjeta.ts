import { useState, useCallback } from 'react';
import { mensajeDeError } from '@/core/api/client';
import type { DatosTarjetaPropiedad } from '../domain/tipos';
import { procesarTarjeta, confirmarVehiculo, actualizarVehiculo } from '../infrastructure/vehiculosApi';

type EstadoEscaneo = 'idle' | 'procesando' | 'confirmando' | 'exito' | 'error';

interface UseEscanearTarjetaResult {
  estado:        EstadoEscaneo;
  datos:         DatosTarjetaPropiedad | null;
  alertas:       string[];
  mensajeError:  string | null;
  /** Procesa la imagen con OCR y guarda los datos extraídos en `datos`. */
  escanear:      (uri: string, lado?: 'frente' | 'reverso') => Promise<DatosTarjetaPropiedad | null>;
  /** Combina los datos del frente y del reverso en un único resultado completo. */
  combinarDatos: (datosFrente: DatosTarjetaPropiedad, datosReverso: DatosTarjetaPropiedad, alertasReverso?: string[]) => DatosTarjetaPropiedad;
  /** Confirma y persiste o actualiza el vehículo en la BD (solo lectura — sin edición). */
  confirmar:     (vehiculoId?: string) => Promise<boolean>;
  /** Descarta el resultado y vuelve al estado inicial para re-escanear. */
  reiniciar:     () => void;
}

/**
 * Hook que encapsula el ciclo de vida completo del escaneo de
 * Tarjeta de Propiedad (HU03):
 *   1. Captura de imagen → OCR → datos de solo lectura.
 *   2. Confirmación → persistencia en BD.
 */
export function useEscanearTarjeta(): UseEscanearTarjetaResult {
  const [estado, setEstado]       = useState<EstadoEscaneo>('idle');
  const [datos, setDatos]         = useState<DatosTarjetaPropiedad | null>(null);
  const [alertas, setAlertas]     = useState<string[]>([]);
  const [mensajeError, setError]  = useState<string | null>(null);

  const escanear = useCallback(async (uri: string, lado?: 'frente' | 'reverso'): Promise<DatosTarjetaPropiedad | null> => {
    setEstado('procesando');
    setDatos(null);
    setAlertas([]);
    setError(null);

    try {
      const resultado = await procesarTarjeta(uri, lado);

      if (resultado.success && resultado.datos) {
        setDatos(resultado.datos);
        setAlertas(resultado.alertas ?? []);
        setEstado('idle'); // Listo para confirmar — no se marca 'exito' hasta persistir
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
  }, []);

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
      alertasReverso: string[] = []
    ): DatosTarjetaPropiedad => {
      // Regla: VIN y Chasis son el mismo número; si uno se detecta, se pasa exactamente igual al otro
      const vinChasisUnificado = datosReverso.vin || datosFrente.vin || datosReverso.chasis || datosFrente.chasis || null;

      const combinados: DatosTarjetaPropiedad = {
        // Datos del frente prioritarios para carrocería e identificación básica
        placa: datosFrente.placa || datosReverso.placa,
        marca: datosFrente.marca || datosReverso.marca,
        linea: datosFrente.linea || datosReverso.linea,
        modelo: datosFrente.modelo ?? datosReverso.modelo,
        color: datosFrente.color || datosReverso.color,
        claseVehiculo: datosFrente.claseVehiculo || datosReverso.claseVehiculo,
        tipoCarroceria: datosFrente.tipoCarroceria || datosReverso.tipoCarroceria,
        combustible: datosFrente.combustible || datosReverso.combustible,
        servicio: datosFrente.servicio || datosReverso.servicio,
        cilindraje: datosFrente.cilindraje || datosReverso.cilindraje,
        capacidadPasajeros: datosFrente.capacidadPasajeros ?? datosReverso.capacidadPasajeros,
        capacidadCarga: datosFrente.capacidadCarga || datosReverso.capacidadCarga,
        numeroEjes: datosFrente.numeroEjes ?? datosReverso.numeroEjes,

        // Datos del reverso prioritarios para números técnicos y titular
        vin: vinChasisUnificado,
        numeroMotor: datosReverso.numeroMotor || datosFrente.numeroMotor,
        chasis: vinChasisUnificado,
        licenciaTransito: datosReverso.licenciaTransito || datosFrente.licenciaTransito,
        cedulaPropietario: datosReverso.cedulaPropietario || datosFrente.cedulaPropietario,
        propietarioNombres: datosReverso.propietarioNombres || datosFrente.propietarioNombres,
        fechaExpedicion: datosReverso.fechaExpedicion || datosFrente.fechaExpedicion,
        fechaMatricula: datosReverso.fechaMatricula || datosFrente.fechaMatricula,
        autoridadTransito: datosReverso.autoridadTransito || datosFrente.autoridadTransito,
        declaracionImportacion: datosReverso.declaracionImportacion || datosFrente.declaracionImportacion,
        limitacionPropiedad: datosReverso.limitacionPropiedad || datosFrente.limitacionPropiedad || datosReverso.restricciones || datosFrente.restricciones,
        puertas: datosReverso.puertas ?? datosFrente.puertas ?? null,
        potenciaHp: datosReverso.potenciaHp || datosFrente.potenciaHp || null,
        restricciones: datosReverso.limitacionPropiedad || datosFrente.limitacionPropiedad || datosReverso.restricciones || datosFrente.restricciones,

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
    setEstado('idle');
    setDatos(null);
    setAlertas([]);
    setError(null);
  }, []);

  return { estado, datos, alertas, mensajeError, escanear, combinarDatos, confirmar, reiniciar };
}
