import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores } from '@/core/ui/tema';

interface Props {
  onFotoCapturada: (uri: string) => void;
  procesando?: boolean;
  lado?: 'frente' | 'reverso';
  errorMensaje?: string | null;
  onReintentar?: () => void;
  datosFrenteExito?: {
    documentNumber: string;
    names: string;
    lastNames: string;
  } | null;
  onContinuarReverso?: () => void;
}

/**
 * Componente de cámara con overlay guía para cédula colombiana.
 * - Mantiene la cámara siempre activa en vivo sin congelar la imagen.
 * - Muestra estado de análisis y retroalimentación si falta información o el encuadre fue erróneo.
 * - Valida la primera cara antes de permitir continuar al reverso.
 */
export function CamaraCedula({
  onFotoCapturada,
  procesando = false,
  lado = 'frente',
  errorMensaje = null,
  onReintentar,
  datosFrenteExito = null,
  onContinuarReverso,
}: Props) {
  const [permiso, solicitarPermiso] = useCameraPermissions();
  const [capturando, setCapturando] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [zoom, setZoom] = useState(0.08);
  const [linterna, setLinterna] = useState(false);
  const camaraRef = useRef<CameraView>(null);
  const insets = useSafeAreaInsets();

  const [prevLado, setPrevLado] = useState(lado);
  if (prevLado !== lado) {
    setPrevLado(lado);
    setCapturando(false);
  }

  const zoomOpciones = [
    { label: '1x', valor: 0 },
    { label: '1.5x', valor: 0.08 },
    { label: '2x', valor: 0.16 },
  ];

  if (!permiso) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
      </View>
    );
  }

  if (!permiso.granted) {
    return (
      <View style={styles.sinPermiso}>
        <MaterialCommunityIcons name="camera-off" size={48} color={colores.textoSuave} />
        <Text style={styles.sinPermisoTexto}>Se necesita acceso a la cámara para escanear tu cédula.</Text>
        <Pressable
          style={styles.botonPermiso}
          onPress={solicitarPermiso}
          accessibilityRole="button"
          accessibilityLabel="Permitir acceso a la cámara"
        >
          <Text style={styles.botonPermisoTexto}>Permitir cámara</Text>
        </Pressable>
      </View>
    );
  }

  const tomarFoto = async () => {
    if (!camaraRef.current || !cameraReady || capturando || procesando) return;
    setCapturando(true);
    try {
      const capturePromise = camaraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timeout de captura')), 7000)
      );

      const foto = await Promise.race([capturePromise, timeoutPromise]);
      if (foto?.uri) {
        onFotoCapturada(foto.uri);
      }
    } catch (e) {
      console.warn('Error capturando foto:', e);
    } finally {
      setCapturando(false);
    }
  };

  const reintentarFoto = () => {
    setCapturando(false);
    onReintentar?.();
  };

  const continuarAlReverso = () => {
    setCapturando(false);
    onContinuarReverso?.();
  };

  const ocupado = capturando || procesando;
  const tieneResultado = !procesando && (!!errorMensaje || (!!datosFrenteExito && lado === 'frente'));

  return (
    <View style={styles.contenedor}>
      <View style={styles.camaraContainer}>
        {/* Cámara siempre en vivo */}
        <CameraView
          key="camera-session-active"
          ref={camaraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          autofocus="off"
          enableTorch={linterna}
          zoom={zoom}
          onCameraReady={() => setCameraReady(true)}
        />

        {/* Overlay oscuro con hueco rectangular para la cédula */}
        {!tieneResultado && !procesando && (
          <View style={styles.overlay} pointerEvents="none">
            <View style={styles.mascaraTop} />
            <View style={styles.filaCentro}>
              <View style={styles.mascaraLado} />
              <View style={styles.marco}>
                {(['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const).map((pos) => (
                  <View key={pos} style={[styles.esquina, estilosEsquina[pos] as ViewStyle]} />
                ))}
              </View>
              <View style={styles.mascaraLado} />
            </View>
            <View style={styles.mascaraBottom}>
              <Text style={styles.instrucciones}>
                Encuadra tu cédula ({lado === 'frente' ? 'Lado 1: FRENTE' : 'Lado 2: REVERSO'})
              </Text>
              <Text style={styles.instruccionesSub}>
                {lado === 'frente'
                  ? 'Asegúrate de que el nombre y número no tengan reflejos'
                  : 'Encuadra la huella y el código de barras nítidamente'}
              </Text>
            </View>
          </View>
        )}

        {/* Overlay mientras analiza la imagen congelada */}
        {procesando && (
          <View style={styles.overlayAnalizando}>
            <View style={styles.cardAnalizando}>
              <ActivityIndicator size="large" color={colores.azul} />
              <Text style={styles.textoAnalizandoTitulo}>
                Analizando {lado === 'frente' ? 'el Frente' : 'el Reverso'}...
              </Text>
              <Text style={styles.textoAnalizandoSub}>
                Verificando encuadre y extrayendo datos
              </Text>
            </View>
          </View>
        )}

        {/* Tarjeta de Error / Encuadre fallido sobre la foto congelada */}
        {!procesando && !!errorMensaje && (
          <View style={styles.overlayResultado}>
            <View style={styles.cardError}>
              <View style={styles.iconoErrorContainer}>
                <MaterialCommunityIcons name="alert-circle-outline" size={40} color="#D32F2F" />
              </View>
              <Text style={styles.cardErrorTitulo}>Atención al encuadre</Text>
              <Text style={styles.cardErrorTexto}>{errorMensaje}</Text>
              <Pressable
                style={styles.botonReintentar}
                onPress={reintentarFoto}
                accessibilityRole="button"
                accessibilityLabel="Tomar foto de nuevo"
              >
                <MaterialCommunityIcons name="camera-retake" size={22} color={colores.blanco} />
                <Text style={styles.botonReintentarTexto}>Tomar foto de nuevo</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Tarjeta de Éxito del Frente sobre la foto congelada */}
        {!procesando && !errorMensaje && !!datosFrenteExito && lado === 'frente' && (
          <View style={styles.overlayResultado}>
            <View style={styles.cardExito}>
              <View style={styles.iconoExitoContainer}>
                <MaterialCommunityIcons name="check-circle" size={40} color="#2E7D32" />
              </View>
              <Text style={styles.cardExitoTitulo}>¡Frente verificado con éxito!</Text>
              <View style={styles.datosResumen}>
                <Text style={styles.datoItem}>
                  <Text style={styles.datoLabel}>Cédula: </Text>
                  {datosFrenteExito.documentNumber}
                </Text>
                <Text style={styles.datoItem}>
                  <Text style={styles.datoLabel}>Nombre: </Text>
                  {datosFrenteExito.names} {datosFrenteExito.lastNames}
                </Text>
              </View>
              <Text style={styles.cardExitoSub}>
                Datos confirmados. Ahora gira la cédula para escanear el reverso.
              </Text>
              <Pressable
                style={styles.botonContinuar}
                onPress={continuarAlReverso}
                accessibilityRole="button"
                accessibilityLabel="Continuar con el reverso"
              >
                <Text style={styles.botonContinuarTexto}>Escanear Reverso (Paso 2)</Text>
                <MaterialCommunityIcons name="arrow-right" size={20} color={colores.blanco} />
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {/* Controles inferiores (solo cuando la cámara está activa y sin resultado pendiente) */}
      {!tieneResultado && (
        <View style={[styles.controles, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.barraHerramientas}>
            <View style={styles.zoomBar}>
              {zoomOpciones.map((opc) => {
                const activo = zoom === opc.valor;
                return (
                  <Pressable
                    key={opc.label}
                    style={[styles.zoomBoton, activo && styles.zoomBotonActivo]}
                    onPress={() => setZoom(opc.valor)}
                    accessibilityRole="button"
                    accessibilityLabel={`Zoom ${opc.label}`}
                  >
                    <Text style={[styles.zoomTexto, activo && styles.zoomTextoActivo]}>
                      {opc.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Botón Linterna */}
            <Pressable
              style={[styles.botonLinterna, linterna && styles.botonLinternaActivo]}
              onPress={() => setLinterna(!linterna)}
              accessibilityRole="button"
              accessibilityLabel={linterna ? 'Apagar linterna' : 'Encender linterna'}
            >
              <MaterialCommunityIcons
                name={linterna ? 'flashlight' : 'flashlight-off'}
                size={20}
                color={linterna ? '#FFD700' : colores.blanco}
              />
            </Pressable>
          </View>

          <Pressable
            style={[styles.botonCaptura, (ocupado || !cameraReady) && styles.botonDeshabilitado]}
            onPress={tomarFoto}
            disabled={ocupado || !cameraReady}
            accessibilityRole="button"
            accessibilityLabel="Tomar foto de la cédula"
          >
            {capturando ? (
              <ActivityIndicator size="small" color={colores.blanco} />
            ) : (
              <MaterialCommunityIcons
                name="camera"
                size={32}
                color={colores.blanco}
              />
            )}
          </Pressable>
        </View>
      )}
    </View>
  );
}

// Posiciones de esquina del marco guía
const estilosEsquina: Record<string, object> = {
  topLeft: { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4 },
  topRight: { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4 },
  bottomLeft: { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4 },
  bottomRight: { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4 },
};

// Proporción estándar cédula ID-1 (CR80: 85.6mm x 53.98mm = ~1.586)
// Dimensiones que permiten mantener la distancia focal óptima de la cámara (20-25 cm)
const MARCO_ANCHO = 280;
const MARCO_ALTO = 176;

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: '#000' },
  camaraContainer: { flex: 1, position: 'relative', overflow: 'hidden' },

  // Overlay
  overlay: { ...StyleSheet.absoluteFill, flexDirection: 'column' },
  mascaraTop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  filaCentro: { flexDirection: 'row', height: MARCO_ALTO },
  mascaraLado: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  mascaraBottom: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', paddingTop: 12 },

  // Marco de la cédula
  marco: {
    width: MARCO_ANCHO,
    height: MARCO_ALTO,
    borderRadius: 8,
  },
  esquina: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderColor: colores.celeste,
    borderRadius: 3,
  },

  // Instrucciones
  instrucciones: { color: colores.blanco, fontSize: 14, fontWeight: '700', textAlign: 'center', paddingHorizontal: 20 },
  instruccionesSub: { color: '#B0BEC5', fontSize: 12, marginTop: 4, textAlign: 'center', paddingHorizontal: 24 },

  // Controles y botón captura
  controles: {
    backgroundColor: '#000',
    alignItems: 'center',
    paddingTop: 8,
    gap: 12,
  },
  barraHerramientas: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  zoomBar: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
  },
  botonLinterna: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  botonLinternaActivo: {
    backgroundColor: 'rgba(255, 215, 0, 0.25)',
    borderWidth: 1.5,
    borderColor: '#FFD700',
  },
  zoomBoton: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 14,
  },
  zoomBotonActivo: {
    backgroundColor: colores.azulMedio,
  },
  zoomTexto: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 13,
    fontWeight: '600',
  },
  zoomTextoActivo: {
    color: colores.blanco,
    fontWeight: '700',
  },
  botonCaptura: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: colores.azulMedio,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: colores.blanco,
  },
  botonDeshabilitado: { opacity: 0.5 },
  procesandoContainer: { alignItems: 'center', gap: 10, paddingVertical: 14 },
  procesandoTexto: { color: colores.blanco, fontSize: 15, fontWeight: '600' },

  // Overlays y Tarjetas de Feedback
  overlayAnalizando: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  cardAnalizando: {
    backgroundColor: colores.blanco,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    width: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  textoAnalizandoTitulo: {
    fontSize: 17,
    fontWeight: '700',
    color: colores.azulProfundo,
    textAlign: 'center',
  },
  textoAnalizandoSub: {
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
  },

  overlayResultado: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  cardError: {
    backgroundColor: colores.blanco,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    width: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  iconoErrorContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFEBEE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardErrorTitulo: {
    fontSize: 18,
    fontWeight: '700',
    color: '#D32F2F',
    textAlign: 'center',
    marginBottom: 8,
  },
  cardErrorTexto: {
    fontSize: 14,
    color: colores.texto,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  botonReintentar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colores.azulMedio,
    paddingVertical: 13,
    paddingHorizontal: 24,
    borderRadius: 14,
    width: '100%',
  },
  botonReintentarTexto: {
    color: colores.blanco,
    fontWeight: '700',
    fontSize: 15,
  },

  cardExito: {
    backgroundColor: colores.blanco,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    width: '92%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  iconoExitoContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#E8F5E9',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardExitoTitulo: {
    fontSize: 18,
    fontWeight: '700',
    color: '#2E7D32',
    textAlign: 'center',
    marginBottom: 12,
  },
  datosResumen: {
    backgroundColor: colores.fondo,
    borderRadius: 12,
    padding: 14,
    width: '100%',
    gap: 6,
    borderWidth: 1,
    borderColor: colores.borde,
    marginBottom: 10,
  },
  datoItem: {
    fontSize: 14,
    color: colores.azulProfundo,
    fontWeight: '600',
  },
  datoLabel: {
    color: colores.textoSuave,
    fontWeight: '400',
  },
  cardExitoSub: {
    fontSize: 12,
    color: colores.textoSuave,
    textAlign: 'center',
    marginBottom: 18,
  },
  botonContinuar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2E7D32',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 14,
    width: '100%',
  },
  botonContinuarTexto: {
    color: colores.blanco,
    fontWeight: '700',
    fontSize: 15,
  },

  // Sin permiso
  centrado: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  sinPermiso: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 16 },
  sinPermisoTexto: { color: colores.textoSuave, fontSize: 15, textAlign: 'center' },
  botonPermiso: {
    backgroundColor: colores.azul,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  botonPermisoTexto: { color: colores.blanco, fontWeight: '700', fontSize: 15 },
});
