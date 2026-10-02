import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { colores } from '@/core/ui/tema';
import { useDocumentos } from './useDocumentos';

// Aviso de privacidad al recoger datos (HU32, RF-07; Ley 1581, art. 12): enlaza al aviso y a la política completa.
export function AvisoPrivacidad() {
  const { deTipo } = useDocumentos();
  const aviso = deTipo('aviso');
  const politica = deTipo('privacidad');
  const abrir = (slug: string) => router.push({ pathname: '/legal/[doc]', params: { doc: slug } });

  return (
    <View style={styles.caja}>
      <MaterialCommunityIcons name="shield-account-outline" size={20} color={colores.info} />
      <Text style={styles.texto}>
        Antes de continuar, lee para qué usamos tus datos personales, con quién los compartimos y cuáles son
        tus derechos:{' '}
        {aviso ? (
          <Text style={styles.enlace} onPress={() => abrir(aviso.slug)}>
            aviso de privacidad
          </Text>
        ) : (
          'aviso de privacidad'
        )}{' '}
        y{' '}
        {politica ? (
          <Text style={styles.enlace} onPress={() => abrir(politica.slug)}>
            política de tratamiento de datos
          </Text>
        ) : (
          'política de tratamiento de datos'
        )}
        .
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colores.infoFondo,
    marginVertical: 12,
  },
  texto: { flex: 1, fontSize: 14, lineHeight: 20, color: colores.info },
  enlace: { fontWeight: '700', textDecorationLine: 'underline' },
});
