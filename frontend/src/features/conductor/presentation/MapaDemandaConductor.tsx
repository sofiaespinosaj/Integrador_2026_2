import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';

interface MapaDemandaConductorProps {
  gpsActivo?: boolean;
  onAccionTrafico?: () => void;
  onAccionUbicacion?: () => void;
}

export function MapaDemandaConductor({
  gpsActivo = false,
  onAccionTrafico,
  onAccionUbicacion,
}: MapaDemandaConductorProps) {
  return (
    <View style={styles.contenedor}>
      {/* Fondo estilizado que simula el plano cartográfico */}
      <View style={styles.fondoMapa}>
        <View style={styles.rejillaMapaHorizontal} />
        <View style={styles.rejillaMapaVertical} />
        <View style={styles.rutaSimulada} />
      </View>

      {/* Chips superiores de demanda y lavaderos aliados */}
      <View style={styles.filaPillsSuperiores}>
        <View style={styles.pillDemanda}>
          <View style={styles.puntoDemanda} />
          <Text style={styles.textoPillDemanda}>El Poblado: Demanda normal</Text>
        </View>

        <View style={styles.pillLavaderos}>
          <MaterialCommunityIcons name="storefront-outline" size={14} color={colores.azul} />
          <Text style={styles.textoPillLavaderos}>2 Lavaderos activos</Text>
        </View>
      </View>

      {/* Indicador de posición central del conductor */}
      <View style={styles.contenedorMarcadorCentral}>
        <View style={styles.anilloRadarExterior} />
        <View style={styles.anilloRadarMedio} />
        <View style={styles.marcadorConductor}>
          <MaterialCommunityIcons name="navigation" size={18} color={colores.blanco} />
        </View>
      </View>

      {/* Chip inferior: estado de GPS */}
      <View style={styles.pillGpsInferior}>
        <MaterialCommunityIcons
          name="satellite-variant"
          size={13}
          color={gpsActivo ? '#008537' : colores.textoSuave}
        />
        <Text style={[styles.textoGpsInferior, gpsActivo && { color: colores.texto, fontWeight: '700' }]}>
          {gpsActivo ? 'GPS transmitiendo en tiempo real' : 'GPS en espera de activación'}
        </Text>
      </View>

      {/* Botones flotantes de acción rápida */}
      <View style={styles.controlesFlotantes}>
        <TouchableOpacity
          style={styles.botonFlotante}
          activeOpacity={0.8}
          onPress={onAccionTrafico}
        >
          <MaterialCommunityIcons name="traffic-light" size={20} color={colores.texto} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.botonFlotante}
          activeOpacity={0.8}
          onPress={onAccionUbicacion}
        >
          <MaterialCommunityIcons name="crosshairs-gps" size={20} color={colores.azul} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    height: 220,
    backgroundColor: '#E8EFF7',
    borderRadius: radio.tarjeta,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  fondoMapa: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#E4ECF5',
  },
  rejillaMapaHorizontal: {
    position: 'absolute',
    top: '35%',
    left: 0,
    right: 0,
    height: 12,
    backgroundColor: '#D6E2F0',
    transform: [{ rotate: '-8deg' }],
  },
  rejillaMapaVertical: {
    position: 'absolute',
    left: '52%',
    top: 0,
    bottom: 0,
    width: 14,
    backgroundColor: '#D6E2F0',
    transform: [{ rotate: '12deg' }],
  },
  rutaSimulada: {
    position: 'absolute',
    left: '20%',
    top: '48%',
    width: '60%',
    height: 4,
    backgroundColor: 'rgba(21, 101, 192, 0.25)',
    borderRadius: 2,
    transform: [{ rotate: '4deg' }],
  },
  filaPillsSuperiores: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  pillDemanda: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  puntoDemanda: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFA000',
  },
  textoPillDemanda: {
    ...tipografia.ayuda,
    fontWeight: '700',
    color: colores.texto,
  },
  pillLavaderos: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  textoPillLavaderos: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    fontWeight: '600',
  },
  contenedorMarcadorCentral: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  anilloRadarExterior: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(21, 101, 192, 0.12)',
  },
  anilloRadarMedio: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(21, 101, 192, 0.22)',
  },
  marcadorConductor: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colores.azul,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colores.blanco,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  pillGpsInferior: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  textoGpsInferior: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
  controlesFlotantes: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    gap: 8,
  },
  botonFlotante: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
