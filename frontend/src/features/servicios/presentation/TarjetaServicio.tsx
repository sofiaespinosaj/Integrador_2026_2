import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { ServicioDetalle } from '../domain/detalle';
import { datosTarjeta } from '../domain/tarjeta';

interface Props {
  servicio: ServicioDetalle;
  onPress: () => void;
}

// Tarjeta de resumen de «Mis servicios»: tipo de lavado y estado, vehículo, fecha y hora programada y
// dirección. Ningún texto se sale de la tarjeta (todos saltan de línea o se recortan con puntos suspensivos).
export function TarjetaServicio({ servicio, onPress }: Props) {
  const datos = datosTarjeta(servicio);
  const enLavado = servicio.estado === 'lavado_en_proceso';
  const lavadoTerminado = servicio.estado === 'lavado_terminado';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${datos.tipoLavado}, ${datos.estado}, ${datos.fechaHora}`}
      style={({ pressed }) => [styles.tarjeta, pressed && styles.presionada]}
    >
      <View style={styles.encabezado}>
        <Text style={styles.tipo} numberOfLines={2}>
          {datos.tipoLavado}
        </Text>
        <View style={styles.estado}>
          <Text style={styles.estadoTexto} numberOfLines={2}>
            {datos.estado}
          </Text>
        </View>
      </View>
      <Fila icono="car-outline" texto={datos.vehiculo} lineas={2} />
      <Fila icono="calendar-clock-outline" texto={datos.fechaHora} lineas={1} />
      <Fila icono="map-marker-outline" texto={datos.direccion} lineas={2} />
      {enLavado ? (
        <View style={styles.badgeAvance}>
          <MaterialCommunityIcons name="camera-outline" size={13} color="#0284C7" />
          <Text style={styles.badgeAvanceTexto}>Fotos y avances disponibles</Text>
        </View>
      ) : lavadoTerminado ? (
        <View style={[styles.badgeAvance, styles.badgeAvanceTerminado]}>
          <MaterialCommunityIcons name="check-circle" size={13} color="#059669" />
          <Text style={[styles.badgeAvanceTexto, styles.badgeAvanceTextoTerminado]}>Lavado completado · Ver evidencias</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Fila({ icono, texto, lineas }: { icono: 'car-outline' | 'calendar-clock-outline' | 'map-marker-outline'; texto: string; lineas: number }) {
  return (
    <View style={styles.fila}>
      <MaterialCommunityIcons name={icono} size={18} color={colores.textoSuave} />
      <Text style={styles.filaTexto} numberOfLines={lineas} ellipsizeMode="tail">
        {texto}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.espuma,
    borderRadius: radio.campo,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    marginBottom: 12,
  },
  presionada: { opacity: 0.85 },
  encabezado: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 },
  tipo: { ...tipografia.cuerpoFuerte, color: colores.texto, flex: 1 },
  estado: { backgroundColor: colores.blanco, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, maxWidth: '50%' },
  estadoTexto: { ...tipografia.ayuda, color: colores.azulProfundo, fontWeight: '600', textAlign: 'center' },
  fila: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 6 },
  filaTexto: { ...tipografia.detalle, color: colores.texto, flex: 1 },
  badgeAvance: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colores.espuma,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 10,
  },
  badgeAvanceTerminado: {
    backgroundColor: colores.fondo,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  badgeAvanceTexto: {
    ...tipografia.ayuda,
    color: colores.azul,
    fontWeight: '700',
  },
  badgeAvanceTextoTerminado: {
    color: colores.azulProfundo,
  },
});
