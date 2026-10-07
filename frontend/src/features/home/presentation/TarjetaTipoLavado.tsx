import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { formatearCop } from '@/features/servicios/domain/precio';
import { tipoSeleccionable } from '@/features/servicios/domain/seleccion';
import type { TipoLavado } from '@/features/servicios/domain/tipos';

interface Props {
  tipo: TipoLavado;
  ancho: number;
  // Resaltado visual con la etiqueta «Recomendado» (lo decide `servicioDestacado`).
  destacado: boolean;
  // Apaga el botón por fuera (p. ej. mientras los vehículos no han cargado). Sin precio válido siempre está apagado.
  deshabilitado?: boolean;
  onSolicitar: (tipo: TipoLavado) => void;
}

// Tarjeta del carrusel: solo nombre, descripción y precio reales del catálogo y el botón de solicitud.
export function TarjetaTipoLavado({ tipo, ancho, destacado, deshabilitado, onSolicitar }: Props) {
  const inactivo = !tipoSeleccionable(tipo) || deshabilitado === true;

  return (
    <View style={[styles.tarjeta, { width: ancho }, destacado && styles.destacada]}>
      <View style={styles.textos}>
        {destacado ? (
          <View style={styles.etiqueta}>
            <Text style={styles.etiquetaTexto}>Recomendado</Text>
          </View>
        ) : null}
        <Text style={[styles.nombre, destacado && styles.textoClaro]} numberOfLines={2} ellipsizeMode="tail">
          {tipo.nombre}
        </Text>
        {tipo.descripcion ? (
          <Text style={[styles.descripcion, destacado && styles.descripcionClara]} numberOfLines={4} ellipsizeMode="tail">
            {tipo.descripcion}
          </Text>
        ) : null}
      </View>

      <View style={styles.pie}>
        <Text style={[styles.precio, destacado && styles.textoClaro]} numberOfLines={2}>
          {formatearCop(tipo.precioBase)}
        </Text>
        {/* Botón propio (no `Boton`, de alto fijo): con letra grande el texto baja de línea en vez de recortarse. */}
        <Pressable
          onPress={() => onSolicitar(tipo)}
          disabled={inactivo}
          accessibilityRole="button"
          accessibilityLabel={`Solicitar servicio ${tipo.nombre}`}
          accessibilityState={{ disabled: inactivo }}
          style={({ pressed }) => [
            styles.boton,
            destacado ? styles.botonClaro : styles.botonAzul,
            inactivo && styles.inactivo,
            pressed && styles.presionado,
          ]}
        >
          <Text style={[styles.botonTexto, destacado ? styles.botonTextoClaro : styles.botonTextoAzul]}>Solicitar servicio</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    justifyContent: 'space-between',
    gap: 16,
    padding: 20,
    borderRadius: radio.tarjeta,
    borderWidth: 2,
    borderColor: colores.borde,
    backgroundColor: colores.blanco,
  },
  destacada: { borderColor: colores.azulMedio, backgroundColor: colores.azulProfundo },
  textos: { gap: 6 },
  etiqueta: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: colores.espuma,
  },
  etiquetaTexto: { ...tipografia.ayuda, fontWeight: '700', color: colores.azulProfundo },
  nombre: { ...tipografia.seccion, color: colores.texto },
  descripcion: { ...tipografia.detalle, color: colores.textoSuave },
  descripcionClara: { color: colores.espuma },
  textoClaro: { color: colores.blanco },
  pie: { gap: 12 },
  precio: { ...tipografia.seccion, color: colores.azul },
  boton: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radio.boton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonAzul: { backgroundColor: colores.azul },
  botonClaro: { backgroundColor: colores.blanco },
  inactivo: { opacity: 0.5 },
  presionado: { opacity: 0.85 },
  botonTexto: { ...tipografia.cuerpoFuerte, textAlign: 'center' },
  botonTextoAzul: { color: colores.blanco },
  botonTextoClaro: { color: colores.azulProfundo },
});
