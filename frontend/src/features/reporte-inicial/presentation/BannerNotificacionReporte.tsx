import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { NotificacionReporte } from '../domain/notificaciones';

// HU15 · D13 · RH15-81 — El aviso que aparece arriba de la pantalla en el momento en que llega una notificación del reporte (tiempo real). Tocarlo abre el reporte;
// «Cerrar» lo oculta. Se oculta solo a los pocos segundos; la notificación sigue en el apartado «Notificaciones».
interface Props {
  notificacion: NotificacionReporte | null;
  onAbrir: (notificacion: NotificacionReporte) => void;
  onCerrar: () => void;
}

const SEGUNDOS_VISIBLE = 6;

export function BannerNotificacionReporte({ notificacion, onAbrir, onCerrar }: Props) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!notificacion) return undefined;
    const t = setTimeout(onCerrar, SEGUNDOS_VISIBLE * 1000);
    return () => clearTimeout(t);
  }, [notificacion, onCerrar]);

  if (!notificacion) return null;

  return (
    <View style={[styles.capa, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Pressable
        onPress={() => onAbrir(notificacion)}
        accessibilityRole="button"
        accessibilityLabel={`${notificacion.titulo}. ${notificacion.texto}`}
        accessibilityLiveRegion="polite"
        style={({ pressed }) => [styles.aviso, pressed && styles.presionado]}
      >
        <View style={styles.icono}>
          <MaterialCommunityIcons name="clipboard-text-outline" size={22} color={colores.blanco} />
        </View>
        <View style={styles.cuerpo}>
          <Text style={styles.titulo} numberOfLines={1}>
            {notificacion.titulo}
          </Text>
          <Text style={styles.texto} numberOfLines={2}>
            {notificacion.texto}
          </Text>
        </View>
        <Pressable onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar aviso" hitSlop={8} style={styles.cerrar}>
          <MaterialCommunityIcons name="close" size={20} color={colores.textoSuave} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  capa: { position: 'absolute', left: 12, right: 12, zIndex: 1000, elevation: 10 },
  aviso: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radio.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.blanco,
    shadowColor: colores.texto,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  icono: { width: 40, height: 40, borderRadius: radio.boton, backgroundColor: colores.azul, alignItems: 'center', justifyContent: 'center' },
  cuerpo: { flex: 1, gap: 2 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  texto: { ...tipografia.detalle, color: colores.textoSuave },
  cerrar: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  presionado: { opacity: 0.85 },
});
