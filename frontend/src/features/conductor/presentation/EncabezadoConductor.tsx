import React from 'react';
import { StyleSheet, Text, View, Pressable, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { indicadorNotificaciones } from '@/features/home/domain/notificaciones';
// HU44: foto de perfil al lado de la campana (si la hay).
import { AvatarEncabezado } from '@/features/perfil-foto/presentation/AvatarEncabezado';
import type { InfoEstadoLicencia } from '../domain/conductor';
import type { DatosBancariosRespuesta } from '@/features/cuenta/domain/datosBancarios';

interface EncabezadoConductorProps {
  infoLicencia: InfoEstadoLicencia;
  nombreConductor?: string;
  pendientes?: number | null;
  datosBancarios?: DatosBancariosRespuesta | null;
  onPressLicencia?: () => void;
  onPressNotificaciones?: () => void;
  onPressBancario?: () => void;
}

export function EncabezadoConductor({
  infoLicencia,
  nombreConductor,
  pendientes,
  datosBancarios,
  onPressLicencia,
  onPressNotificaciones,
  onPressBancario,
}: EncabezadoConductorProps) {
  const insets = useSafeAreaInsets();
  const indicador = indicadorNotificaciones(pendientes);

  const partesNombre = nombreConductor?.trim().split(/\s+/) || [];
  const primerNombre = partesNombre[0] ? partesNombre[0] : 'Conductor';
  const iniciales =
    partesNombre.length >= 2
      ? (partesNombre[0][0] + partesNombre[1][0]).toUpperCase()
      : partesNombre[0]?.[0]?.toUpperCase() || 'C';

  const saludo = `¡Hola, ${primerNombre}!`;

  return (
    <View style={styles.contenedor}>
      {/* Barra superior blanca idéntica a EncabezadoHome del cliente */}
      <View style={[styles.barra, { paddingTop: insets.top + 8 }]}>
        <View style={styles.marca}>
          <View style={styles.logo}>
            <MaterialCommunityIcons name="car-wash" size={22} color={colores.blanco} />
          </View>
          <Text style={styles.nombreMarca} numberOfLines={1}>
            LavaCarTi
          </Text>
        </View>

        <View style={styles.acciones}>
          {/* Campana de notificaciones */}
          <Pressable
            onPress={onPressNotificaciones}
            accessibilityRole="button"
            accessibilityLabel={indicador ? `Notificaciones, ${indicador} pendientes` : 'Notificaciones'}
            style={styles.boton}
          >
            <MaterialCommunityIcons name="bell-outline" size={24} color={colores.texto} />
            {indicador ? (
              <View style={styles.indicador}>
                <Text style={styles.indicadorTexto}>{indicador}</Text>
              </View>
            ) : null}
          </Pressable>

          {/* Avatar: foto de perfil si la hay; si no, iniciales */}
          <Pressable
            onPress={() => router.navigate('/(app)/perfil')}
            accessibilityRole="button"
            accessibilityLabel="Ir a mi perfil"
            style={styles.boton}
          >
            <AvatarEncabezado lado={36}>
              <Text style={styles.iniciales}>{iniciales}</Text>
            </AvatarEncabezado>
          </Pressable>
        </View>
      </View>

      {/* Saludo prominente con tipografía de título de HomeCliente y badges de rol y licencia */}
      <View style={styles.seccionSaludo}>
        <Text style={styles.saludo} numberOfLines={2} ellipsizeMode="tail" accessibilityRole="header">
          {saludo}
        </Text>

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
              name={infoLicencia.icono}
              size={13}
              color={infoLicencia.colorTexto}
            />
            <Text style={[styles.textoEstado, { color: infoLicencia.colorTexto }]}>
              {infoLicencia.etiqueta}
            </Text>
          </TouchableOpacity>

          {/* Badge de Estado de Cuenta Bancaria (HU40) */}
          {datosBancarios !== undefined ? (() => {
            const esAprobado = datosBancarios?.registrado && datosBancarios.estado_verificacion === 'aprobado';
            const esPendiente = datosBancarios?.registrado && datosBancarios.estado_verificacion === 'pendiente';

            let estiloPill = styles.pillBancarioPendiente;
            let iconoName: 'bank-check' | 'bank-outline' | 'clock-outline' = 'bank-outline';
            let colorIcono = '#92400E';
            let texto = 'Sin cuenta';

            if (esAprobado) {
              estiloPill = styles.pillBancarioRegistrado;
              iconoName = 'bank-check';
              colorIcono = '#03543F';
              texto = 'Cuenta aprobada';
            } else if (esPendiente) {
              estiloPill = styles.pillBancarioPendiente;
              iconoName = 'clock-outline';
              colorIcono = '#92400E';
              texto = 'Cuenta en revisión';
            }

            return (
              <TouchableOpacity
                style={[styles.pillEstado, estiloPill]}
                activeOpacity={0.7}
                onPress={onPressBancario}
                accessibilityRole="button"
                accessibilityLabel={`Estado bancario: ${texto}`}
              >
                <MaterialCommunityIcons name={iconoName} size={13} color={colorIcono} />
                <Text style={[styles.textoEstado, { color: colorIcono }]}>{texto}</Text>
              </TouchableOpacity>
            );
          })() : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: colores.fondo,
  },
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: colores.blanco,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  marca: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: radio.campo,
    backgroundColor: colores.azul,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nombreMarca: {
    ...tipografia.seccion,
    flexShrink: 1,
    color: colores.azulProfundo,
  },
  acciones: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  boton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicador: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colores.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicadorTexto: {
    ...tipografia.ayuda,
    color: colores.blanco,
    fontWeight: '700',
  },
  iniciales: {
    ...tipografia.etiqueta,
    color: colores.azulProfundo,
  },
  seccionSaludo: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    gap: 8,
  },
  saludo: {
    ...tipografia.titulo,
    color: colores.texto,
  },
  filaBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillRol: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radio.campo,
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
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radio.campo,
    borderWidth: 1,
  },
  pillBancarioRegistrado: {
    backgroundColor: '#DEF7EC',
    borderColor: '#84E1BC',
  },
  pillBancarioPendiente: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FCD34D',
  },
  textoEstado: {
    ...tipografia.ayuda,
    fontWeight: '700',
  },
});
