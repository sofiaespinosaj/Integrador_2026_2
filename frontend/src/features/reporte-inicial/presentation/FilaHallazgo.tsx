import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { esBajaConfianza, estaRevisado, etiquetaAccesibleHallazgo, etiquetaEstadoHallazgo, tituloHallazgo, ubicacionDeHallazgo } from '../domain/hallazgos';
import { textoBanda } from '../domain/textos';
import type { HallazgoVista } from '../domain/tipos';

// HU15 · T34 · RH15-63, RH15-65, RH15-68 — Una fila de la lista de hallazgos. Es la ALTERNATIVA en texto de la zona dibujada sobre la foto: dice qué daño, en
// qué parte aproximada, con qué confianza y en qué estado. En auditoría el conductor la confirma o la descarta (los dos botones son de al menos 44 dp y su
// etiqueta accesible empieza por el texto visible). La confianza baja se distingue con un ícono y un texto, no solo con el color. `pie` deja a la pantalla
// del cliente añadir lo suyo («No coincide», comentario) sin duplicar la fila.
interface Props {
  hallazgo: HallazgoVista;
  // Posición en la lista; la misma que lleva la zona sobre la foto.
  numero: number;
  // El nombre de la foto donde está (Frente, Trasera…); se muestra en el título.
  fotoEtiqueta?: string | null;
  // true = el conductor puede confirmar o descartar.
  auditable: boolean;
  // Hay una operación en curso: deshabilita los botones.
  ocupado?: boolean;
  onConfirmar?: () => void;
  onDescartar?: () => void;
  pie?: ReactNode;
}

