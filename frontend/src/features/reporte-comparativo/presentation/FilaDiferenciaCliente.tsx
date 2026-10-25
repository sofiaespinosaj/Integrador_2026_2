import { StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { MarcaHallazgo } from '@/features/reporte-inicial/presentation/MarcaHallazgo';
import { etiquetaAccesibleDiferenciaCliente, tituloDiferenciaCliente, type MarcaDiferencia } from '../domain/respuestaCliente';
import type { DiferenciaCliente } from '../domain/tipos';

// HU19 · T57 · RH19-41, RH19-42, RH19-45 — Una diferencia que el conductor CONFIRMÓ, vista por el CLIENTE: qué daño, de qué categoría («Ya estaba en el reporte inicial», «Posible
// daño nuevo», «Alteración de pintura») y lo que escribió el conductor. Mientras el cliente puede responder, al pie puede señalarla con «No coincide» y un comentario corto (es solo
// borrador hasta que responde). Una vez respondido, se ve lo que señaló. Nunca la IA, la confianza ni lo que el conductor descartó: el servidor no lo manda.
interface Props {
  diferencia: DiferenciaCliente;
  numero: number;
  anguloEtiqueta: string;
  // Presente solo mientras el cliente puede responder.
  marca?: MarcaDiferencia;
  deshabilitado?: boolean;
  onCambiarMarca?: (marca: MarcaDiferencia) => void;
}

export function FilaDiferenciaCliente({ diferencia: d, numero, anguloEtiqueta, marca, deshabilitado = false, onCambiarMarca }: Props) {
  return (
    <View style={styles.fila}>
      {/* Texto de la fila: un solo bloque para el lector de pantalla, cuya etiqueta EMPIEZA por el título visible. */}
      <View style={styles.textos} accessible accessibilityLabel={etiquetaAccesibleDiferenciaCliente(d, numero, anguloEtiqueta)}>
        <Text style={styles.titulo}>{tituloDiferenciaCliente(d, numero)}</Text>
        {d.categoriaEtiqueta ? <Text style={styles.categoria}>{d.categoriaEtiqueta}</Text> : null}
        {d.comentario ? <Text style={styles.detalle}>{`Tu conductor anotó: ${d.comentario}`}</Text> : null}
        {d.clienteTeniaObservaciones ? <Text style={styles.detalle}>Marcaste este daño como «no coincide» en el reporte inicial.</Text> : null}
        {d.marcaCliente ? <Text style={styles.senalada}>Señalaste esta diferencia</Text> : null}
        {d.comentarioCliente ? <Text style={styles.detalle}>{`Tu comentario: ${d.comentarioCliente}`}</Text> : null}
      </View>
      {marca && onCambiarMarca ? (
        <MarcaHallazgo marca={{ noCoincide: marca.marcada, comentario: marca.comentario }} deshabilitado={deshabilitado} onCambiar={(m) => onCambiarMarca({ marcada: m.noCoincide, comentario: m.comentario })} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: { gap: 10, backgroundColor: colores.blanco, borderRadius: radio.campo, borderWidth: 1, borderColor: colores.borde, padding: 14 },
  textos: { gap: 2 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  categoria: { ...tipografia.etiqueta, color: colores.info },
  detalle: { ...tipografia.detalle, color: colores.textoSuave },
  senalada: { ...tipografia.etiqueta, color: colores.error },
});
