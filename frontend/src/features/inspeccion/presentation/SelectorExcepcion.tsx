import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { MotivoExcepcion } from '../domain/tiposFinal';

// HU18 · T31 — Excepción de un ángulo: el conductor elige UN motivo de una lista cerrada que entrega el servidor (D6). No hay texto libre.
// El padre registra la excepción; aquí solo se elige y se muestra el error si el servidor la rechaza.
interface Props {
  titulo: string;
  motivos: readonly MotivoExcepcion[];
  enviando: boolean;
  error: string | null;
  onElegir: (codigo: string) => void;
  onCancelar: () => void;
}

export function SelectorExcepcion({ titulo, motivos, enviando, error, onElegir, onCancelar }: Props) {
  return (
    <View style={styles.caja}>
      <Text style={styles.titulo}>¿Por qué no se puede tomar la foto de {titulo}?</Text>
      <Text style={styles.ayuda}>Elige el motivo. Queda registrado y administración lo puede ver.</Text>

      {error ? <Aviso tipo="error" texto={error} /> : null}

      {motivos.length === 0 ? (
        <Text style={styles.ayuda}>No pudimos cargar los motivos. Vuelve a la lista e inténtalo de nuevo.</Text>
      ) : (
        motivos.map((m) => (
          <Pressable
            key={m.codigo}
            onPress={() => onElegir(m.codigo)}
            disabled={enviando}
            accessibilityRole="button"
            accessibilityLabel={m.texto}
            accessibilityState={{ disabled: enviando }}
            style={({ pressed }) => [styles.motivo, pressed && styles.presionado, enviando && styles.inactivo]}
          >
            <Text style={styles.motivoTexto}>{m.texto}</Text>
          </Pressable>
        ))
      )}

      <Boton texto="Cancelar" variante="secundario" onPress={onCancelar} deshabilitado={enviando} />
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 18, gap: 12 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  ayuda: { ...tipografia.detalle, color: colores.textoSuave },
  motivo: { minHeight: 56, justifyContent: 'center', borderRadius: radio.campo, borderWidth: 1.5, borderColor: colores.azul, backgroundColor: colores.blanco, paddingVertical: 10, paddingHorizontal: 14 },
  motivoTexto: { ...tipografia.cuerpo, color: colores.texto },
  presionado: { opacity: 0.85 },
  inactivo: { opacity: 0.5 },
});
