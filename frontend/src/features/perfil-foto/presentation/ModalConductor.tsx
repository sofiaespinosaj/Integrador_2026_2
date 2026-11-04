import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { ResumenVista } from '../domain/resumen';
import { AvatarConductor } from './AvatarConductor';
import { ResumenRegulatorio } from './ResumenRegulatorio';

interface Props {
  visible: boolean;
  nombreCompleto: string;
  fotoUrl: string | null;
  iniciales?: string | null;
  // Resumen de verificación (RF-08): solo si el servidor lo manda.
  resumen?: ResumenVista | null;
  onErrorImagen?: () => void;
  onCerrar: () => void;
}

// HU44 · T-19 · RF-06 — Ventana emergente del conductor: foto grande y nombre completo. Se cierra tocando fuera, con el botón «Cerrar»
// (≥ 44 dp) y con Atrás de Android. Los nombres largos se ajustan en varias líneas sin tapar el botón.
export function ModalConductor({ visible, nombreCompleto, fotoUrl, iniciales, resumen, onErrorImagen, onCerrar }: Props) {
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="fade" onRequestClose={onCerrar}>
      <View style={styles.raiz} accessibilityViewIsModal>
        <Pressable style={styles.fondo} onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar datos del conductor" />
        <View style={styles.tarjeta}>
          <Text style={styles.titulo} accessibilityRole="header">
            Tu conductor
          </Text>
          <AvatarConductor fotoUrl={fotoUrl} iniciales={iniciales} lado={160} onErrorImagen={onErrorImagen} />
          <Text style={styles.nombre}>{nombreCompleto || 'Conductor asignado'}</Text>
          {resumen ? <ResumenRegulatorio resumen={resumen} /> : null}
          <View style={styles.boton}>
            <Boton texto="Cerrar" variante="secundario" onPress={onCerrar} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  fondo: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(13,27,42,0.55)' },
  tarjeta: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 14,
    padding: 24,
    borderRadius: radio.tarjeta,
    backgroundColor: colores.blanco,
  },
  titulo: { ...tipografia.etiqueta, color: colores.textoSuave, textTransform: 'uppercase', letterSpacing: 0.5 },
  nombre: { ...tipografia.seccion, color: colores.texto, textAlign: 'center' },
  boton: { alignSelf: 'stretch', marginTop: 4 },
});
