import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, degradado, radio } from './tema';

// Burbujas decorativas del encabezado: [tamaño, top, left|right].
const BURBUJAS: { size: number; top: number; left?: number; right?: number; opacidad: number }[] = [
  { size: 140, top: -40, right: -30, opacidad: 0.12 },
  { size: 70, top: 60, left: 24, opacidad: 0.14 },
  { size: 28, top: 30, left: 110, opacidad: 0.22 },
  { size: 46, top: 150, right: 40, opacidad: 0.16 },
  { size: 18, top: 190, left: 60, opacidad: 0.25 },
];

interface Props {
  titulo: string;
  subtitulo: string;
  children: ReactNode;
  // Si se pasa, muestra una flecha para volver arriba a la izquierda.
  onVolver?: () => void;
}

// Pantalla con encabezado azul degradado (logo + burbujas) y una tarjeta blanca para el contenido.
export function FondoLavado({ titulo, subtitulo, children, onVolver }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.raiz}>
      <StatusBar style="light" />
      <LinearGradient colors={degradado} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.degradado}>
        {BURBUJAS.map((b, i) => (
          <View
            key={i}
            style={[
              styles.burbuja,
              { width: b.size, height: b.size, borderRadius: b.size / 2, top: b.top, left: b.left, right: b.right, opacity: b.opacidad },
            ]}
          />
        ))}
      </LinearGradient>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.contenido, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.marca}>
            <View style={styles.logo}>
              <MaterialCommunityIcons name="car-wash" size={44} color={colores.azul} />
            </View>
            <Text style={styles.nombre}>LavaCarTi</Text>
            <Text style={styles.lema}>Tu carro reluciente, sin salir de casa</Text>
          </View>

          <View style={styles.tarjeta}>
            <Text style={styles.titulo}>{titulo}</Text>
            <Text style={styles.subtitulo}>{subtitulo}</Text>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {onVolver ? (
        <Pressable
          onPress={onVolver}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          style={[styles.volver, { top: insets.top + 8 }]}
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colores.blanco} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: colores.fondo },
  flex: { flex: 1 },
  degradado: { position: 'absolute', top: 0, left: 0, right: 0, height: 340, overflow: 'hidden' },
  burbuja: { position: 'absolute', backgroundColor: colores.blanco },
  contenido: { flexGrow: 1, paddingHorizontal: 20 },
  volver: {
    position: 'absolute',
    left: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  marca: { alignItems: 'center', marginBottom: 24 },
  logo: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  nombre: { marginTop: 12, fontSize: 30, fontWeight: '800', color: colores.blanco, letterSpacing: 0.5 },
  lema: { marginTop: 4, fontSize: 14, color: colores.espuma },
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 24,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  titulo: { fontSize: 24, fontWeight: '700', color: colores.texto },
  subtitulo: { marginTop: 4, marginBottom: 20, fontSize: 15, color: colores.textoSuave },
});
