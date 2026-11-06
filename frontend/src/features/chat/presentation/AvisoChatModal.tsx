import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fechaLegible } from '@/core/legal/fecha';
import { MarkdownLegal } from '@/core/legal/MarkdownLegal';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores } from '@/core/ui/tema';
import { useAvisoChat } from '../application/useAvisoChat';
import {
  BOTON_ACEPTAR,
  BOTON_GUARDANDO,
  BOTON_SALIR,
  puedeAceptarAviso,
  TITULO_AVISO_CHAT,
} from '../domain/aviso-chat';

interface Props {
  // El servidor confirmó la aceptación: el chat se habilita.
  onAceptado: () => void;
  // Atrás de Android, «Ahora no» o el gesto de iOS: sale de la pantalla del chat. NUNCA habilita el chat.
  onSalir: () => void;
}

// Aviso de privacidad y términos de uso del chat (HU45). Cubre toda la vista del chat; no hay capa que cierre al tocar
// fuera. El texto sale del servidor (la app no lleva copia) y la aceptación se registra con la versión mostrada.
export function AvisoChatModal({ onAceptado, onSalir }: Props) {
  const insets = useSafeAreaInsets();
  const { fase, documento, error, aviso, cargar, aceptarAviso } = useAvisoChat(onAceptado);
  const aceptando = fase === 'aceptando';

  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onSalir}>
      <View style={[styles.raiz, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.cabecera}>
          <Pressable
            onPress={onSalir}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Salir del chat"
            style={styles.flecha}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={colores.azulProfundo} />
          </Pressable>
          <Text style={styles.titulo} accessibilityRole="header">
            {TITULO_AVISO_CHAT}
          </Text>
        </View>

        <ScrollView style={styles.cuerpo} contentContainerStyle={styles.contenido}>
          {fase === 'error' ? (
            <>
              <Aviso texto={error ?? 'No pudimos cargar el aviso'} />
              <Boton texto="Reintentar" variante="secundario" onPress={() => void cargar()} />
            </>
          ) : !documento ? (
            <ActivityIndicator size="large" color={colores.azul} style={styles.cargando} />
          ) : (
            <>
              <Text style={styles.version}>
                Versión {documento.version} · Vigente desde {fechaLegible(documento.vigenteDesde)}
              </Text>
              <MarkdownLegal contenido={documento.contenido} />
            </>
          )}
        </ScrollView>

        <View style={styles.pie}>
          {aviso ? <Aviso texto={aviso} /> : null}
          <Boton
            texto={aceptando ? BOTON_GUARDANDO : BOTON_ACEPTAR}
            deshabilitado={!puedeAceptarAviso(fase)}
            onPress={() => void aceptarAviso()}
          />
          <Boton texto={BOTON_SALIR} variante="secundario" deshabilitado={aceptando} onPress={onSalir} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: colores.fondo, paddingHorizontal: 20 },
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  flecha: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  titulo: { flex: 1, fontSize: 20, fontWeight: '700', color: colores.azulProfundo },
  cuerpo: { flex: 1 },
  contenido: { paddingBottom: 16 },
  cargando: { marginTop: 40 },
  version: { fontSize: 13, color: colores.textoSuave, marginBottom: 12 },
  pie: { paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: colores.borde },
});
