import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, degradado, radio, tipografia } from '@/core/ui/tema';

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
      colors={degradado}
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

      {/* Botón principal blanco (estilo Botón variante secundario de HomeCliente) */}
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
            <MaterialCommunityIcons name="lock-outline" size={18} color={colores.textoSuave} />
            <Text style={styles.textoBotonHeroBloqueado}>Ponerme en línea</Text>
          </View>
        ) : (
          <View style={styles.filaContenidoBoton}>
            <MaterialCommunityIcons name="power" size={18} color={colores.azul} />
            <Text style={styles.textoBotonHeroDisponible}>Ponerme en línea</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Fila inferior de GPS con texto en tono espuma armónico */}
      <TouchableOpacity
        style={styles.filaGps}
        activeOpacity={0.75}
        onPress={onPressGps}
        accessibilityRole="button"
        accessibilityLabel="Consultar transmisión GPS"
      >
        <MaterialCommunityIcons name="crosshairs-gps" size={15} color={colores.espuma} />
        <Text style={styles.textoGps}>
          GPS: <Text style={styles.textoGpsEstado}>Inactivo</Text> (Próximamente se implementa)
        </Text>
      </TouchableOpacity>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    borderRadius: radio.tarjeta,
    padding: 20,
    gap: 16,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  textosCabecera: {
    flex: 1,
    gap: 6,
  },
  tituloEstado: {
    ...tipografia.seccion,
    color: colores.blanco,
  },
  captionEstado: {
    ...tipografia.cuerpo,
    color: colores.espuma,
  },
  pillEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radio.campo,
  },
  pillActivo: {
    backgroundColor: 'rgba(0, 230, 118, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(0, 230, 118, 0.45)',
  },
  pillInactivo: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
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
    backgroundColor: colores.espuma,
  },
  textoPill: {
    ...tipografia.ayuda,
    fontWeight: '700',
  },
  textoPillActivo: {
    color: '#E8F5E9',
  },
  textoPillInactivo: {
    color: colores.espuma,
  },
  botonHeroBlanco: {
    backgroundColor: colores.blanco,
    borderRadius: radio.boton,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  botonHeroBloqueado: {
    backgroundColor: '#F5F7FA',
    borderWidth: 1,
    borderColor: colores.borde,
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
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontWeight: '700',
  },
  textoBotonHeroDisponible: {
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontWeight: '700',
  },
  textoBotonHeroBloqueado: {
    ...tipografia.cuerpoFuerte,
    color: colores.textoSuave,
    fontWeight: '600',
  },
  filaGps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.25)',
  },
  textoGps: {
    ...tipografia.ayuda,
    color: colores.espuma,
  },
  textoGpsEstado: {
    fontWeight: '700',
    color: colores.blanco,
  },
});
