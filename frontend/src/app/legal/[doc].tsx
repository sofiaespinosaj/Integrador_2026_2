import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { TEXTOS_LEGALES, type DocLegal } from '@/core/legal/textos';
import { colores } from '@/core/ui/tema';

export default function DocumentoLegal() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const texto = TEXTOS_LEGALES[doc as DocLegal] ?? TEXTOS_LEGALES.terminos;

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: texto.titulo,
          headerTintColor: colores.blanco,
          headerStyle: { backgroundColor: colores.azul },
          headerBackTitle: 'Volver',
        }}
      />
      <ScrollView style={styles.raiz} contentContainerStyle={styles.contenido}>
        <View style={styles.banner}>
          <MaterialCommunityIcons name="alert-outline" size={20} color="#8D5A00" />
          <Text style={styles.bannerTexto}>Texto provisional — no válido legalmente</Text>
        </View>
        {texto.parrafos.map((p, i) => (
          <Text key={i} style={styles.parrafo}>
            {p}
          </Text>
        ))}
        <Text style={styles.version}>Versión 1.0</Text>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, paddingBottom: 40 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFF4D6',
    marginBottom: 20,
  },
  bannerTexto: { flex: 1, fontSize: 14, fontWeight: '700', color: '#8D5A00' },
  parrafo: { fontSize: 16, lineHeight: 24, color: colores.texto, marginBottom: 14 },
  version: { marginTop: 8, fontSize: 13, color: colores.textoSuave },
});
