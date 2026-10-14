import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { ErrorInspeccionApp } from '../domain/errores';
import { textoAdvertencias, textoIntento, tituloAngulo } from '../domain/inspeccion';
import type { AnguloVista, TomaVista } from '../domain/tipos';
import { inspeccionApi } from '../infrastructure/inspeccionApi';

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
}

export function RevisionToma({ servicioId, angulo, toma, uriLocal, onConfirmada, onRepetir, onVolver }: Props) {
  const insets = useSafeAreaInsets();
  const [uriRemota, setUriRemota] = useState<string | null>(null);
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
    inspeccionApi.url(servicioId, toma.id)
      .then((r) => vivo && setUriRemota(r.url))
      .catch((e: unknown) => vivo && setErrorFoto(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos mostrar la foto.'));
    return () => {
      vivo = false;
    };
  }, [servicioId, toma.id, uriLocal]);

  const confirmar = async (aceptar: boolean) => {
    if (enviando.current) return;
    enviando.current = true;
    setEnviandoUi(true);
    setErrorAccion(null);
    try {
      await inspeccionApi.confirmar(servicioId, toma.id, aceptar);
      onConfirmada();
    } catch (e) {
      setErrorAccion(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos confirmar la foto. Intenta de nuevo.');
    } finally {
      enviando.current = false;
      setEnviandoUi(false);
    }
  };

  const fuente = uriLocal ?? uriRemota;

  return (
    <ScrollView style={styles.pantalla} contentContainerStyle={[styles.contenido, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
      <Text style={styles.titulo}>{tituloAngulo(angulo)}</Text>
      {intento !== '' && <Text style={styles.ayuda}>{intento}</Text>}

      <View style={styles.marco}>
        {fuente ? (
          <Image source={{ uri: fuente }} style={styles.foto} resizeMode="contain" accessibilityLabel={`Foto de ${tituloAngulo(angulo)}`} />
        ) : errorFoto ? (
          <Text style={styles.errorFoto}>{errorFoto}</Text>
        ) : (
          <ActivityIndicator size="large" color={colores.azul} />
        )}
      </View>

      {conAvisos ? (
        <View style={styles.avisos}>
          <View style={styles.avisosTitulo}>
            <MaterialCommunityIcons name="alert-circle" size={22} color={colores.error} />
            <Text style={styles.avisosEncabezado}>La foto tiene avisos</Text>
          </View>
          {avisos.map((a) => (
            <Text key={a} style={styles.avisoTexto}>
              {a}
            </Text>
          ))}
          <Text style={styles.ayuda}>Lo mejor es repetirla. Si no se puede (por la luz o el lugar), puedes usarla; quedará registrado.</Text>
        </View>
      ) : (
        <Text style={styles.ayuda}>Revisa que el vehículo se vea completo y nítido.</Text>
      )}

      {errorAccion ? <Aviso tipo="error" texto={errorAccion} /> : null}

      <View style={styles.botones}>
        <Boton texto="Repetir foto" variante={conAvisos ? 'primario' : 'secundario'} onPress={onRepetir} deshabilitado={enviandoUi} icono="camera-retake" />
        {conAvisos ? (
          <Boton texto="Usar de todas formas" variante="secundario" onPress={() => void confirmar(true)} cargando={enviandoUi} icono="check" />
        ) : (
          <Boton texto="Se ve clara" onPress={() => void confirmar(false)} cargando={enviandoUi} icono="check-circle" />
        )}
        <Boton texto="Volver a la lista" variante="secundario" onPress={onVolver} deshabilitado={enviandoUi} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { paddingHorizontal: 20, gap: 14 },
  titulo: { ...tipografia.seccion, color: colores.texto },
  ayuda: { ...tipografia.detalle, color: colores.textoSuave },
  marco: { minHeight: 240, borderRadius: radio.tarjeta, backgroundColor: colores.espuma, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  foto: { width: '100%', height: 280 },
  errorFoto: { ...tipografia.cuerpo, color: colores.error, textAlign: 'center', padding: 16 },
  avisos: { backgroundColor: colores.errorFondo, borderRadius: radio.campo, padding: 14, gap: 8 },
  avisosTitulo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avisosEncabezado: { ...tipografia.cuerpoFuerte, color: colores.error },
  avisoTexto: { ...tipografia.cuerpo, color: colores.texto },
  botones: { gap: 12, marginTop: 4 },
});
