import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, tipografia } from '@/core/ui/tema';
import type { InfoEstadoLicencia } from '../domain/conductor';

interface EncabezadoConductorProps {
  infoLicencia: InfoEstadoLicencia;
  nombreConductor?: string;
  onPressLicencia?: () => void;
  onPressNotificaciones?: () => void;
}

export function EncabezadoConductor({
  infoLicencia,
  nombreConductor,
  onPressLicencia,
  onPressNotificaciones,
}: EncabezadoConductorProps) {
  const insets = useSafeAreaInsets();

  const partesNombre = nombreConductor?.trim().split(/\s+/) || [];
  const primerNombre = partesNombre[0] ? partesNombre[0].toUpperCase() : 'CONDUCTOR';
  const iniciales =
    partesNombre.length >= 2
      ? (partesNombre[0][0] + partesNombre[1][0]).toUpperCase()
      : partesNombre[0]?.[0]?.toUpperCase() || 'C';

  const saludo = `¡Hola, ${primerNombre}!`;

  return (
    <View style={[styles.contenedor, { paddingTop: Math.max(insets.top, 16) + 12 }]}>
      {/* Fila superior: Logo a la izquierda, Campana + Avatar a la derecha */}
      <View style={styles.filaSuperior}>
        <View style={styles.marcaContenedor}>
          <View style={styles.iconoLogo}>
            <MaterialCommunityIcons name="car-wash" size={20} color={colores.blanco} />
          </View>
          <Text style={styles.textoMarca}>LavaCarTi</Text>
        </View>

        <View style={styles.accionesDerecha}>
          {/* Campana al lado izquierdo del avatar */}
          <TouchableOpacity
            style={styles.botonCampana}
            activeOpacity={0.7}
            onPress={onPressNotificaciones}
            accessibilityRole="button"
            accessibilityLabel="Notificaciones"
          >
            <MaterialCommunityIcons name="bell-outline" size={22} color={colores.texto} />
          </TouchableOpacity>

          {/* Círculo de perfil con iniciales */}
          <TouchableOpacity
            style={styles.avatarBoton}
            activeOpacity={0.8}
            onPress={() => router.push('/(app)/perfil')}
            accessibilityRole="button"
            accessibilityLabel="Mi perfil"
          >
            <Text style={styles.textoAvatar}>{iniciales}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Fila inferior: Saludo prominente y badges de rol y estado de licencia */}
      <View style={styles.filaInferior}>
        <Text style={styles.saludoTexto}>{saludo}</Text>

        <View style={styles.filaBadges}>
          <View style={styles.pillRol}>
            <Text style={styles.textoRol}>Conductor</Text>
          </View>

          <TouchableOpacity
            style={[
              styles.pillEstado,
              { backgroundColor: infoLicencia.colorFondo, borderColor: infoLicencia.colorBorde },
            ]}
            activeOpacity={0.7}
            onPress={onPressLicencia}
            accessibilityRole="button"
            accessibilityLabel={`Estado de licencia: ${infoLicencia.etiqueta}`}
          >
            <MaterialCommunityIcons
              name={infoLicencia.icono as any}
              size={13}
              color={infoLicencia.colorTexto}
            />
            <Text style={[styles.textoEstado, { color: infoLicencia.colorTexto }]}>
              {infoLicencia.etiqueta}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: colores.blanco,
    paddingHorizontal: 20,
    paddingBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
    gap: 14,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  filaSuperior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  marcaContenedor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconoLogo: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#0B5ED7',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B5ED7',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  textoMarca: {
    ...tipografia.seccion,
    color: '#0B3D91',
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  accionesDerecha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  botonCampana: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colores.fondo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBoton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E3F2FD',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#BBDEFB',
  },
  textoAvatar: {
    ...tipografia.etiqueta,
    color: colores.azulProfundo,
    fontWeight: '800',
    fontSize: 13,
  },
  filaInferior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  saludoTexto: {
    ...tipografia.titulo,
    color: colores.texto,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  filaBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillRol: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: colores.espuma,
  },
  textoRol: {
    ...tipografia.ayuda,
    color: colores.azulProfundo,
    fontWeight: '700',
  },
  pillEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  textoEstado: {
    ...tipografia.ayuda,
    fontWeight: '700',
  },
});
