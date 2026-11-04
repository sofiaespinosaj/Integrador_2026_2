import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { PermisoNegado } from '../application/useFotoPerfil';

interface Props {
  visible: boolean;
  // «Quitar foto» solo aparece si la persona ya tiene foto (RF-02.1).
  puedeQuitar: boolean;
  permiso: PermisoNegado | null;
  onTomar: () => void;
  onElegir: () => void;
  onQuitar: () => void;
  onCerrar: () => void;
}

const MENSAJE_PERMISO = {
  camara: 'Necesitamos la cámara para tomar tu foto. Puedes elegir una de la galería.',
  galeria: 'Necesitamos acceso a tus fotos para elegirla. Puedes tomar una con la cámara.',
} as const;

// Hoja inferior con las opciones de la foto de perfil. Se cierra tocando fuera, con «Cancelar» o con Atrás de Android.
// Si un permiso se negó: mensaje claro; si se negó «para siempre», solo se ofrece «Abrir ajustes» (no se vuelve a pedir en bucle).
export function HojaCambiarFoto({ visible, puedeQuitar, permiso, onTomar, onElegir, onQuitar, onCerrar }: Props) {
  const insets = useSafeAreaInsets();
  const bloqueado = permiso?.bloqueado === true;

  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={onCerrar}>
      <View style={styles.raiz}>
        <Pressable style={styles.fondo} onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar opciones de foto" />
        <View style={[styles.hoja, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.titulo} accessibilityRole="header">
            Foto de perfil
          </Text>

          {permiso ? (
            <View style={styles.permiso} accessibilityRole="alert">
              <MaterialCommunityIcons name="shield-alert-outline" size={20} color={colores.alertaTexto} />
              <Text style={styles.permisoTexto}>{MENSAJE_PERMISO[permiso.origen]}</Text>
            </View>
          ) : null}

          {bloqueado ? (
            <Opcion icono="cog-outline" texto="Abrir ajustes" onPress={() => void Linking.openSettings()} />
          ) : (
            <>
              <Opcion icono="camera-outline" texto="Tomar foto" onPress={onTomar} />
              <Opcion icono="image-outline" texto="Elegir de la galería" onPress={onElegir} />
            </>
          )}
          {puedeQuitar ? <Opcion icono="trash-can-outline" texto="Quitar foto" peligro onPress={onQuitar} /> : null}
          <Opcion icono="close" texto="Cancelar" suave onPress={onCerrar} />
        </View>
      </View>
    </Modal>
  );
}

function Opcion({ icono, texto, onPress, peligro, suave }: { icono: ComponentProps<typeof MaterialCommunityIcons>['name']; texto: string; onPress: () => void; peligro?: boolean; suave?: boolean }) {
  const color = peligro ? colores.error : suave ? colores.textoSuave : colores.azulProfundo;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={texto} style={({ pressed }) => [styles.opcion, pressed && styles.presionada]}>
      <MaterialCommunityIcons name={icono} size={24} color={color} />
      <Text style={[styles.opcionTexto, { color }]}>{texto}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, justifyContent: 'flex-end' },
  fondo: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(13,27,42,0.45)' },
  hoja: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    backgroundColor: colores.blanco,
    paddingTop: 16,
    paddingHorizontal: 16,
    gap: 4,
  },
  titulo: { ...tipografia.seccion, color: colores.texto, marginBottom: 8 },
  permiso: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: colores.alertaFondo, marginBottom: 8 },
  permisoTexto: { ...tipografia.detalle, flex: 1, color: colores.alertaTexto },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 8, borderRadius: radio.campo },
  presionada: { backgroundColor: colores.espuma },
  opcionTexto: { ...tipografia.cuerpoFuerte, flex: 1 },
});
