import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useOrientacionCaptura } from '../application/useOrientacionCaptura';
import { textoIntento, tituloAngulo } from '../domain/inspeccion';
import type { EstadoSubida } from '../domain/subida';
import type { AnguloVista } from '../domain/tipos';
import { OPCIONES_CAPTURA } from '../infrastructure/prepararFoto';
import { SiluetaAngulo } from './SiluetaAngulo';

// HU13 · T46 — Captura de UN ángulo: cámara con la silueta encima y la instrucción (RF-44). La app solo captura; la subida, el
// reintento con la misma claveToma y los estados los lleva useSubirToma (le llega por `estado`). La calidad la mide el servidor.
interface Props {
  angulo: AnguloVista;
  estado: EstadoSubida;
  onCapturada: (foto: { uri: string; ancho: number; alto: number }) => void;
  onReintentar: () => void;
  // Descarta lo capturado y vuelve a la cámara.
  onTomarOtra: () => void;
  onVolver: () => void;
}

const OBTURADOR = 76;
// Ancho del panel lateral (instrucción y obturador) cuando la cámara está en horizontal.
const PANEL_LATERAL = 220;

export function CapturaAngulo({ angulo, estado, onCapturada, onReintentar, onTomarOtra, onVolver }: Props) {
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [lista, setLista] = useState(false);
  const camara = useRef<CameraView>(null);
  // La referencia responde en el mismo instante; el estado tarda un ciclo y dos toques rápidos dispararían dos fotos.
  const capturando = useRef(false);
  const insets = useSafeAreaInsets();
  useOrientacionCaptura(angulo.orientacion);
  const { width, height } = useWindowDimensions();
  // Con el celular de lado, la instrucción y el obturador pasan a un panel a la derecha y la silueta ocupa el resto.
  const horizontal = width > height;
  const anchoUtil = horizontal ? width - PANEL_LATERAL - insets.left : width;
  const anchoSilueta = horizontal ? Math.min(420, anchoUtil * 0.7) : 260;

  const ocupado = estado.fase === 'preparando' || estado.fase === 'subiendo';
  const mostrandoResultado = estado.fase !== 'inactiva';

  const tomar = async () => {
    if (capturando.current) return;
    if (ocupado || !lista || !camara.current) return;
    capturando.current = true;
    try {
      const foto = await camara.current.takePictureAsync(OPCIONES_CAPTURA);
      if (foto?.uri) onCapturada({ uri: foto.uri, ancho: foto.width, alto: foto.height });
    } finally {
      capturando.current = false;
    }
  };

  if (!permiso) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
      </View>
    );
  }

  if (!permiso.granted) {
    return (
      <View style={[styles.centrado, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <MaterialCommunityIcons name="camera-off" size={52} color={colores.textoSuave} />
        <View style={styles.bloque}>
          <Text style={styles.titulo}>Necesitamos la cámara</Text>
          <Text style={styles.cuerpo}>Sin acceso a la cámara no se puede fotografiar el vehículo. Las fotos solo se usan para documentar su estado.</Text>
          <Boton texto="Permitir cámara" onPress={() => void pedirPermiso()} icono="camera" />
          <Boton texto="Volver a la lista" variante="secundario" onPress={onVolver} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.pantalla}>
      <CameraView
        ref={camara}
        style={StyleSheet.absoluteFill}
        facing="back"
        autofocus="on"
        onCameraReady={() => setLista(true)}
      />

      <View style={[styles.encabezado, horizontal && { right: PANEL_LATERAL + insets.right, paddingLeft: insets.left + 12, paddingTop: 8 }, !horizontal && { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={onVolver} accessibilityRole="button" accessibilityLabel="Volver a la lista de ángulos" style={styles.atras}>
          <MaterialCommunityIcons name="arrow-left" size={26} color={colores.blanco} />
        </Pressable>
        <View style={styles.encabezadoTexto}>
          <Text style={styles.tituloCamara}>{tituloAngulo(angulo)}</Text>
          {textoIntento(angulo.intento) !== '' && <Text style={styles.subtituloCamara}>{textoIntento(angulo.intento)}</Text>}
        </View>
      </View>

      <View style={[styles.guia, horizontal && { right: PANEL_LATERAL + insets.right, left: insets.left }]} pointerEvents="none">
        <SiluetaAngulo silueta={angulo.silueta} ancho={anchoSilueta} />
      </View>

      <View
        style={[
          styles.pie,
          horizontal ? [styles.pieLateral, { paddingRight: insets.right + 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }] : { paddingBottom: insets.bottom + 16 },
        ]}
      >
        <Text style={styles.instruccion}>{angulo.instruccion}</Text>
        {angulo.orientacion === 'apaisada' && !horizontal && (
          <Text style={styles.sugerencia}>Sostén el celular en horizontal para que la foto salga completa.</Text>
        )}

        {!mostrandoResultado && (
          <Pressable
            onPress={() => void tomar()}
            disabled={!lista}
            accessibilityRole="button"
            accessibilityLabel={`Tomar la foto de ${tituloAngulo(angulo)}`}
            accessibilityState={{ disabled: !lista }}
            style={({ pressed }) => [styles.obturador, !lista && styles.obturadorInactivo, pressed && styles.obturadorPresionado]}
          >
            <View style={styles.obturadorInterior} />
          </Pressable>
        )}
      </View>

      {mostrandoResultado && (
        <View style={styles.cortina}>
          {estado.fase === 'preparando' && (
            <>
              <ActivityIndicator size="large" color={colores.blanco} />
              <Text style={styles.cortinaTexto}>Preparando la foto…</Text>
            </>
          )}
          {estado.fase === 'subiendo' && (
            <>
              <ActivityIndicator size="large" color={colores.blanco} />
              <Text style={styles.cortinaTexto}>Subiendo la foto{estado.intento > 1 ? ` (intento ${estado.intento})` : ''}…</Text>
              <Text style={styles.cortinaAyuda}>Si se corta el internet, la foto sigue en tu celular y se reintenta.</Text>
            </>
          )}
          {estado.fase === 'error' && (
            <>
              <MaterialCommunityIcons name="alert-circle" size={44} color={colores.blanco} />
              <Text style={styles.cortinaTexto}>{estado.error?.mensaje ?? 'No pudimos subir la foto.'}</Text>
              <View style={styles.bloque}>
                {estado.error?.reintentable ? <Boton texto="Reintentar" onPress={onReintentar} icono="reload" /> : null}
                <Boton texto="Tomar otra" variante="secundario" onPress={onTomarOtra} icono="camera" />
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.texto },
  centrado: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colores.fondo },
  bloque: { alignSelf: 'stretch', gap: 16 },
  titulo: { ...tipografia.seccion, color: colores.texto, textAlign: 'center' },
  cuerpo: { ...tipografia.cuerpo, color: colores.textoSuave, textAlign: 'center' },
  encabezado: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingBottom: 12, backgroundColor: colores.texto },
  atras: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  encabezadoTexto: { flex: 1 },
  tituloCamara: { ...tipografia.seccion, color: colores.blanco },
  subtituloCamara: { ...tipografia.detalle, color: colores.celeste },
  guia: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pie: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 10, paddingTop: 14, paddingHorizontal: 20, backgroundColor: colores.texto },
  pieLateral: { top: 0, left: undefined, width: PANEL_LATERAL, justifyContent: 'center', gap: 18 },
  instruccion: { ...tipografia.cuerpoFuerte, color: colores.blanco, textAlign: 'center' },
  sugerencia: { ...tipografia.ayuda, color: colores.celeste, textAlign: 'center' },
  obturador: { width: OBTURADOR, height: OBTURADOR, borderRadius: OBTURADOR / 2, borderWidth: 4, borderColor: colores.blanco, alignItems: 'center', justifyContent: 'center' },
  obturadorInactivo: { opacity: 0.4 },
  obturadorPresionado: { opacity: 0.7 },
  obturadorInterior: { width: OBTURADOR - 20, height: OBTURADOR - 20, borderRadius: (OBTURADOR - 20) / 2, backgroundColor: colores.blanco },
  cortina: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colores.azulProfundo },
  cortinaTexto: { ...tipografia.cuerpoFuerte, color: colores.blanco, textAlign: 'center', borderRadius: radio.campo },
  cortinaAyuda: { ...tipografia.ayuda, color: colores.celeste, textAlign: 'center' },
});
