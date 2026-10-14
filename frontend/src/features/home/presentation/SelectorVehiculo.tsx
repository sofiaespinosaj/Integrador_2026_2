import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { tituloVehiculo } from '@/features/servicios/domain/seleccion';
import type { VehiculoSeleccionable } from '@/features/servicios/domain/tipos';
import type { EstadoSeccion } from '../domain/seccion';
import { ListaVehiculos } from './ListaVehiculos';
import { SeccionConEstado } from './SeccionConEstado';

interface Props {
  estado: EstadoSeccion<VehiculoSeleccionable[]>;
  onReintentar: () => void;
  // Ya resuelto por `resolverVehiculoSeleccionado` (el elegido, o el primero, o `null` sin vehículos).
  seleccionado: VehiculoSeleccionable | null;
  onElegir: (id: string) => void;
  onAgregar: () => void;
}

// Tarjeta «Vehículo seleccionado» con el botón «Cambiar», que abre la lista. Sin vehículos: estado vacío con
// «Agregar vehículo». Marca, línea y placa son datos reales del cliente.
export function SelectorVehiculo({ estado, onReintentar, seleccionado, onElegir, onAgregar }: Props) {
  const [listaAbierta, setListaAbierta] = useState(false);

  return (
    <SeccionConEstado estado={estado} onReintentar={onReintentar} alturaEsqueleto={84}>
      {(vehiculos) =>
        seleccionado === null ? (
          <View>
            <Aviso tipo="info" texto="Aún no tienes vehículos registrados" />
            <Boton texto="Agregar vehículo" onPress={onAgregar} />
          </View>
        ) : (
          <>
            <View style={styles.tarjeta}>
              <View style={styles.icono}>
                <MaterialCommunityIcons name="car" size={24} color={colores.azul} />
              </View>
              <View style={styles.textos}>
                <Text style={styles.etiqueta} numberOfLines={1}>
                  Vehículo seleccionado
                </Text>
                <Text style={styles.nombre} numberOfLines={2} ellipsizeMode="tail">
                  {tituloVehiculo(seleccionado)}
                </Text>
                <View style={styles.placa}>
                  <Text style={styles.placaTexto} numberOfLines={1}>
                    {seleccionado.placa.toUpperCase()}
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={() => setListaAbierta(true)}
                accessibilityRole="button"
                accessibilityLabel={`Cambiar vehículo. Seleccionado: ${tituloVehiculo(seleccionado)}, ${seleccionado.placa.toUpperCase()}`}
                style={styles.cambiar}
              >
                <Text style={styles.cambiarTexto}>Cambiar</Text>
                <MaterialCommunityIcons name="chevron-down" size={18} color={colores.azul} />
              </Pressable>
            </View>

            <ListaVehiculos
              visible={listaAbierta}
              vehiculos={vehiculos}
              seleccionadoId={seleccionado.id}
              onElegir={(vehiculo) => {
                onElegir(vehiculo.id);
                setListaAbierta(false);
              }}
              onCerrar={() => setListaAbierta(false)}
            />
          </>
        )
      }
    </SeccionConEstado>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radio.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.blanco,
  },
  icono: {
    width: 44,
    height: 44,
    borderRadius: radio.campo,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textos: { flex: 1, flexShrink: 1, gap: 2 },
  etiqueta: { ...tipografia.ayuda, color: colores.textoSuave },
  nombre: { ...tipografia.cuerpoFuerte, color: colores.texto },
  placa: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: colores.espuma },
  placaTexto: { ...tipografia.etiqueta, color: colores.azulProfundo },
  cambiar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    backgroundColor: colores.espuma,
  },
  cambiarTexto: { ...tipografia.etiqueta, color: colores.azul },
});
