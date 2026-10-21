import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { ErrorInspeccionApp } from '../domain/errores';
import { textoAdvertencias, textoIntento, tituloAngulo } from '../domain/inspeccion';
import type { AnguloVista, TomaVista } from '../domain/tipos';
import { inspeccionApi } from '../infrastructure/inspeccionApi';

// Lo que la revisión necesita de la API: la inicial (por defecto) o la final (HU18).
type ApiRevision = Pick<typeof inspeccionApi, 'url' | 'confirmar'>;

// HU13 · T47 — Revisión de una toma (RF-21, RF-22, RF-45): ver la foto, repetirla o confirmar que «se ve clara». Si el servidor
// detectó avisos de calidad, confirmar exige una aceptación EXPLÍCITA («Usar de todas formas») y queda registrado.
// La foto se muestra desde el archivo local recién tomado o, al retomar una inspección, desde una URL firmada de 180 s.
interface Props {
  servicioId: string;
  angulo: AnguloVista;
  toma: TomaVista;
  // Archivo local de la foto recién tomada; null al retomar una toma ya subida (se pide la URL firmada).
  uriLocal: string | null;
  onConfirmada: () => void;
  onRepetir: () => void;
  onVolver: () => void;
  api?: ApiRevision;
}

// Márgenes de la pantalla (16 a cada lado) y relleno de la tarjeta (10 a cada lado) que no son ancho de la foto.
const ANCHO_NO_UTIL = 52;
const MIN_ALTO_MARCO = 220;
const MAX_ALTO_MARCO = 460;

