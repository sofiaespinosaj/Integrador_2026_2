import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { RecordatorioItem } from '../domain/recordatorio';

interface BannerNotificacionRecordatorioProps {
  recordatorio: RecordatorioItem | null;
  onAbrir: (recordatorio: RecordatorioItem) => void;
  onCerrar: () => void;
}

const SEGUNDOS_VISIBLE = 8;

export function BannerNotificacionRecordatorio({
  recordatorio,
  onAbrir,
  onCerrar,
}: BannerNotificacionRecordatorioProps) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!recordatorio) return undefined;
    const t = setTimeout(onCerrar, SEGUNDOS_VISIBLE * 1000);
    return () => clearTimeout(t);
  }, [recordatorio, onCerrar]);

  if (!recordatorio) return null;

  return (
    <View style={[styles.capa, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Pressable
        onPress={() => onAbrir(recordatorio)}
        accessibilityRole="button"
        accessibilityLabel={`${recordatorio.titulo}. ${recordatorio.mensaje}. Toca para agendar lavado.`}
        accessibilityLiveRegion="polite"
        style={({ pressed }) => [styles.aviso, pressed && styles.presionado]}
      >
        <View style={styles.icono}>
          <MaterialCommunityIcons name="weather-sunny" size={24} color={colores.blanco} />
        </View>

        <View style={styles.cuerpo}>
          <View style={styles.encabezadoFila}>
            <Text style={styles.titulo} numberOfLines={1}>
              {recordatorio.titulo}
            </Text>
            <View style={styles.chipClima}>
              <Text style={styles.chipClimaTexto}>{recordatorio.climaDescripcion || 'Soleado'}</Text>
            </View>
          </View>
          <Text style={styles.texto} numberOfLines={2}>
            {recordatorio.mensaje}
          </Text>
          <Text style={styles.accionTexto}>Toca aquí para reservar tu lavado ➔</Text>
        </View>

        <Pressable
          onPress={onCerrar}
          accessibilityRole="button"
          accessibilityLabel="Cerrar notificación"
          hitSlop={8}
          style={styles.botonCerrar}
        >
          <MaterialCommunityIcons name="close" size={18} color={colores.textoSuave} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  capa: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
  },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: '#fed7aa',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
  },
  presionado: {
    opacity: 0.92,
  },
  icono: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#f59e0b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cuerpo: {
    flex: 1,
    gap: 3,
  },
  encabezadoFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  titulo: {
    ...tipografia.cuerpoFuerte,
    fontSize: 14,
    color: colores.texto,
    flex: 1,
  },
  chipClima: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  chipClimaTexto: {
    ...tipografia.ayuda,
    fontSize: 10,
    color: '#b45309',
    fontWeight: '700',
  },
  texto: {
    ...tipografia.detalle,
    fontSize: 12,
    color: colores.textoSuave,
  },
  accionTexto: {
    ...tipografia.ayuda,
    fontSize: 11,
    color: colores.azul,
    fontWeight: '600',
    marginTop: 2,
  },
  botonCerrar: {
    padding: 4,
  },
});

