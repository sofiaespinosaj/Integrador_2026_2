import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useUrlFoto } from '../application/useUrlFoto';
import { esBajaConfianza, etiquetaFoto, type HallazgoNumerado } from '../domain/hallazgos';
import type { FotoVista } from '../domain/tipos';
import { VisorFoto } from './VisorFoto';
import { ZonaAproximada } from './ZonaAproximada';

// HU15 · T35 · RH15-63, RH15-68 — Una foto del reporte con las zonas APROXIMADAS de sus hallazgos encima (punteadas y con rótulo). La foto se pide por URL
// firmada de vida corta (nunca una ruta de Storage) y las zonas se dibujan sobre un contenedor con la MISMA proporción que la foto, para que coincidan.
// Las zonas se ocultan al lector de pantalla: el detalle está en la lista de hallazgos, que es la alternativa en texto.
interface Props {
  servicioId: string;
  foto: FotoVista;
  // Hallazgos de esta foto con su número global (los descartados no se dibujan).
  hallazgos: readonly HallazgoNumerado[];
  // «Agregar hallazgo aquí»: solo cuando el conductor puede agregar.
  onAgregar?: () => void;
}

const PROPORCION_INICIAL = 4 / 3;

export function FotoConZonas({ servicioId, foto, hallazgos, onAgregar }: Props) {
  const { uri, estado, reintentar } = useUrlFoto(servicioId, foto.fotoId);
  const [proporcion, setProporcion] = useState(PROPORCION_INICIAL);
  const [visorAbierto, setVisorAbierto] = useState(false);
  const dibujables = hallazgos.filter((n) => n.hallazgo.estado !== 'descartado' && n.hallazgo.zona !== undefined);
  const hayBaja = dibujables.some((n) => esBajaConfianza(n.hallazgo));

  return (
    <View style={styles.tarjeta}>
      <Text style={styles.titulo}>{foto.etiqueta}</Text>

      <View style={[styles.marco, { aspectRatio: proporcion }]} accessible accessibilityRole="image" accessibilityLabel={etiquetaFoto(foto.etiqueta, dibujables.length)}>
        {uri !== null ? (
          <>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisorAbierto(true)} accessible={false}>
            <Image
              source={{ uri }}
              style={StyleSheet.absoluteFill}
              resizeMode="stretch"
              onLoad={(e) => {
                const { width, height } = e.nativeEvent.source;
                if (width > 0 && height > 0) setProporcion(width / height);
              }}
            />
            </Pressable>
            {dibujables.map(({ hallazgo, numero }) =>
              hallazgo.zona ? <ZonaAproximada key={hallazgo.id} zona={hallazgo.zona} numero={numero} baja={esBajaConfianza(hallazgo)} /> : null,
            )}
          </>
        ) : estado === 'error' ? (
          <View style={styles.centro}>
            <Text style={styles.ayuda}>No pudimos mostrar esta foto.</Text>
            <Pressable onPress={reintentar} accessibilityRole="button" accessibilityLabel="Reintentar" style={({ pressed }) => [styles.reintentar, pressed && styles.presionado]}>
              <MaterialCommunityIcons name="reload" size={20} color={colores.azul} />
              <Text style={styles.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.centro}>
            <ActivityIndicator color={colores.azul} />
            <Text style={styles.ayuda}>Cargando foto…</Text>
          </View>
        )}
      </View>

      {dibujables.length > 0 ? (
        <Text style={styles.pie}>
          {hayBaja
            ? 'Las marcas son aproximadas: el número es el de la lista de abajo y «?» significa que la IA no está segura.'
            : 'Las marcas son aproximadas: el número es el de la lista de abajo.'}
        </Text>
      ) : null}

      {uri !== null ? (
        <Pressable onPress={() => setVisorAbierto(true)} accessibilityRole="button" accessibilityLabel={`Ver en grande ${foto.etiqueta}`} style={({ pressed }) => [styles.ampliar, pressed && styles.presionado]}>
          <MaterialCommunityIcons name="magnify-plus-outline" size={20} color={colores.azul} />
          <Text style={styles.agregarTexto}>Ver en grande</Text>
        </Pressable>
      ) : null}

      {uri !== null ? (
        <VisorFoto visible={visorAbierto} onCerrar={() => setVisorAbierto(false)} uri={uri} proporcion={proporcion} etiqueta={foto.etiqueta} dibujables={dibujables} />
      ) : null}

      {onAgregar ? (
        <Pressable onPress={onAgregar} accessibilityRole="button" accessibilityLabel={`Agregar hallazgo aquí, en ${foto.etiqueta}`} style={({ pressed }) => [styles.agregar, pressed && styles.presionado]}>
          <MaterialCommunityIcons name="plus-circle-outline" size={20} color={colores.azul} />
          <Text style={styles.agregarTexto}>Agregar hallazgo aquí</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: { gap: 10, backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  marco: { width: '100%', borderRadius: radio.campo, overflow: 'hidden', backgroundColor: colores.espuma },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12 },
  ayuda: { ...tipografia.detalle, color: colores.textoSuave },
  pie: { ...tipografia.ayuda, color: colores.textoSuave },
  reintentar: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  reintentarTexto: { ...tipografia.etiqueta, color: colores.azul },
  agregar: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  agregarTexto: { ...tipografia.etiqueta, color: colores.azul },
  ampliar: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  presionado: { opacity: 0.85 },
});
