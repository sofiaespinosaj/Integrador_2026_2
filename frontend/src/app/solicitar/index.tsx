import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';

export default function ModalidadServicioScreen() {
  const router = useRouter();

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const irAManual = () => {
    router.push('/solicitar/lavadero' as Href);
  };

  const irAExpress = () => {
    router.push('/solicitar/reservar-lavado?modo=express' as Href);
  };

  return (
    <FondoLavado
      titulo="Modalidad de servicio"
      subtitulo="¿Cómo deseas programar tu lavado?"
      encabezadoFijo
      sinTarjeta
      onVolver={volver}
    >
      <View style={styles.contenedor}>
        <Text style={styles.instruccion}>
          Elige la experiencia que mejor se adapte a tus necesidades de hoy:
        </Text>

        {/* Tarjeta 1: Flujo Manual */}
        <Pressable
          style={({ pressed }) => [styles.tarjeta, pressed && styles.tarjetaPresionada]}
          onPress={irAManual}
          accessibilityRole="button"
          accessibilityLabel="Elegir mi lavadero, Flujo manual"
        >
          <View style={styles.filaEncabezado}>
            <View style={[styles.iconoContenedor, { backgroundColor: colores.espuma }]}>
              <MaterialCommunityIcons name="storefront-outline" size={28} color={colores.azul} />
            </View>
            <View style={styles.badgeContainer}>
              <View style={[styles.badge, { backgroundColor: colores.espuma }]}>
                <Text style={[styles.badgeTexto, { color: colores.azul }]}>Mayor control</Text>
              </View>
            </View>
          </View>

          <Text style={styles.tituloTarjeta}>Elegir mi lavadero</Text>
          <Text style={styles.descripcionTarjeta}>
            Tú decides dónde lavar tu vehículo. Explora el catálogo de lavaderos aliados en Manizales y escoge tu favorito.
          </Text>

          <View style={styles.separador} />

          <View style={styles.listaBeneficios}>
            <View style={styles.filaBeneficio}>
              <MaterialCommunityIcons name="check-circle-outline" size={18} color={colores.azul} />
              <Text style={styles.textoBeneficio}>Catálogo completo de lavaderos aliados</Text>
            </View>
            <View style={styles.filaBeneficio}>
              <MaterialCommunityIcons name="check-circle-outline" size={18} color={colores.azul} />
              <Text style={styles.textoBeneficio}>Elige según preferencia, sede o cercanía</Text>
            </View>
          </View>

          <View style={styles.pieTarjeta}>
            <Text style={styles.accionTexto}>Elegir lavadero manualmente</Text>
            <MaterialCommunityIcons name="chevron-right" size={20} color={colores.azul} />
          </View>
        </Pressable>

        {/* Tarjeta 2: Flujo Express */}
        <Pressable
          style={({ pressed }) => [
            styles.tarjeta,
            styles.tarjetaExpress,
            pressed && styles.tarjetaPresionada,
          ]}
          onPress={irAExpress}
          accessibilityRole="button"
          accessibilityLabel="Lavado Express, Asignación automática"
        >
          <View style={styles.filaEncabezado}>
            <View style={[styles.iconoContenedor, { backgroundColor: '#E0F2FE' }]}>
              <MaterialCommunityIcons name="lightning-bolt" size={28} color="#0284C7" />
            </View>
            <View style={styles.badgeContainer}>
              <View style={[styles.badge, { backgroundColor: '#E0F2FE' }]}>
                <Text style={[styles.badgeTexto, { color: '#0369A1' }]}>Rápido · Recomendado</Text>
              </View>
            </View>
          </View>

          <Text style={styles.tituloTarjeta}>Lavado Express</Text>
          <Text style={styles.descripcionTarjeta}>
            El camino más ágil. Asignamos automáticamente el lavadero aliado más cercano a tu dirección para que ahorres tiempo.
          </Text>

          <View style={styles.separador} />

          <View style={styles.listaBeneficios}>
            <View style={styles.filaBeneficio}>
              <MaterialCommunityIcons name="check-circle-outline" size={18} color="#0284C7" />
              <Text style={styles.textoBeneficio}>Asignación inteligente por proximidad</Text>
            </View>
            <View style={styles.filaBeneficio}>
              <MaterialCommunityIcons name="check-circle-outline" size={18} color="#0284C7" />
              <Text style={styles.textoBeneficio}>Menos pasos en la solicitud</Text>
            </View>
          </View>

          <View style={styles.pieTarjeta}>
            <Text style={[styles.accionTexto, { color: '#0284C7' }]}>Solicitar con asignación automática</Text>
            <MaterialCommunityIcons name="chevron-right" size={20} color="#0284C7" />
          </View>
        </Pressable>
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    gap: 18,
    paddingBottom: 24,
  },
  instruccion: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    marginBottom: 4,
  },
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 20,
    borderWidth: 1.5,
    borderColor: colores.borde,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  tarjetaExpress: {
    borderColor: '#BAE6FD',
  },
  tarjetaPresionada: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  filaEncabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  iconoContenedor: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeContainer: {
    flexDirection: 'row',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  badgeTexto: {
    ...tipografia.etiqueta,
    fontWeight: '700',
    fontSize: 12,
  },
  tituloTarjeta: {
    ...tipografia.seccion,
    color: colores.texto,
    marginBottom: 6,
  },
  descripcionTarjeta: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    lineHeight: 20,
  },
  separador: {
    height: 1,
    backgroundColor: colores.borde,
    marginVertical: 14,
  },
  listaBeneficios: {
    gap: 8,
    marginBottom: 16,
  },
  filaBeneficio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  textoBeneficio: {
    ...tipografia.detalle,
    color: colores.texto,
    fontSize: 13,
  },
  pieTarjeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  accionTexto: {
    ...tipografia.cuerpoFuerte,
    color: colores.azul,
    fontSize: 14,
  },
});
