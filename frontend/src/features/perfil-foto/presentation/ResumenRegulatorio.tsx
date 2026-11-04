import { StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { rotuloDe, textoPie, type ResumenVista } from '../domain/resumen';

interface Props {
  resumen: ResumenVista;
}

// HU44 · T-24 · RF-08, RF-09 — Resumen de verificación del conductor: pinta lo que llega del servidor, SIN textos propios. El rótulo
// «Información de demostración» solo aparece cuando el servidor indica que es simulado.
export function ResumenRegulatorio({ resumen }: Props) {
  const rotulo = rotuloDe(resumen);
  return (
    <View style={styles.caja} accessibilityLabel="Resumen de verificación del conductor">
      {rotulo ? (
        <View style={styles.rotulo}>
          <Text style={styles.rotuloTexto}>{rotulo}</Text>
        </View>
      ) : null}
      {resumen.items.map((item) => (
        <View key={`${item.fuente}-${item.etiqueta}`} style={styles.fila}>
          <Text style={styles.etiqueta}>{item.etiqueta}</Text>
          <Text style={styles.valor}>{item.valor}</Text>
        </View>
      ))}
      <Text style={styles.pie}>{textoPie(resumen)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { alignSelf: 'stretch', gap: 8, padding: 14, borderRadius: radio.campo, backgroundColor: colores.fondo, borderWidth: 1, borderColor: colores.borde },
  rotulo: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, backgroundColor: colores.alertaFondo, borderWidth: 1, borderColor: colores.alertaBorde },
  rotuloTexto: { ...tipografia.ayuda, color: colores.alertaTexto, fontWeight: '700' },
  fila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  etiqueta: { ...tipografia.detalle, color: colores.textoSuave, flexShrink: 1 },
  valor: { ...tipografia.etiqueta, color: colores.texto, flexShrink: 1, textAlign: 'right' },
  pie: { ...tipografia.ayuda, color: colores.textoSuave, marginTop: 2 },
});
