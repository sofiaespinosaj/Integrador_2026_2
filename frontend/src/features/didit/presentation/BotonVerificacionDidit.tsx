import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { colores } from '@/core/ui/tema';
import { iniciarSesionDidit, verificarEstadoDidit, type DiditVerifyResult } from '../infrastructure/didit-api';

interface Props {
  onVerificacionExitosa?: (resultado: DiditVerifyResult) => void;
  onVerificacionFallida?: (mensaje: string) => void;
  texto?: string;
  deshabilitado?: boolean;
}

export function BotonVerificacionDidit({
  onVerificacionExitosa,
  onVerificacionFallida,
  texto = 'Verificar Identidad con Didit',
  deshabilitado = false,
}: Props) {
  const [cargando, setCargando] = useState(false);
  const [sessionIdActual, setSessionIdActual] = useState<string | null>(null);
  const [urlActual, setUrlActual] = useState<string | null>(null);
  const [estadoMensaje, setEstadoMensaje] = useState<string | null>(null);
  const [esError, setEsError] = useState(false);

  // Paso 1: Iniciar sesión y abrir la página de Didit
  const abrirNavegadorDidit = async () => {
    setCargando(true);
    setEstadoMensaje(null);
    setEsError(false);

    try {
      let currentSessionId = sessionIdActual;
      let currentUrl = urlActual;

      if (!currentSessionId || !currentUrl) {
        const sesion = await iniciarSesionDidit();
        currentSessionId = sesion.session_id;
        currentUrl = sesion.url;
        setSessionIdActual(currentSessionId);
        setUrlActual(currentUrl);
      }

      setEstadoMensaje('Completa el escaneo y prueba de vida en Didit...');
      await WebBrowser.openBrowserAsync(currentUrl);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo abrir el navegador de Didit';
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
    setEstadoMensaje('Consultando resultado en Didit...');
    setEsError(false);

    try {
      const resultado = await verificarEstadoDidit(sessionIdActual);

      if (resultado.resultado === 'aprobado') {
        setEstadoMensaje('¡Verificación de identidad aprobada exitosamente!');
        setEsError(false);
        if (onVerificacionExitosa) {
          onVerificacionExitosa(resultado);
        }
      } else if (resultado.resultado === 'no_iniciado' || resultado.resultado === 'en_proceso') {
        const msg =
          resultado.mensaje ||
          'No has completado la validación en la página de Didit. Por favor vuelve a abrir la verificación e ingresa tu cédula y prueba de vida.';
        setEstadoMensaje(msg);
        setEsError(true);
        if (onVerificacionFallida) {
          onVerificacionFallida(msg);
        }
      } else if (resultado.resultado === 'rechazado') {
        const msg = resultado.mensaje || 'La verificación fue rechazada por Didit. Por favor intenta de nuevo.';
        setEstadoMensaje(msg);
        setEsError(true);
        if (onVerificacionFallida) {
          onVerificacionFallida(msg);
        }
      } else {
        const msg = resultado.mensaje || 'La verificación requiere revisión manual por soporte.';
        setEstadoMensaje(msg);
        setEsError(false);
        if (onVerificacionFallida) {
          onVerificacionFallida(msg);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo consultar el resultado de Didit';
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
        // Estado inicial: Abrir Didit
        <TouchableOpacity
          style={[styles.boton, (deshabilitado || cargando) && styles.botonDeshabilitado]}
          onPress={abrirNavegadorDidit}
          disabled={deshabilitado || cargando}
          activeOpacity={0.8}
        >
          {cargando ? (
            <ActivityIndicator color={colores.azul} size="small" />
          ) : (
            <MaterialCommunityIcons name="shield-account" size={24} color={colores.azul} />
          )}
          <Text style={styles.textoBoton}>
            {cargando ? 'Iniciando Didit...' : texto}
          </Text>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colores.azul} />
        </TouchableOpacity>
      ) : (
        // Estado después de abrir Didit: Confirmación de resultado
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
              {cargando ? 'Verificando datos...' : 'Confirmar mi Verificación'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.botonReabrir}
            onPress={abrirNavegadorDidit}
            disabled={cargando}
          >
            <MaterialCommunityIcons name="open-in-new" size={16} color={colores.azul} />
            <Text style={styles.textoReabrir}>Reabrir página de Didit</Text>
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
  },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colores.azulMedio,
    backgroundColor: colores.espuma,
  },
  grupoConfirmacion: {
    gap: 8,
  },
  botonConfirmar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#2E7D32', // Verde de confirmación
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 14,
  },
  textoBotonConfirmar: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  botonReabrir: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  textoReabrir: {
    color: colores.azul,
    fontSize: 13,
    fontWeight: '600',
  },
  botonDeshabilitado: {
    opacity: 0.6,
  },
  textoBoton: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colores.azul,
  },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  avisoExito: {
    backgroundColor: '#E8F5E9',
    borderColor: '#A5D6A7',
  },
  avisoError: {
    backgroundColor: '#FFEBEE',
    borderColor: '#FFCDD2',
  },
  textoAviso: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  textoExito: {
    color: '#1B5E20',
  },
  textoError: {
    color: '#B71C1C',
  },
});
