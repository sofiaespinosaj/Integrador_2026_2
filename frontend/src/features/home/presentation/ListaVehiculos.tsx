import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { detalleVehiculo, tituloVehiculo } from '@/features/servicios/domain/seleccion';
import type { VehiculoSeleccionable } from '@/features/servicios/domain/tipos';

interface Props {
  visible: boolean;
  vehiculos: readonly VehiculoSeleccionable[];
  seleccionadoId: string | null;
  onElegir: (vehiculo: VehiculoSeleccionable) => void;
  onCerrar: () => void;
}

// Lista de los vehículos del cliente para cambiar el seleccionado. Se cierra con la X, tocando fuera o con el
// botón Atrás de Android. El seleccionado se distingue con color, ícono y `accessibilityState`.
export function ListaVehiculos({ visible, vehiculos, seleccionadoId, onElegir, onCerrar }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={onCerrar}>
      <View style={styles.raiz}>
        <Pressable style={styles.fondo} onPress={onCerrar} accessibilityLabel="Cerrar lista de vehículos" accessibilityRole="button" />
        <View style={[styles.hoja, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.encabezado}>
            <Text style={styles.titulo} numberOfLines={2} accessibilityRole="header">
              Selecciona tu vehículo
            </Text>
            <Pressable onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar" style={styles.cerrar}>
              <MaterialCommunityIcons name="close" size={24} color={colores.textoSuave} />
            </Pressable>
          </View>

          <FlatList
            data={vehiculos}
            keyExtractor={(v) => v.id}
            contentContainerStyle={styles.lista}
            renderItem={({ item }) => {
              const elegido = item.id === seleccionadoId;
              return (
                <Pressable
                  onPress={() => onElegir(item)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: elegido }}
                  accessibilityLabel={`${tituloVehiculo(item)}, ${detalleVehiculo(item)}${elegido ? ', seleccionado' : ''}`}
                  style={[styles.tarjeta, elegido && styles.tarjetaElegida]}
                >
                  <MaterialCommunityIcons name="car-outline" size={28} color={elegido ? colores.azulProfundo : colores.textoSuave} />
                  <View style={styles.textos}>
                    <Text style={[styles.nombre, elegido && styles.textoElegido]} numberOfLines={2} ellipsizeMode="tail">
                      {tituloVehiculo(item)}
                    </Text>
                    <Text style={[styles.detalle, elegido && styles.textoElegido]} numberOfLines={2} ellipsizeMode="tail">
                      {detalleVehiculo(item)}
                    </Text>
                  </View>
                  {elegido ? <MaterialCommunityIcons name="check-circle" size={24} color={colores.azulMedio} /> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fondo: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(13,27,42,0.45)' },
  hoja: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '75%',
    alignSelf: 'center',
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    backgroundColor: colores.blanco,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  encabezado: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titulo: { ...tipografia.seccion, flex: 1, color: colores.texto },
  cerrar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  lista: { gap: 10, paddingTop: 8 },
  tarjeta: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: radio.campo,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.blanco,
  },
  tarjetaElegida: { borderColor: colores.azulMedio, backgroundColor: colores.espuma },
  textos: { flex: 1, gap: 2 },
  nombre: { ...tipografia.cuerpoFuerte, color: colores.texto },
  detalle: { ...tipografia.etiqueta, color: colores.textoSuave },
  textoElegido: { color: colores.azulProfundo },
});
