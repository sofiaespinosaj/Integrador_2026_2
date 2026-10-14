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
    placa?: string | null;
    marca?: string | null;
    modelo?: number | null;
  } | null;
  onContinuarReverso?: () => void;
  onOmitirReverso?: () => void;
}

/**
 * Componente de cámara con overlay guía adaptado a la tarjeta de
 * propiedad vehicular colombiana (formato apaisado).
 *
 * – Soporta captura de dos caras: FRENTE y REVERSO.
 * – Al analizar se cubre la cámara con fondo blanco para que el usuario
 *   sepa que ya puede retirar la tarjeta y mover el teléfono.
 * – Muestra tarjeta de confirmación del frente antes de solicitar el reverso.
 * – No permite edición manual; solo confirmación o re-escaneo.
 */
export function CamaraTarjeta({
  onFotoCapturada,
  procesando = false,
  lado = 'frente',
  errorMensaje = null,
  onReintentar,
  datosFrenteExito = null,
  onContinuarReverso,
  onOmitirReverso,
}: Props) {
  const [permiso, solicitarPermiso] = useCameraPermissions();
  const [capturando, setCapturando] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [zoom, setZoom] = useState(0.08); // 1.5x por defecto (mejor lectura)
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
        <Text style={styles.sinPermisoTexto}>
          Se necesita acceso a la cámara para escanear la tarjeta de propiedad.
        </Text>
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
        quality: 0.95,
        skipProcessing: false,
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timeout de captura')), 7000)
      );
      const foto = await Promise.race([capturePromise, timeoutPromise]);
      if (foto?.uri) onFotoCapturada(foto.uri);
    } catch (e) {
      console.warn('Error capturando foto de tarjeta:', e);
    } finally {
      setCapturando(false);
    }
  };

  const ocupado = capturando || procesando;
  const tieneError = !procesando && !!errorMensaje;
  const mostrandoExitoFrente = !procesando && !tieneError && !!datosFrenteExito && lado === 'frente';

  return (
    <View style={styles.contenedor}>
      <View style={styles.camaraContainer}>
        {/* Cámara en vivo */}
        <CameraView
          key="camera-tarjeta-active"
          ref={camaraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          autofocus="on"
          enableTorch={linterna}
          zoom={zoom}
          onCameraReady={() => setCameraReady(true)}
        />

        {/* Overlay con máscara guía de tarjeta de propiedad */}
        {!tieneError && !procesando && !mostrandoExitoFrente && (
          <View style={styles.overlay} pointerEvents="none">
            <View style={styles.mascaraTop} />
            <View style={styles.filaCentro}>
              <View style={styles.mascaraLado} />
              {/* Marco guía — proporciones de tarjeta de propiedad horizontal */}
              <View style={styles.marco}>
                {(['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const).map((pos) => (
                  <View key={pos} style={[styles.esquina, estilosEsquina[pos] as ViewStyle]} />
                ))}
                {/* Etiqueta central del marco según cara */}
                <View style={styles.marcoLabel}>
                  <MaterialCommunityIcons
                    name={lado === 'frente' ? 'card-account-details-outline' : 'car-wrench'}
                    size={16}
                    color="rgba(255,255,255,0.95)"
                  />
                  <Text style={styles.marcoLabelTexto}>
                    {lado === 'frente' ? 'TARJETA — FRENTE' : 'TARJETA — REVERSO'}
                  </Text>
                </View>
              </View>
              <View style={styles.mascaraLado} />
            </View>
            <View style={styles.mascaraBottom}>
              <Text style={styles.instrucciones}>
                {lado === 'frente'
                  ? 'Encuadra el FRENTE de la tarjeta de propiedad'
                  : 'Encuadra el REVERSO de la tarjeta de propiedad'}
              </Text>
              <Text style={styles.instruccionesSub}>
                {lado === 'frente'
                  ? 'Asegúrate de que la placa, marca y modelo sean legibles'
                  : 'Asegúrate de que el organismo de tránsito y las fechas sean legibles'}
              </Text>
            </View>
          </View>
        )}

        {/* Pantalla blanca al analizar: indica claramente que ya no necesita apuntar */}
        {procesando && (
          <View style={styles.overlayAnalizando}>
            <View style={styles.cardAnalizando}>
              <View style={styles.iconoAnalizandoContainer}>
                <MaterialCommunityIcons name="check-circle" size={44} color="#2E7D32" />
              </View>
              <Text style={styles.textoAnalizandoTitulo}>¡Foto capturada!</Text>
              <Text style={styles.textoAnalizandoSub}>
                {lado === 'frente'
                  ? 'Analizando el frente de la tarjeta ...'
                  : 'Analizando el reverso (organismo, fechas y limitación a la propiedad)...'}
              </Text>

              <View style={styles.badgeRetirar}>
                <MaterialCommunityIcons name="hand-wave-outline" size={18} color={colores.azulProfundo} />
                <Text style={styles.badgeRetirarTexto}>Ya puedes retirar la tarjeta</Text>
              </View>

              <ActivityIndicator size="large" color={colores.azul} style={{ marginTop: 8 }} />
            </View>
          </View>
        )}

        {/* Tarjeta de confirmación del Frente escaneado */}
        {mostrandoExitoFrente && (
          <View style={styles.overlayResultado}>
            <View style={styles.cardExitoFrente}>
              <View style={styles.iconoExitoContainer}>
                <MaterialCommunityIcons name="check-circle" size={46} color="#2E7D32" />
              </View>
              <Text style={styles.cardExitoTitulo}>¡Frente escaneado!</Text>

              <View style={styles.resumenFrenteBox}>
                <View style={styles.resumenFila}>
                  <Text style={styles.resumenFilaLabel}>Placa:</Text>
                  <Text style={styles.resumenFilaValor}>{datosFrenteExito?.placa || 'Detectada'}</Text>
                </View>
                {datosFrenteExito?.marca && (
                  <View style={styles.resumenFila}>
                    <Text style={styles.resumenFilaLabel}>Marca:</Text>
                    <Text style={styles.resumenFilaValor}>{datosFrenteExito.marca}</Text>
                  </View>
                )}
                {datosFrenteExito?.modelo && (
                  <View style={styles.resumenFila}>
                    <Text style={styles.resumenFilaLabel}>Modelo:</Text>
                    <Text style={styles.resumenFilaValor}>{datosFrenteExito.modelo}</Text>
                  </View>
                )}
              </View>

              <Text style={styles.cardExitoInstruccion}>
                Ahora dale la vuelta a la tarjeta de propiedad para escanear el organismo de tránsito, las fechas y la limitación a la propiedad.
              </Text>

              <Pressable
                style={styles.botonContinuarReverso}
                onPress={onContinuarReverso}
                accessibilityRole="button"
                accessibilityLabel="Girar tarjeta y escanear reverso"
              >
                <MaterialCommunityIcons name="camera-flip" size={22} color={colores.blanco} />
                <Text style={styles.botonContinuarReversoTexto}>Escanear Reverso</Text>
              </Pressable>

              {onOmitirReverso && (
                <Pressable
                  style={styles.botonOmitirReverso}
                  onPress={onOmitirReverso}
                  accessibilityRole="button"
                  accessibilityLabel="Continuar solo con el frente"
                >
                  <Text style={styles.botonOmitirReversoTexto}>Continuar solo con el frente</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}

        {/* Tarjeta de error con opción de re-escanear */}
        {tieneError && (
          <View style={styles.overlayResultado}>
            <View style={styles.cardError}>
              <View style={styles.iconoErrorContainer}>
                <MaterialCommunityIcons name="alert-circle-outline" size={40} color="#D32F2F" />
              </View>
              <Text style={styles.cardErrorTitulo}>
                {lado === 'frente' ? 'No se pudo leer el frente' : 'No se pudo leer el reverso'}
              </Text>
              <Text style={styles.cardErrorTexto}>{errorMensaje}</Text>
              <Pressable
                style={styles.botonReintentar}
                onPress={onReintentar}
                accessibilityRole="button"
                accessibilityLabel="Escanear de nuevo"
              >
                <MaterialCommunityIcons name="camera-retake" size={22} color={colores.blanco} />
                <Text style={styles.botonReintentarTexto}>Escanear de nuevo</Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Controles superiores: zoom a la derecha (sin interferir con el botón de cierre X) */}
        {!procesando && !tieneError && !mostrandoExitoFrente && (
          <View style={[styles.controlesTop, { top: insets.top + 12 }]} pointerEvents="box-none">
            <View style={styles.zoomRow}>
              {zoomOpciones.map((op) => (
                <Pressable
                  key={op.label}
                  style={[styles.botonZoom, zoom === op.valor && styles.botonZoomActivo]}
                  onPress={() => setZoom(op.valor)}
                  accessibilityRole="button"
                  accessibilityLabel={`Zoom ${op.label}`}
                >
                  <Text style={[
                    styles.botonZoomTexto,
                    zoom === op.valor && styles.botonZoomTextoActivo,
                  ]}>
                    {op.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* Controles inferiores: disparador central + linterna a la derecha */}
        {!procesando && !tieneError && !mostrandoExitoFrente && (
          <View style={[styles.controlesBottom, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.filaCaptura}>
              {/* Espaciador izquierdo para mantener el botón de captura perfectamente centrado */}
              <View style={styles.espaciadorCaptura} />

              <Pressable
                style={[styles.botonCaptura, ocupado && styles.botonCapturaDesactivado]}
                onPress={tomarFoto}
                disabled={ocupado}
                accessibilityRole="button"
                accessibilityLabel={`Tomar foto del ${lado} de la tarjeta de propiedad`}
              >
                {capturando
                  ? <ActivityIndicator size="small" color={colores.blanco} />
                  : <View style={styles.botonCapturaInner} />
                }
              </Pressable>

              {/* Botón Linterna trasladado a la parte inferior para fácil acceso con el pulgar */}
              <Pressable
                style={[styles.botonLinterna, linterna && styles.botonLinternaActivo]}
                onPress={() => setLinterna((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={linterna ? 'Apagar linterna' : 'Encender linterna'}
              >
                <MaterialCommunityIcons
                  name={linterna ? 'flashlight' : 'flashlight-off'}
                  size={24}
                  color={linterna ? '#FFD700' : colores.blanco}
                />
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const estilosEsquina: Record<string, object> = {
  topLeft: { top: -2, left: -2 },
  topRight: { top: -2, right: -2, borderLeftWidth: 0, borderRightWidth: 3 },
  bottomLeft: { bottom: -2, left: -2, borderTopWidth: 0, borderBottomWidth: 3 },
  bottomRight: { bottom: -2, right: -2, borderTopWidth: 0, borderLeftWidth: 0, borderRightWidth: 3, borderBottomWidth: 3 },
};

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: '#000' },
  camaraContainer: { flex: 1, position: 'relative' },
  centrado: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colores.fondo },
  sinPermiso: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: colores.fondo },
  sinPermisoTexto: { fontSize: 15, color: colores.textoSuave, textAlign: 'center' },
  botonPermiso: { backgroundColor: colores.azul, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  botonPermisoTexto: { color: colores.blanco, fontWeight: '700', fontSize: 15 },

  overlay: { ...StyleSheet.absoluteFill, flexDirection: 'column' },
  mascaraTop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  filaCentro: { flexDirection: 'row' },
  mascaraLado: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  mascaraBottom: { flex: 1.1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', gap: 6 },

  marco: {
    width: 310,
    height: 195,
    borderRadius: 8,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  marcoLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  marcoLabelTexto: { color: 'rgba(255,255,255,0.95)', fontSize: 11, fontWeight: '700', letterSpacing: 1 },

  esquina: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderColor: colores.celeste,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderRadius: 3,
  },

  instrucciones: { color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center', paddingHorizontal: 16 },
  instruccionesSub: { color: 'rgba(255,255,255,0.75)', fontSize: 12, textAlign: 'center', paddingHorizontal: 20 },

  // Fondo blanco sólido al analizar para indicar que ya no se debe apuntar a la tarjeta
  overlayAnalizando: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  cardAnalizando: {
    backgroundColor: colores.blanco,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    gap: 12,
    width: 300,
  },
  iconoAnalizandoContainer: {
    backgroundColor: '#E8F5E9',
    borderRadius: 50,
    padding: 12,
    marginBottom: 4,
  },
  textoAnalizandoTitulo: { fontSize: 20, fontWeight: '800', color: colores.texto },
  textoAnalizandoSub: { fontSize: 14, color: colores.textoSuave, textAlign: 'center', lineHeight: 20 },
  badgeRetirar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EBF3FC',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginTop: 6,
  },
  badgeRetirarTexto: { fontSize: 13, fontWeight: '700', color: colores.azulProfundo },

  overlayResultado: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 999,
  },
  cardExitoFrente: {
    backgroundColor: colores.blanco,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    width: '100%',
    maxWidth: 320,
    elevation: 10,
  },
  iconoExitoContainer: {
    backgroundColor: '#E8F5E9',
    borderRadius: 50,
    padding: 10,
  },
  cardExitoTitulo: { fontSize: 19, fontWeight: '800', color: colores.texto },
  resumenFrenteBox: {
    width: '100%',
    backgroundColor: colores.fondo,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  resumenFila: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resumenFilaLabel: { fontSize: 13, color: colores.textoSuave, fontWeight: '600' },
  resumenFilaValor: { fontSize: 14, color: colores.azulProfundo, fontWeight: '800' },
  cardExitoInstruccion: {
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 4,
  },
  botonContinuarReverso: {
    backgroundColor: colores.azul,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 6,
  },
  botonContinuarReversoTexto: { color: colores.blanco, fontWeight: '700', fontSize: 15 },
  botonOmitirReverso: {
    paddingVertical: 8,
  },
  botonOmitirReversoTexto: { color: colores.textoSuave, fontSize: 13, textDecorationLine: 'underline' },

  cardError: { backgroundColor: colores.blanco, borderRadius: 20, padding: 28, alignItems: 'center', gap: 14, width: 300, elevation: 8 },
  iconoErrorContainer: { backgroundColor: '#FDECEA', borderRadius: 50, padding: 12 },
  cardErrorTitulo: { fontSize: 17, fontWeight: '700', color: '#B71C1C', textAlign: 'center' },
  cardErrorTexto: { fontSize: 13, color: colores.textoSuave, textAlign: 'center', lineHeight: 19 },
  botonReintentar: { backgroundColor: colores.azul, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  botonReintentarTexto: { color: colores.blanco, fontWeight: '700', fontSize: 14 },

  controlesTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  zoomRow: { flexDirection: 'row', gap: 6 },
  botonZoom: { backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20 },
  botonZoomActivo: { backgroundColor: colores.celeste },
  botonZoomTexto: { color: '#fff', fontSize: 13, fontWeight: '600' },
  botonZoomTextoActivo: { color: colores.azulProfundo },

  controlesBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center' },
  filaCaptura: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 36,
  },
  espaciadorCaptura: {
    width: 48,
    height: 48,
  },
  botonCaptura: { width: 72, height: 72, borderRadius: 36, backgroundColor: colores.blanco, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colores.celeste, elevation: 6 },
  botonCapturaDesactivado: { opacity: 0.4 },
  botonCapturaInner: { width: 52, height: 52, borderRadius: 26, backgroundColor: colores.azul },
  botonLinterna: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonLinternaActivo: {
    backgroundColor: 'rgba(255, 215, 0, 0.25)',
    borderWidth: 1.5,
    borderColor: '#FFD700',
  },
});