export function FilaHallazgo({ hallazgo, numero, fotoEtiqueta, auditable, ocupado = false, onConfirmar, onDescartar, pie }: Props) {
  const titulo = tituloHallazgo(hallazgo, numero, fotoEtiqueta);
  const baja = esBajaConfianza(hallazgo);
  const banda = textoBanda(hallazgo.banda);
  const confirmado = hallazgo.estado === 'confirmado';
  const descartado = hallazgo.estado === 'descartado';
  const revisado = estaRevisado(hallazgo);
  // Ya contestado: los botones quedan deshabilitados; «Cambiar respuesta» los vuelve a habilitar por si se equivocó.
  const [cambiando, setCambiando] = useState(false);
  const bloqueado = ocupado || (revisado && !cambiando);
  const contestar = (accion?: () => void) => {
    setCambiando(false);
    accion?.();
  };

  return (
    <View style={[styles.fila, baja && !revisado && styles.filaBaja, revisado && styles.filaRevisada]}>
      {revisado ? (
        <View style={styles.revisado}>
          <MaterialCommunityIcons name="check-decagram" size={16} color={colores.textoSuave} />
          <Text style={styles.revisadoTexto}>Revisado</Text>
        </View>
      ) : null}
      {/* Texto de la fila: un solo bloque para el lector de pantalla, cuya etiqueta EMPIEZA por el título visible. */}
      <View style={styles.textos} accessible accessibilityLabel={etiquetaAccesibleHallazgo(hallazgo, numero, fotoEtiqueta)}>
        <Text style={[styles.titulo, descartado && styles.tituloDescartado]}>{titulo}</Text>
        <Text style={styles.detalle}>{ubicacionDeHallazgo(hallazgo)}</Text>
        {banda !== null && (
          <View style={styles.banda}>
            {baja && <MaterialCommunityIcons name="alert-circle-outline" size={16} color={colores.error} />}
            <Text style={[styles.detalle, baja && styles.bandaBaja]}>{banda}</Text>
          </View>
        )}
        <Text style={styles.estado}>{etiquetaEstadoHallazgo(hallazgo.estado, hallazgo.origen)}</Text>
        {hallazgo.descripcion ? <Text style={styles.detalle}>{hallazgo.descripcion}</Text> : null}
        {hallazgo.comentario ? <Text style={styles.detalle}>{`Comentario: ${hallazgo.comentario}`}</Text> : null}
        {hallazgo.noCoincide ? <Text style={styles.noCoincide}>El cliente marcó que no coincide</Text> : null}
        {hallazgo.comentarioCliente ? <Text style={styles.detalle}>{`Cliente: ${hallazgo.comentarioCliente}`}</Text> : null}
      </View>

      {auditable && (
        <View style={styles.botones}>
          <Pressable
            onPress={() => contestar(onConfirmar)}
            disabled={bloqueado}
            accessibilityRole="button"
            accessibilityLabel={`Confirmar hallazgo ${numero}`}
            accessibilityState={{ disabled: bloqueado, selected: confirmado }}
            style={({ pressed }) => [styles.boton, confirmado && styles.botonActivo, bloqueado && styles.botonInactivo, pressed && styles.presionado]}
          >
            <MaterialCommunityIcons name={confirmado ? 'check-circle' : 'check-circle-outline'} size={20} color={confirmado ? colores.blanco : colores.azul} />
            <Text style={[styles.botonTexto, confirmado && styles.botonTextoActivo]}>Confirmar</Text>
          </Pressable>
          <Pressable
            onPress={() => contestar(onDescartar)}
            disabled={bloqueado}
            accessibilityRole="button"
            accessibilityLabel={`Descartar hallazgo ${numero}`}
            accessibilityState={{ disabled: bloqueado, selected: descartado }}
            style={({ pressed }) => [styles.boton, descartado && styles.botonActivo, bloqueado && styles.botonInactivo, pressed && styles.presionado]}
          >
            <MaterialCommunityIcons name={descartado ? 'close-circle' : 'close-circle-outline'} size={20} color={descartado ? colores.blanco : colores.azul} />
            <Text style={[styles.botonTexto, descartado && styles.botonTextoActivo]}>Descartar</Text>
          </Pressable>
          {revisado && !cambiando && (
            <Pressable
              onPress={() => setCambiando(true)}
              disabled={ocupado}
              accessibilityRole="button"
              accessibilityLabel={`Cambiar respuesta del hallazgo ${numero}`}
              style={({ pressed }) => [styles.cambiar, pressed && styles.presionado]}
            >
              <MaterialCommunityIcons name="pencil-outline" size={18} color={colores.azul} />
              <Text style={styles.botonTexto}>Cambiar respuesta</Text>
            </Pressable>
          )}
        </View>
      )}
      {pie}
    </View>
  );
}

const styles = StyleSheet.create({
  fila: {
    gap: 10,
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
  // Confianza baja: borde más grueso y del color de error, además del ícono y del texto.
  filaBaja: { borderWidth: 2, borderColor: colores.error },
  // Ya contestado (confirmado o descartado): fondo gris claro y borde punteado, sin bajar el contraste del texto; el descartado además va tachado.
  filaRevisada: { backgroundColor: colores.fondo, borderStyle: 'dashed', borderColor: colores.textoSuave },
  revisado: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  revisadoTexto: { ...tipografia.etiqueta, color: colores.textoSuave },
  textos: { gap: 2 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  tituloDescartado: { textDecorationLine: 'line-through' },
  detalle: { ...tipografia.detalle, color: colores.textoSuave },
  banda: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bandaBaja: { ...tipografia.etiqueta, color: colores.error },
  estado: { ...tipografia.etiqueta, color: colores.info },
  noCoincide: { ...tipografia.etiqueta, color: colores.error },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  boton: {
    minHeight: 44,
    minWidth: 44,
    flexGrow: 1,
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
  botonActivo: { backgroundColor: colores.azul },
  cambiar: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12 },
  botonInactivo: { opacity: 0.5 },
  presionado: { opacity: 0.85 },
  botonTexto: { ...tipografia.etiqueta, color: colores.azul },
  botonTextoActivo: { color: colores.blanco },
});
