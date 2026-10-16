import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, radio, tipografia } from '@/core/ui/tema';

export interface DatosNotificacionChat {
  servicioId: string;
  remitenteNombre: string;
  remitenteRol: string;
  contenido: string;
}

interface BannerNotificacionInAppProps {
  notificacion: DatosNotificacionChat | null;
  onPress: (servicioId: string) => void;
  onDismiss: () => void;
}

export function BannerNotificacionInApp({
  notificacion,
  onPress,
  onDismiss,
}: BannerNotificacionInAppProps) {
  const insets = useSafeAreaInsets();
  const [animY] = useState(() => new Animated.Value(-120));

  const onDismissRef = useRef(onDismiss);
  useEffect(() => { onDismissRef.current = onDismiss; });

  const cerrar = useCallback(() => {
    Animated.timing(animY, {
      toValue: -140,
      duration: 200,
      useNativeDriver: true,
    }).start(() => onDismissRef.current());
  }, [animY]);

  useEffect(() => {
    if (notificacion) {
      Animated.spring(animY, {
        toValue: 0,
        useNativeDriver: true,
        bounciness: 4,
      }).start();

      const timer = setTimeout(() => {
        cerrar();
      }, 5000);

      return () => clearTimeout(timer);
    } else {
      Animated.timing(animY, {
        toValue: -140,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [notificacion, animY, cerrar]);

  if (!notificacion) return null;

  return (
    <Animated.View
      style={[
        styles.contenedor,
        {
          paddingTop: Math.max(insets.top, 12) + 6,
          transform: [{ translateY: animY }],
        },
      ]}
    >
      <TouchableOpacity
        style={styles.tarjeta}
        activeOpacity={0.9}
        onPress={() => {
          onPress(notificacion.servicioId);
          cerrar();
        }}
      >
        <View style={styles.icono}>
          <MaterialCommunityIcons name="chat-processing" size={22} color="#0284C7" />
        </View>

        <View style={styles.columnaTexto}>
          <View style={styles.filaTitulo}>
            <Text style={styles.remitente} numberOfLines={1}>
              {notificacion.remitenteNombre.trim().toLowerCase() === notificacion.remitenteRol.trim().toLowerCase()
                ? notificacion.remitenteNombre
                : `${notificacion.remitenteNombre} (${notificacion.remitenteRol})`}
            </Text>
            <Text style={styles.etiquetaAhora}>Ahora</Text>
          </View>
          <Text style={styles.cuerpo} numberOfLines={2}>
            {notificacion.contenido}
          </Text>
        </View>

        <TouchableOpacity onPress={cerrar} hitSlop={10} style={styles.botonCerrar}>
          <MaterialCommunityIcons name="close" size={18} color="#94A3B8" />
        </TouchableOpacity>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 99999,
    paddingHorizontal: 12,
  },
  tarjeta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.blanco,
    borderRadius: radio.boton,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    elevation: 6,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    gap: 12,
  },
  icono: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  columnaTexto: {
    flex: 1,
  },
  filaTitulo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  remitente: {
    ...tipografia.cuerpoFuerte,
    fontSize: 14,
    color: '#0369A1',
    flex: 1,
  },
  etiquetaAhora: {
    ...tipografia.etiqueta,
    fontSize: 11,
    color: '#94A3B8',
  },
  cuerpo: {
    ...tipografia.cuerpo,
    fontSize: 13,
    color: '#334155',
    marginTop: 2,
  },
  botonCerrar: {
    padding: 4,
  },
});
