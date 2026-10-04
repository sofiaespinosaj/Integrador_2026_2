import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { colores } from '@/core/ui/tema';
import {
  iniciarSesionLicenciaDidit,
  verificarEstadoLicenciaDidit,
  type DiditLicenciaVerifyResult,
} from '../infrastructure/didit-licencia-api';
import { mensajeDeError } from '@/core/api/client';

interface Props {
  onVerificacionExitosa?: (resultado: DiditLicenciaVerifyResult) => void;
  onVerificacionFallida?: (mensaje: string) => void;
  texto?: string;
  deshabilitado?: boolean;
}

export function BotonLicenciaDidit({
  onVerificacionExitosa,
  onVerificacionFallida,
  texto = 'Escanear Licencia con Didit',
  deshabilitado = false,
}: Props) {
  const [cargando, setCargando] = useState(false);
  const [sessionIdActual, setSessionIdActual] = useState<string | null>(null);
  const [urlActual, setUrlActual] = useState<string | null>(null);
  const [estadoMensaje, setEstadoMensaje] = useState<string | null>(null);
  const [esError, setEsError] = useState(false);

  // Paso 1: Iniciar sesión y abrir la página de escaneo de licencia de Didit
  const abrirNavegadorDidit = async () => {
    setCargando(true);
    setEstadoMensaje(null);
    setEsError(false);

    try {
      let currentSessionId = sessionIdActual;
      let currentUrl = urlActual;

      if (!currentSessionId || !currentUrl) {
        const sesion = await iniciarSesionLicenciaDidit();
        currentSessionId = sesion.session_id;
        currentUrl = sesion.url;
        setSessionIdActual(currentSessionId);
        setUrlActual(currentUrl);
      }

      setEstadoMensaje('Captura el frente y reverso de tu licencia en Didit...');
      await WebBrowser.openBrowserAsync(currentUrl);
    } catch (err: unknown) {
      const msg = mensajeDeError(err);
      setEstadoMensaje(msg);
      setEsError(true);
      if (onVerificacionFallida) {
        onVerificacionFallida(msg);
      }
    } finally {
      setCargando(false);
    }
  };

  // Paso 2: Confirmar resultado al volver de Didit
  const consultarResultadoBackend = async () => {
    if (!sessionIdActual) return;

    setCargando(true);
    setEstadoMensaje('Validando los datos de tu licencia en el servidor...');
    setEsError(false);

    try {
      const resultado = await verificarEstadoLicenciaDidit(sessionIdActual);

      if (resultado.resultado === 'aprobado') {
        setEstadoMensaje('¡Licencia validada exitosamente! Tu perfil quedó en revisión de antecedentes.');
        setEsError(false);
        if (onVerificacionExitosa) {
          onVerificacionExitosa(resultado);
        }
      } else if (resultado.resultado === 'no_iniciado' || resultado.resultado === 'en_proceso') {
        const msg =
          resultado.mensaje ||
          'No has completado el escaneo en la página de Didit. Por favor ingresa a Didit y captura las fotos de tu licencia.';
        setEstadoMensaje(msg);
        setEsError(true);
        if (onVerificacionFallida) {
          onVerificacionFallida(msg);
        }
      } else if (resultado.resultado === 'rechazado') {
        const msg = resultado.mensaje || 'La licencia no pudo ser validada. Asegúrate de capturar fotos nítidas y legibles.';
        setEstadoMensaje(msg);
        setEsError(true);
        if (onVerificacionFallida) {
          onVerificacionFallida(msg);
        }
      } else {
        const msg = resultado.mensaje || 'Tu licencia requiere revisión manual.';
        setEstadoMensaje(msg);
        setEsError(false);
        if (onVerificacionFallida) {
          onVerificacionFallida(msg);
        }
      }
    } catch (err: unknown) {
      const msg = mensajeDeError(err);
      setEstadoMensaje(msg);
      setEsError(true);
      if (onVerificacionFallida) {
        onVerificacionFallida(msg);
      }
    } finally {
      setCargando(false);
    }
  };

  return (
    <View style={styles.contenedor}>
      {!sessionIdActual ? (
        <TouchableOpacity
          style={[styles.boton, (deshabilitado || cargando) && styles.botonDeshabilitado]}
          onPress={abrirNavegadorDidit}
          disabled={deshabilitado || cargando}
          activeOpacity={0.8}
        >
          {cargando ? (
            <ActivityIndicator color={colores.azul} size="small" />
          ) : (
            <MaterialCommunityIcons name="card-account-details-outline" size={24} color={colores.azul} />
          )}
          <Text style={styles.textoBoton}>
            {cargando ? 'Iniciando Didit...' : texto}
          </Text>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colores.azul} />
        </TouchableOpacity>
      ) : (
        <View style={styles.grupoConfirmacion}>
          <TouchableOpacity
            style={[styles.botonConfirmar, cargando && styles.botonDeshabilitado]}
            onPress={consultarResultadoBackend}
            disabled={cargando}
            activeOpacity={0.8}
          >
            {cargando ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <MaterialCommunityIcons name="check-decagram" size={22} color="#FFFFFF" />
            )}
            <Text style={styles.textoBotonConfirmar}>
              {cargando ? 'Validando datos...' : 'Confirmar resultado de licencia'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botonReabrir}
            onPress={abrirNavegadorDidit}
            disabled={cargando}
          >
            <MaterialCommunityIcons name="open-in-new" size={16} color={colores.azul} />
            <Text style={styles.textoReabrir}>Reabrir escaneo en Didit</Text>
          </TouchableOpacity>
        </View>
      )}

      {estadoMensaje ? (
        <View style={[styles.aviso, esError ? styles.avisoError : styles.avisoExito]}>
          <MaterialCommunityIcons
            name={esError ? 'alert-circle-outline' : 'check-circle-outline'}
            size={18}
            color={esError ? '#C62828' : '#2E7D32'}
          />
          <Text style={[styles.textoAviso, esError ? styles.textoError : styles.textoExito]}>
            {estadoMensaje}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    marginVertical: 10,
    width: '100%',
  },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F4FF',
    borderWidth: 1.5,
    borderColor: colores.azul,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  botonDeshabilitado: {
    opacity: 0.5,
  },
  textoBoton: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.azul,
    flex: 1,
    marginLeft: 10,
  },
  grupoConfirmacion: {
    gap: 10,
  },
  botonConfirmar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colores.azul,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 8,
  },
  textoBotonConfirmar: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  botonReabrir: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    gap: 6,
  },
  textoReabrir: {
    fontSize: 13,
    fontWeight: '600',
    color: colores.azul,
  },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
    gap: 8,
  },
  avisoError: {
    backgroundColor: '#FFEBEE',
    borderColor: '#FFCDD2',
    borderWidth: 1,
  },
  avisoExito: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8E6C9',
    borderWidth: 1,
  },
  textoAviso: {
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  textoError: {
    color: '#C62828',
  },
  textoExito: {
    color: '#2E7D32',
  },
});
