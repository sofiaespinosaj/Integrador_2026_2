import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';

export interface FilaResumen {
  etiqueta: string;
  valor: string;
  // Si se pasa, muestra «Editar» para volver al paso donde se escribió ese dato.
  onEditar?: () => void;
}

interface Props {
  filas: FilaResumen[];
  // Texto destacado al final (por ejemplo, la nota de que la entrega es en la misma dirección).
  nota?: string;
}

// Resumen de la solicitud antes de confirmar y, con otras filas, en la pantalla «Solicitud creada».
// El texto largo (dirección, indicaciones) salta de línea: nada se sale de la tarjeta.
export function ResumenSolicitud({ filas, nota }: Props) {
  return (
    <View style={styles.tarjeta}>
      {filas.map((fila) => (
        <View key={fila.etiqueta} style={styles.fila}>
          <View style={styles.encabezadoFila}>
            <Text style={styles.etiqueta}>{fila.etiqueta}</Text>
            {fila.onEditar ? (
              <Pressable onPress={fila.onEditar} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Editar ${fila.etiqueta}`}>
                <Text style={styles.editar}>Editar</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.valor}>{fila.valor}</Text>
        </View>
      ))}
      {nota ? <Text style={styles.nota}>{nota}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.espuma,
    borderRadius: radio.campo,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  fila: { marginBottom: 14 },
  encabezadoFila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  etiqueta: { ...tipografia.etiqueta, color: colores.textoSuave, flexShrink: 1 },
  editar: { ...tipografia.etiqueta, color: colores.azul },
  valor: { ...tipografia.cuerpo, color: colores.texto, marginTop: 2 },
  nota: { ...tipografia.detalle, color: colores.textoSuave },
});
