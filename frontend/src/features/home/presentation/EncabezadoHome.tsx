import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useChatNotificaciones } from '@/features/chat/application/ChatNotificacionesContext';
import { indicadorNotificaciones } from '../domain/notificaciones';

interface Props {
  // «¡Hola, María!» o «¡Hola!» (ya armado por `saludo`).
  saludo: string;
  // Hasta dos letras, o `null` si no hay nombre: entonces se muestra un ícono de persona.
  iniciales: string | null;
  // Espacio opcional (punto de extensión): notificaciones pendientes. Sin dato no se pinta ningún indicador.
  pendientes?: number | null;
  onCampana: () => void;
  onAvatar: () => void;
}

// Marca, campana y avatar con iniciales, y debajo el saludo. No hay foto de perfil en el sistema ni se muestra el
// correo ni el rol.
export function EncabezadoHome({ saludo, iniciales, pendientes: propPendientes, onCampana, onAvatar }: Props) {
  const insets = useSafeAreaInsets();
  const { conteoNoLeidas } = useChatNotificaciones();
  const pendientes = propPendientes !== undefined ? propPendientes : conteoNoLeidas;
  const indicador = indicadorNotificaciones(pendientes);

  return (
    <View>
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
          <Pressable
            onPress={onCampana}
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

          <Pressable onPress={onAvatar} accessibilityRole="button" accessibilityLabel="Ir a mi perfil" style={styles.boton}>
            <View style={styles.avatar}>
              {iniciales ? (
                <Text style={styles.iniciales}>{iniciales}</Text>
              ) : (
                <MaterialCommunityIcons name="account-outline" size={22} color={colores.azul} />
              )}
            </View>
          </Pressable>
        </View>
      </View>

      <Text style={styles.saludo} numberOfLines={2} ellipsizeMode="tail" accessibilityRole="header">
        {saludo}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
  marca: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: {
    width: 36,
    height: 36,
    borderRadius: radio.campo,
    backgroundColor: colores.azul,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nombreMarca: { ...tipografia.seccion, flexShrink: 1, color: colores.azulProfundo },
  acciones: { flexDirection: 'row', alignItems: 'center' },
  boton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  indicador: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colores.azulMedio,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicadorTexto: { ...tipografia.ayuda, fontWeight: '700', color: colores.blanco },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iniciales: { ...tipografia.etiqueta, color: colores.azulProfundo },
  saludo: { ...tipografia.titulo, paddingHorizontal: 16, paddingTop: 16, color: colores.texto },
});