export function RevisionToma({ servicioId, angulo, toma, uriLocal, onConfirmada, onRepetir, onVolver, api }: Props) {
  const [uriRemota, setUriRemota] = useState<string | null>(null);
  // Proporción de la foto (ancho/alto), conocida al cargarla: la tarjeta se ajusta a ella sin pasar de ciertos límites.
  const [proporcion, setProporcion] = useState<number | null>(null);
  const { width } = useWindowDimensions();
  // Alto del marco = ancho útil de la tarjeta / proporción de la foto (limitada), para que la foto quede SIEMPRE dentro del recuadro.
  const altoMarco = Math.round(Math.min(MAX_ALTO_MARCO, Math.max(MIN_ALTO_MARCO, (width - ANCHO_NO_UTIL) / Math.min(1.8, Math.max(0.6, proporcion ?? 4 / 3)))));
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const [enviandoUi, setEnviandoUi] = useState(false);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  // La referencia responde en el mismo instante; el estado tarda un ciclo y dos toques rápidos enviarían dos confirmaciones.
  const enviando = useRef(false);

  const avisos = textoAdvertencias(toma.problemas);
  const conAvisos = toma.aceptable === false || avisos.length > 0;
  const intento = textoIntento(toma.intento);

  useEffect(() => {
    if (uriLocal) return;
    let vivo = true;
    (api ? api.url(servicioId, toma.id) : inspeccionApi.url(servicioId, toma.id))
      .then((r) => vivo && setUriRemota(r.url))
      .catch((e: unknown) => vivo && setErrorFoto(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos mostrar la foto.'));
    return () => {
      vivo = false;
    };
  }, [api, servicioId, toma.id, uriLocal]);

  const confirmar = async (aceptar: boolean) => {
    if (enviando.current) return;
    enviando.current = true;
    setEnviandoUi(true);
    setErrorAccion(null);
    try {
      await (api ? api.confirmar(servicioId, toma.id, aceptar) : inspeccionApi.confirmar(servicioId, toma.id, aceptar));
      onConfirmada();
    } catch (e) {
      setErrorAccion(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos confirmar la foto. Intenta de nuevo.');
    } finally {
      enviando.current = false;
      setEnviandoUi(false);
    }
  };

  const fuente = uriLocal ?? uriRemota;
  const titulo = tituloAngulo(angulo);

  return (
    <FondoLavado titulo={titulo} subtitulo="" encabezadoFijo sinTarjeta onVolver={enviandoUi ? undefined : onVolver}>
      <View style={styles.tarjetaFoto}>
        <View style={[styles.marco, { height: altoMarco }]}>
          {fuente ? (
            <Image
              source={{ uri: fuente }}
              style={styles.foto}
              resizeMode="contain"
              onLoad={(e) => {
                const { width: w, height: h } = e.nativeEvent.source;
                if (w > 0 && h > 0) setProporcion(w / h);
              }} accessibilityLabel={`Foto de ${titulo}`} />
          ) : errorFoto ? (
            <Text style={styles.errorFoto}>{errorFoto}</Text>
          ) : (
            <ActivityIndicator size="large" color={colores.azul} />
          )}
          {intento !== '' && (
            <View style={styles.chipIntento}>
              <MaterialCommunityIcons name="camera-outline" size={14} color={colores.azul} />
              <Text style={styles.chipTexto}>{intento}</Text>
            </View>
          )}
        </View>
      </View>

      {conAvisos ? (
        <View style={styles.estadoAviso}>
          <View style={styles.estadoTitulo}>
            <MaterialCommunityIcons name="alert-circle" size={22} color={colores.error} />
            <Text style={styles.estadoAvisoTitulo}>Revisa esta foto</Text>
          </View>
          {avisos.map((a) => (
            <View key={a} style={styles.filaAviso}>
              <MaterialCommunityIcons name="circle-small" size={22} color={colores.error} />
              <Text style={styles.avisoTexto}>{a}</Text>
            </View>
          ))}
          <Text style={styles.ayuda}>Lo mejor es repetirla. Si no se puede (por la luz o el lugar), puedes usarla; quedará registrado.</Text>
        </View>
      ) : (
        <View style={styles.estadoBien}>
          <View style={styles.estadoTitulo}>
            <MaterialCommunityIcons name="check-circle" size={22} color={colores.azul} />
            <Text style={styles.estadoBienTitulo}>La foto pasó la revisión</Text>
          </View>
          <Text style={styles.ayuda}>Confirma que el vehículo se ve completo y nítido.</Text>
        </View>
      )}

      {errorAccion ? <Aviso tipo="error" texto={errorAccion} /> : null}

      <View style={styles.botones}>
        <Boton texto="Repetir foto" variante={conAvisos ? 'primario' : 'secundario'} onPress={onRepetir} deshabilitado={enviandoUi} icono="camera-retake" />
        {conAvisos ? (
          <Boton texto="Usar de todas formas" variante="secundario" onPress={() => void confirmar(true)} cargando={enviandoUi} icono="check" />
        ) : (
          <Boton texto="Se ve clara" onPress={() => void confirmar(false)} cargando={enviandoUi} icono="check-circle" />
        )}
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  tarjetaFoto: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 10,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  marco: { alignSelf: 'stretch', borderRadius: radio.tarjeta - 10, backgroundColor: colores.espuma, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  foto: { width: '100%', height: '100%' },
  errorFoto: { ...tipografia.cuerpo, color: colores.error, textAlign: 'center', padding: 16 },
  chipIntento: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colores.blanco,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  chipTexto: { ...tipografia.etiqueta, color: colores.azul },
  estadoBien: { marginTop: 14, backgroundColor: colores.infoFondo, borderRadius: radio.campo, padding: 14, gap: 6 },
  estadoBienTitulo: { ...tipografia.cuerpoFuerte, color: colores.info },
  estadoAviso: { marginTop: 14, backgroundColor: colores.errorFondo, borderRadius: radio.campo, padding: 14, gap: 4 },
  estadoAvisoTitulo: { ...tipografia.cuerpoFuerte, color: colores.error },
  estadoTitulo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filaAviso: { flexDirection: 'row', alignItems: 'center' },
  avisoTexto: { ...tipografia.cuerpo, color: colores.texto, flex: 1 },
  ayuda: { ...tipografia.detalle, color: colores.textoSuave },
  botones: { gap: 12, marginTop: 16 },
});
