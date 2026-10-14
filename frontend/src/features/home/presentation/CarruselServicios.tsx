import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, tipografia } from '@/core/ui/tema';
import type { TipoLavado } from '@/features/servicios/domain/tipos';
import type { EstadoSeccion } from '../domain/seccion';
import { MARGEN_LATERAL } from './medidas';
import { SeccionConEstado } from './SeccionConEstado';
import { TarjetaTipoLavado } from './TarjetaTipoLavado';

const SEPARACION = 12;
const ANCHO_MINIMO = 240;
const ANCHO_MAXIMO_TARJETA = 300;
// Lo que deja asomar de la tarjeta siguiente, para que se note que el carrusel se desliza.
const ASOMO = 56;

interface Props {
  estado: EstadoSeccion<TipoLavado[]>;
  onReintentar: () => void;
  destacadoId: string | null;
  // Mientras sea `true`, todos los botones «Solicitar servicio» están apagados.
  solicitarDeshabilitado?: boolean;
  onSolicitar: (tipo: TipoLavado) => void;
  onVerTodos: () => void;
}

// Oferta de lavados en horizontal: título, descripción, precio y botón por tarjeta, con una resaltada.
export function CarruselServicios({ estado, onReintentar, destacadoId, solicitarDeshabilitado, onSolicitar, onVerTodos }: Props) {
  const { width } = useWindowDimensions();
  // Ancho fijo por tarjeta, con tope: en pantallas anchas no se estira y la siguiente siempre asoma.
  const ancho = Math.min(ANCHO_MAXIMO_TARJETA, Math.max(ANCHO_MINIMO, width - MARGEN_LATERAL * 2 - ASOMO));

  return (
    <View style={styles.seccion}>
      <View style={styles.encabezado}>
        <Text style={styles.titulo} numberOfLines={2} accessibilityRole="header">
          Elige tu lavado
        </Text>
        <Pressable onPress={onVerTodos} accessibilityRole="link" accessibilityLabel="Ver todos los servicios" style={styles.verTodos}>
          <Text style={styles.verTodosTexto}>Ver todos</Text>
        </Pressable>
      </View>

      <SeccionConEstado estado={estado} onReintentar={onReintentar} alturaEsqueleto={240}>
        {(tipos) =>
          tipos.length === 0 ? (
            <View>
              <Aviso tipo="info" texto="Por ahora no hay servicios disponibles" />
              <Boton texto="Reintentar" variante="secundario" onPress={onReintentar} />
            </View>
          ) : (
            <FlatList
              horizontal
              data={tipos}
              keyExtractor={(t) => t.id}
              showsHorizontalScrollIndicator={false}
              snapToInterval={ancho + SEPARACION}
              decelerationRate="fast"
              ItemSeparatorComponent={Separador}
              // La lista llega hasta los bordes de la pantalla aunque el contenido tenga margen lateral.
              style={styles.lista}
              contentContainerStyle={styles.contenidoLista}
              renderItem={({ item }) => (
                <TarjetaTipoLavado
                  tipo={item}
                  ancho={ancho}
                  destacado={item.id === destacadoId}
                  deshabilitado={solicitarDeshabilitado}
                  onSolicitar={onSolicitar}
                />
              )}
            />
          )
        }
      </SeccionConEstado>
    </View>
  );
}

const Separador = () => <View style={{ width: SEPARACION }} />;

const styles = StyleSheet.create({
  seccion: { gap: 8 },
  encabezado: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titulo: { ...tipografia.seccion, flex: 1, color: colores.texto },
  verTodos: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  verTodosTexto: { ...tipografia.etiqueta, color: colores.azul },
  lista: { marginHorizontal: -MARGEN_LATERAL },
  contenidoLista: { paddingHorizontal: MARGEN_LATERAL },
});
