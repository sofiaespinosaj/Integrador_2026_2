import React, { useState, useEffect } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Dimensions,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores } from '@/core/ui/tema';
import { obtenerSupabaseConToken } from '@/core/lib/supabase';
import { tokenStorage } from '@/features/auth/infrastructure/tokenStorage';
import {
  BUCKET_EVIDENCIAS_LAVADO,
  type EvidenciaLavadoItem,
} from '../infrastructure/conductor-lavadero.api';

export interface ModalVisorEvidenciasProps {
  visible: boolean;
  evidencias: EvidenciaLavadoItem[];
  indiceInicial?: number;
  onCerrar: () => void;
}

const { width: PANTALLA_ANCHO } = Dimensions.get('window');

export function ModalVisorEvidencias({
  visible,
  evidencias,
  indiceInicial = 0,
  onCerrar,
}: ModalVisorEvidenciasProps) {
  const [prevPropKey, setPrevPropKey] = useState({ visible, indiceInicial });
  const [indiceActual, setIndiceActual] = useState(indiceInicial);
  const [cargandoMedio, setCargandoMedio] = useState(true);
  const [errorMedio, setErrorMedio] = useState<string | null>(null);

  if (prevPropKey.visible !== visible || prevPropKey.indiceInicial !== indiceInicial) {
    setPrevPropKey({ visible, indiceInicial });
    setIndiceActual(Math.max(0, Math.min(indiceInicial, Math.max(0, evidencias.length - 1))));
  }

  const total = evidencias.length;
  const evidenciaActual = evidencias[indiceActual] || evidencias[0];
  const esVideo = !!evidenciaActual && evidenciaActual.tipo === 'video';
  const urlFirmadaDirecta = evidenciaActual?.urlFirmada?.startsWith('http') ? evidenciaActual.urlFirmada : '';

  // Al cambiar la evidencia (o su URL firmada) el estado del medio se reinicia durante el render, sin setState dentro del efecto.
  const claveMedio = `${evidenciaActual?.id ?? ''}|${evidenciaActual?.urlFirmada ?? ''}`;
  const [claveMedioPrevia, setClaveMedioPrevia] = useState(claveMedio);
  const [urlResuelta, setUrlResuelta] = useState<string>(urlFirmadaDirecta);
  if (claveMedioPrevia !== claveMedio) {
    setClaveMedioPrevia(claveMedio);
    setCargandoMedio(true);
    setErrorMedio(null);
    setUrlResuelta(urlFirmadaDirecta);
  }

  // Sin URL firmada vigente, se genera una nueva a partir de la ruta del bucket.
  useEffect(() => {
    const ruta = evidenciaActual?.archivoPath;
    if (urlFirmadaDirecta || !ruta) return;
    let activo = true;

    Promise.resolve()
      .then(async () => {
        // Como el conductor (su token): la política de Storage solo le deja leer las evidencias de su servicio.
        const token = await tokenStorage.getAccess();
        if (!token) throw new Error('sin sesión');
        return obtenerSupabaseConToken(token).storage.from(BUCKET_EVIDENCIAS_LAVADO).createSignedUrl(ruta, 3600);
      })
      .then(({ data, error }) => {
        if (activo) setUrlResuelta(!error && data?.signedUrl ? data.signedUrl : ruta);
      })
      .catch(() => {
        if (activo) setUrlResuelta(ruta);
      });

    return () => {
      activo = false;
    };
  }, [claveMedio, urlFirmadaDirecta, evidenciaActual?.archivoPath]);

  if (!visible || evidencias.length === 0 || !evidenciaActual) return null;

  const irAnterior = () => {
    if (indiceActual > 0) {
      setIndiceActual((prev) => prev - 1);
    }
  };

  const irSiguiente = () => {
    if (indiceActual < total - 1) {
      setIndiceActual((prev) => prev + 1);
    }
  };

  const renderContenido = () => {
    const uriRecurso = urlResuelta || evidenciaActual.urlFirmada || '';

    if (esVideo) {
      const videoHtml = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body, html { width: 100%; height: 100%; background: #000; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    video { width: 100%; height: 100%; max-height: 100vh; object-fit: contain; }
  </style>
</head>
<body>
  <video
    id="reproductorVideo"
    src="${uriRecurso}"
    controls
    playsinline
    webkit-playsinline
    autoplay
    muted
    preload="auto"
  >
    <source src="${uriRecurso}" type="video/mp4">
    <source src="${uriRecurso}" type="video/quicktime">
  </video>
</body>
</html>`;

      const supabaseBaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://supabase.co';

      return (
        <View style={styles.contenedorVideo}>
          <WebView
            originWhitelist={['*']}
            source={{ html: videoHtml, baseUrl: supabaseBaseUrl }}
            style={styles.webViewVideo}
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
            domStorageEnabled
            mixedContentMode="always"
            scrollEnabled={false}
            onLoadEnd={() => setCargandoMedio(false)}
          />
        </View>
      );
    }

    return (
      <View style={styles.contenedorImagen}>
        {cargandoMedio && (
          <View style={styles.overlayCargando}>
            <ActivityIndicator size="large" color="#0284C7" />
            <Text style={styles.textoCargando}>Cargando imagen...</Text>
          </View>
        )}
        {errorMedio ? (
          <View style={styles.overlayError}>
            <MaterialCommunityIcons name="alert-circle-outline" size={36} color="#F87171" />
            <Text style={styles.textoErrorMedio}>{errorMedio}</Text>
            <TouchableOpacity
              style={styles.botonReintentar}
              onPress={() => {
                setErrorMedio(null);
                setCargandoMedio(true);
                setUrlResuelta((prev) =>
                  prev.includes('?') ? `${prev}&_r=${Date.now()}` : `${prev}?_r=${Date.now()}`,
                );
              }}
            >
              <Text style={styles.textoBotonReintentar}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Image
            source={{ uri: uriRecurso }}
            style={styles.imagenCompleta}
            contentFit="contain"
            transition={200}
            onLoadStart={() => setCargandoMedio(true)}
            onLoad={() => setCargandoMedio(false)}
            onError={() => {
              setCargandoMedio(false);
              setErrorMedio('No se pudo visualizar la fotografía.');
            }}
          />
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCerrar}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        {/* Barra superior con contador y botón cerrar */}
        <View style={styles.barraSuperior}>
          <View style={styles.infoEvidencia}>
            <View style={[styles.badgeTipo, esVideo ? styles.badgeTipoVideo : styles.badgeTipoFoto]}>
              <MaterialCommunityIcons
                name={esVideo ? 'video-outline' : 'camera-outline'}
                size={14}
                color={colores.blanco}
              />
              <Text style={styles.textoBadgeTipo}>{esVideo ? 'Video' : 'Foto'}</Text>
            </View>
            <Text style={styles.contador}>
              {indiceActual + 1} de {total}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.botonCerrar}
            onPress={onCerrar}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Cerrar visor de evidencias"
          >
            <MaterialCommunityIcons name="close" size={24} color={colores.blanco} />
          </TouchableOpacity>
        </View>

        {/* Zona central: Visualizador de medio (Foto o Video) */}
        <View style={styles.zonaMedia}>{renderContenido()}</View>

        {/* Botones de navegación lateral */}
        {indiceActual > 0 && (
          <TouchableOpacity
            style={[styles.botonNavegacion, styles.botonAnterior]}
            onPress={irAnterior}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Evidencia anterior"
          >
            <MaterialCommunityIcons name="chevron-left" size={32} color={colores.blanco} />
          </TouchableOpacity>
        )}

        {indiceActual < total - 1 && (
          <TouchableOpacity
            style={[styles.botonNavegacion, styles.botonSiguiente]}
            onPress={irSiguiente}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Evidencia siguiente"
          >
            <MaterialCommunityIcons name="chevron-right" size={32} color={colores.blanco} />
          </TouchableOpacity>
        )}

        {/* Barra inferior con nota descriptiva y metadatos */}
        <View style={styles.barraInferior}>
          <Text style={styles.textoNota} numberOfLines={2}>
            {evidenciaActual.nota || (esVideo ? 'Grabación de video de lavado' : 'Fotografía de lavado')}
          </Text>
          {evidenciaActual.creadoAt ? (
            <Text style={styles.textoFecha}>
              {new Date(evidenciaActual.creadoAt).toLocaleString('es-CO', {
                dateStyle: 'short',
                timeStyle: 'short',
              })}
            </Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 10, 20, 0.96)',
    justifyContent: 'space-between',
  },
  barraSuperior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 56 : 38,
    paddingBottom: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    zIndex: 10,
  },
  infoEvidencia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  badgeTipo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeTipoFoto: {
    backgroundColor: '#0284C7',
  },
  badgeTipoVideo: {
    backgroundColor: '#7C3AED',
  },
  textoBadgeTipo: {
    color: colores.blanco,
    fontSize: 11.5,
    fontWeight: '700',
  },
  contador: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  botonCerrar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zonaMedia: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  contenedorImagen: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imagenCompleta: {
    width: PANTALLA_ANCHO,
    height: '85%',
  },
  contenedorVideo: {
    width: '100%',
    height: '85%',
    backgroundColor: '#000',
  },
  webViewVideo: {
    flex: 1,
    backgroundColor: '#000',
  },
  botonNavegacion: {
    position: 'absolute',
    top: '50%',
    marginTop: -24,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  botonAnterior: {
    left: 12,
  },
  botonSiguiente: {
    right: 12,
  },
  barraInferior: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  textoNota: {
    color: colores.blanco,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  textoFecha: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 4,
  },
  overlayCargando: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 10, 20, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 5,
    gap: 12,
  },
  textoCargando: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  overlayError: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  textoErrorMedio: {
    color: '#FCA5A5',
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '500',
  },
  botonReintentar: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 6,
  },
  textoBotonReintentar: {
    color: colores.blanco,
    fontSize: 13,
    fontWeight: '700',
  },
});
