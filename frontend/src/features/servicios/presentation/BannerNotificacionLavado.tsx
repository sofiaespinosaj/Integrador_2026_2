import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';

export interface DatosNotificacionLavado {
  id: string;
  servicioId: string;
  tipo: 'lavado_iniciado' | 'evidencia_publicada' | 'lavado_terminado';
  titulo: string;
  texto: string;
  ruta: string;
}

interface BannerNotificacionLavadoProps {
  notificacion: DatosNotificacionLavado | null;
  onAbrir: (notificacion: DatosNotificacionLavado) => void;
  onCerrar: () => void;
}

const SEGUNDOS_VISIBLE = 6;

// HU17 — Banner flotante in-app para avisos de avance y culminación del lavado.
export function BannerNotificacionLavado({
  notificacion,
  onAbrir,
  onCerrar,
}: BannerNotificacionLavadoProps) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!notificacion) return undefined;
    const t = setTimeout(onCerrar, SEGUNDOS_VISIBLE * 1000);
    return () => clearTimeout(t);
  }, [notificacion, onCerrar]);

  if (!notificacion) return null;

  const esTerminado = notificacion.tipo === 'lavado_terminado';

  return (
    <View style={[styles.capa, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Pressable
        onPress={() => onAbrir(notificacion)}
        accessibilityRole="button"
        accessibilityLabel={`${notificacion.titulo}. ${notificacion.texto}. Toca para abrir.`}
        accessibilityLiveRegion="polite"
        style={({ pressed }) => [styles.aviso, pressed && styles.presionado]}
      >
        <View style={[styles.icono, esTerminado ? styles.iconoTerminado : styles.iconoProceso]}>
          <MaterialCommunityIcons
            name={esTerminado ? 'check-decagram' : 'water'}
            size={22}
            color={colores.blanco}
          />
        </View>

        <View style={styles.cuerpo}>
          <Text style={styles.titulo} numberOfLines={1}>
            {notificacion.titulo}
          </Text>
          <Text style={styles.texto} numberOfLines={2}>
            {notificacion.texto}
          </Text>
        </View>

        <Pressable
          onPress={onCerrar}
          accessibilityRole="button"
          accessibilityLabel="Cerrar aviso"
          hitSlop={8}
          style={styles.cerrar}
        >
          <MaterialCommunityIcons name="close" size={20} color={colores.textoSuave} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  capa: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 1001,
    elevation: 10,
  },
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
  icono: {
    width: 40,
    height: 40,
    borderRadius: radio.boton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconoProceso: {
    backgroundColor: colores.azul,
  },
  iconoTerminado: {
    backgroundColor: colores.azulProfundo,
  },
  cuerpo: {
    flex: 1,
    gap: 2,
  },
  titulo: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  texto: {
    ...tipografia.detalle,
    color: colores.textoSuave,
  },
  cerrar: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presionado: {
    opacity: 0.85,
  },
});
