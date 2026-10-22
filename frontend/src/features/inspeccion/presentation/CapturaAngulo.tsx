import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { textoIntento, textoRotacion, tituloAngulo } from '../domain/inspeccion';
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
  // HU18: ayuda visual junto a la cámara (foto inicial de guía) y una acción extra (excepción). Sin ellas, la captura es la de siempre.
  guia?: ReactNode;
  accionSecundaria?: ReactNode;
}

const OBTURADOR = 76;
// Ancho del panel lateral (flecha, título, instrucción y obturador) cuando el celular está en horizontal.
const PANEL_LATERAL = 230;
// Con guía o acción extra (inspección final) el panel necesita más ancho para poner guía y acciones en una fila.
const PANEL_LATERAL_EXTRAS = 300;

export function CapturaAngulo({ angulo, estado, onCapturada, onReintentar, onTomarOtra, onVolver, guia, accionSecundaria }: Props) {
  const [permiso, pedirPermiso] = useCameraPermissions();
  const [lista, setLista] = useState(false);
  // Linterna (la luz del celular encendida mientras se encuadra). Apagada al entrar; se apaga sola mientras se prepara o sube la foto.
  const [linterna, setLinterna] = useState(false);
  const camara = useRef<CameraView>(null);
  // La referencia responde en el mismo instante; el estado tarda un ciclo y dos toques rápidos dispararían dos fotos.
  const capturando = useRef(false);
  const insets = useSafeAreaInsets();
  // La pantalla gira sola con el celular (lo habilita la ruta). Con el celular de lado no hay barra superior: la cámara ocupa toda la
  // altura y la flecha, el título, la instrucción y el obturador van en un panel a la derecha; la silueta se centra en la cámara.
  const { width, height } = useWindowDimensions();
  const horizontal = width > height;
  const conExtras = Boolean(guia || accionSecundaria);
  const anchoPanel = (conExtras ? PANEL_LATERAL_EXTRAS : PANEL_LATERAL) + insets.right;
  // Solo con guía o acción extra (inspección final): el pie es más alto y tapa parte de la cámara, así que se miden el encabezado y el pie para
  // centrar la silueta en lo que SÍ se ve. La inspección inicial conserva su posición y tamaño de siempre.
  const [altoEncabezado, setAltoEncabezado] = useState(0);
  const [altoPie, setAltoPie] = useState(0);
  const altoVisible = height - altoEncabezado - altoPie;
  const anchoSilueta = horizontal ? Math.min(460, (width - anchoPanel) * 0.72) : conExtras ? Math.min(260, Math.max(120, altoVisible * 0.9)) : 260;

  const ocupado = estado.fase === 'preparando' || estado.fase === 'subiendo';
  const mostrandoResultado = estado.fase !== 'inactiva';
  // Solo con el celular en vertical y en los ángulos apaisados; la app no puede leer el bloqueo de rotación del sistema.
  const avisoGiro = textoRotacion(angulo.orientacion, Platform.OS);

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

  const cabecera = (
    <>
      <Pressable onPress={onVolver} accessibilityRole="button" accessibilityLabel="Volver a la lista de ángulos" style={styles.atras}>
        <MaterialCommunityIcons name="arrow-left" size={26} color={colores.blanco} />
      </Pressable>
      <View style={styles.encabezadoTexto}>
        <Text style={styles.tituloCamara}>{tituloAngulo(angulo)}</Text>
        {textoIntento(angulo.intento) !== '' && <Text style={styles.subtituloCamara}>{textoIntento(angulo.intento)}</Text>}
      </View>
    </>
  );

  const guiaVisible = !mostrandoResultado && guia;
  const accionVisible = !mostrandoResultado && accionSecundaria;

  // Con guía o acción extra (inspección final) el pie las pone en una fila con el obturador; sin ellas, el obturador va solo.
  const hayExtras = !mostrandoResultado && Boolean(guia || accionSecundaria);

  const botonLinterna = !mostrandoResultado && (
    <Pressable
      onPress={() => setLinterna((encendida) => !encendida)}
      accessibilityRole="switch"
      accessibilityLabel="Linterna"
      accessibilityState={{ checked: linterna }}
      style={({ pressed }) => [styles.linterna, linterna && styles.linternaEncendida, pressed && styles.obturadorPresionado]}
    >
      <MaterialCommunityIcons name={linterna ? 'flashlight' : 'flashlight-off'} size={24} color={linterna ? colores.texto : colores.blanco} />
      <Text style={[styles.linternaTexto, linterna && styles.linternaTextoEncendida]}>Linterna</Text>
    </Pressable>
  );

  const obturador = !mostrandoResultado && (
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
  );

  return (
    <View style={styles.pantalla}>
      <CameraView
        ref={camara}
        style={horizontal ? [styles.camaraLateral, { right: anchoPanel }] : StyleSheet.absoluteFill}
        facing="back"
        autofocus="on"
        enableTorch={linterna && !mostrandoResultado}
        onCameraReady={() => setLista(true)}
      />

      <View style={[styles.guia, horizontal ? { right: anchoPanel } : conExtras ? { top: altoEncabezado, bottom: altoPie } : undefined]} pointerEvents="none">
        <SiluetaAngulo silueta={angulo.silueta} ancho={anchoSilueta} />
      </View>

      {horizontal ? (
        <View style={[styles.panel, { width: anchoPanel, paddingRight: insets.right + 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.cabeceraLateral}>{cabecera}</View>
          <Text style={styles.instruccion}>{angulo.instruccion}</Text>
          {conExtras ? (
            <View style={styles.filaLateral}>
              <View style={styles.lado}>{guiaVisible}</View>
              <View style={styles.columnaAcciones}>
                {accionVisible}
                {botonLinterna}
              </View>
            </View>
          ) : null}
          <View style={styles.obturadorLateral}>
            {conExtras ? null : botonLinterna}
            {obturador}
          </View>
        </View>
      ) : (
        <>
          <View style={[styles.encabezado, { paddingTop: insets.top + 8 }]} onLayout={conExtras ? (e) => setAltoEncabezado(e.nativeEvent.layout.height) : undefined}>
            {cabecera}
            {botonLinterna}
          </View>
          <View style={[styles.pie, { paddingBottom: insets.bottom + 16 }]} onLayout={conExtras ? (e) => setAltoPie(e.nativeEvent.layout.height) : undefined}>
            <Text style={styles.instruccion}>{angulo.instruccion}</Text>
            {avisoGiro && <Text style={styles.sugerencia}>{avisoGiro}</Text>}
            {hayExtras ? (
              <View style={styles.filaAcciones}>
                <View style={styles.lado}>{guiaVisible}</View>
                {obturador}
                <View style={styles.lado}>{accionVisible}</View>
              </View>
            ) : (
              obturador
            )}
          </View>
        </>
      )}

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
  camaraLateral: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  encabezado: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingBottom: 12, backgroundColor: colores.texto },
  atras: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  encabezadoTexto: { flex: 1 },
  tituloCamara: { ...tipografia.seccion, color: colores.blanco },
  subtituloCamara: { ...tipografia.detalle, color: colores.celeste },
  guia: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pie: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: 10, paddingTop: 14, paddingHorizontal: 20, backgroundColor: colores.texto },
  panel: { position: 'absolute', top: 0, right: 0, bottom: 0, paddingLeft: 16, justifyContent: 'space-between', backgroundColor: colores.texto },
  cabeceraLateral: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filaAcciones: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lado: { width: 112, alignItems: 'center', justifyContent: 'center' },
  filaLateral: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  columnaAcciones: { width: 112, alignItems: 'center', gap: 8 },
  obturadorLateral: { alignItems: 'center', gap: 16 },
  linterna: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radio.campo },
  linternaEncendida: { backgroundColor: colores.celeste },
  linternaTexto: { ...tipografia.detalle, color: colores.blanco },
  linternaTextoEncendida: { color: colores.texto },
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
