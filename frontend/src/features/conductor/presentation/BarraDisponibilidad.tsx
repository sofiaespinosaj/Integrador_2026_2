import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores } from '@/core/ui/tema';

interface BarraDisponibilidadProps {
  enLinea: boolean;
  bloqueado?: boolean;
  onCambiarDisponibilidad: () => void;
  onPressGps?: () => void;
}

export function BarraDisponibilidad({
  enLinea,
  bloqueado = false,
  onCambiarDisponibilidad,
  onPressGps,
}: BarraDisponibilidadProps) {
  return (
    <LinearGradient
      colors={['#0B4EB5', '#006FD6', '#0285E2']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.contenedor}
    >
      {/* Cabecera de la tarjeta: Título y Pill de estado */}
      <View style={styles.cabecera}>
        <View style={styles.textosCabecera}>
          <Text style={styles.tituloEstado}>Estado de Servicio</Text>
          <Text style={styles.captionEstado}>
            {enLinea ? 'Listo para recibir viajes cercanos' : 'No disponible para recibir servicios'}
          </Text>
        </View>

        <View style={[styles.pillEstado, enLinea ? styles.pillActivo : styles.pillInactivo]}>
          <View style={[styles.puntoLuz, enLinea ? styles.puntoActivo : styles.puntoInactivo]} />
          <Text style={[styles.textoPill, enLinea ? styles.textoPillActivo : styles.textoPillInactivo]}>
            {enLinea ? 'EN LÍNEA' : 'Inactivo'}
          </Text>
        </View>
      </View>

      {/* Botón principal blanco (estilo hero de la segunda imagen) */}
      <TouchableOpacity
        style={[
          styles.botonHeroBlanco,
          bloqueado && !enLinea ? styles.botonHeroBloqueado : undefined,
        ]}
        activeOpacity={0.88}
        onPress={onCambiarDisponibilidad}
        accessibilityRole="button"
        accessibilityLabel={
          enLinea
            ? 'Pausar disponibilidad'
            : bloqueado
            ? 'Ponerme en línea bloqueado hasta registrar licencia'
            : 'Ponerme en línea'
        }
      >
        {enLinea ? (
          <View style={styles.filaContenidoBoton}>
            <View style={styles.circuloPulsoActivo}>
              <View style={styles.puntoPulsoCentro} />
            </View>
            <Text style={styles.textoBotonHeroActivo}>Pausar disponibilidad (EN LÍNEA)</Text>
          </View>
        ) : bloqueado ? (
          <View style={styles.filaContenidoBoton}>
            <MaterialCommunityIcons name="lock-outline" size={18} color="#7A8B9E" />
            <Text style={styles.textoBotonHeroBloqueado}>Ponerme en línea</Text>
          </View>
        ) : (
          <View style={styles.filaContenidoBoton}>
            <MaterialCommunityIcons name="power" size={18} color="#0B4EB5" />
            <Text style={styles.textoBotonHeroDisponible}>Ponerme en línea</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Fila inferior de GPS con texto translúcido armonioso */}
      <TouchableOpacity
        style={styles.filaGps}
        activeOpacity={0.75}
        onPress={onPressGps}
        accessibilityRole="button"
        accessibilityLabel="Consultar transmisión GPS"
      >
        <MaterialCommunityIcons name="crosshairs-gps" size={15} color="rgba(255, 255, 255, 0.85)" />
        <Text style={styles.textoGps}>
          GPS: <Text style={styles.textoGpsEstado}>Inactivo</Text> (Próximamente se implementa)
        </Text>
      </TouchableOpacity>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    borderRadius: 24,
    padding: 20,
    gap: 16,
    shadowColor: '#0B3D91',
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  textosCabecera: {
    flex: 1,
    gap: 4,
  },
  tituloEstado: {
    fontSize: 20,
    fontWeight: '800',
    color: colores.blanco,
    letterSpacing: -0.3,
  },
  captionEstado: {
    fontSize: 13.5,
    color: 'rgba(255, 255, 255, 0.88)',
    lineHeight: 18,
  },
  pillEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  pillActivo: {
    backgroundColor: 'rgba(0, 230, 118, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(0, 230, 118, 0.45)',
  },
  pillInactivo: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  puntoLuz: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  puntoActivo: {
    backgroundColor: '#00E676',
  },
  puntoInactivo: {
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  textoPill: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  textoPillActivo: {
    color: '#E8F5E9',
  },
  textoPillInactivo: {
    color: 'rgba(255, 255, 255, 0.88)',
  },
  botonHeroBlanco: {
    backgroundColor: colores.blanco,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  botonHeroBloqueado: {
    backgroundColor: '#F5F7FA',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filaContenidoBoton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  circuloPulsoActivo: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#C8E6C9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  puntoPulsoCentro: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#2E7D32',
  },
  textoBotonHeroActivo: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0B4EB5',
  },
  textoBotonHeroDisponible: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0B4EB5',
    letterSpacing: -0.2,
  },
  textoBotonHeroBloqueado: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#7A8B9E',
    letterSpacing: -0.2,
  },
  filaGps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
  },
  textoGps: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  textoGpsEstado: {
    fontWeight: '700',
    color: '#FFE082',
  },
});
