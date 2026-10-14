import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { Casilla } from '@/core/ui/Casilla';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { PoliticaServicioEstado } from '../application/usePoliticaServicio';
import {
  ENLACE_POLITICA,
  ETIQUETA_CASILLA,
  SLUG_POLITICA_SERVICIO,
  TEXTO_CANCELACION,
  textoAceptada,
} from '../domain/politica-servicio';

interface Props {
  politica: PoliticaServicioEstado;
}

// Política de servicio y cancelación en el resumen (HU28). De arriba abajo, siempre en este orden:
//   1. La línea fija de cancelación (texto de la app, no del documento legal), visible también si ya aceptó.
//   2. Según el estado: indicador de carga; error con «Reintentar» (sin tapar el resto del resumen);
//      «Aceptaste la política… v1.0 el …» + enlace (ya aceptada) o la casilla SIN marcar + enlace.
//   3. El aviso (cambio de versión o fallo de red al aceptar), si lo hay.
// El enlace abre el visor existente, que pide el texto al servidor: la app no lleva copia del documento.
// No se obliga a leerlo: basta con que el enlace sea visible junto a la casilla.
export function PoliticaServicio({ politica }: Props) {
  const router = useRouter();
  const abrirPolitica = () => router.push({ pathname: '/legal/[doc]', params: { doc: SLUG_POLITICA_SERVICIO } });

  const enlace = (
    <Pressable onPress={abrirPolitica} accessibilityRole="link" accessibilityLabel={ENLACE_POLITICA} hitSlop={8} style={styles.enlaceArea}>
      <Text style={styles.enlace}>{ENLACE_POLITICA}</Text>
    </Pressable>
  );

  return (
    <View style={styles.caja}>
      <Text style={styles.cancelacion}>{TEXTO_CANCELACION}</Text>

      {politica.fase === 'cargando' ? <ActivityIndicator color={colores.azul} style={styles.cargando} /> : null}

      {politica.fase === 'error' ? (
        <View>
          <Aviso texto={politica.errorCarga ?? 'No pudimos cargar la política de servicio'} />
          <Boton texto="Reintentar" variante="secundario" onPress={() => void politica.cargar()} />
        </View>
      ) : null}

      {politica.fase === 'listo' && politica.estado ? (
        politica.estado.aceptada ? (
          <View>
            <Text style={styles.aceptada}>{textoAceptada(politica.estado.versionVigente, politica.estado.aceptadoAt)}</Text>
            {enlace}
          </View>
        ) : (
          <View>
            <Casilla marcada={politica.marcada} onCambiar={politica.marcar}>
              {ETIQUETA_CASILLA}
            </Casilla>
            {enlace}
          </View>
        )
      ) : null}

      {politica.aviso ? (
        <View style={styles.aviso}>
          <Aviso tipo={politica.falloAceptar ? 'error' : 'info'} texto={politica.aviso} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  caja: {
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    marginBottom: 16,
  },
  cancelacion: { ...tipografia.detalle, color: colores.texto, marginBottom: 12 },
  cargando: { marginVertical: 8 },
  aceptada: { ...tipografia.etiqueta, color: colores.azulProfundo, marginBottom: 4 },
  // Área táctil de al menos 44 dp aunque el texto sea de una línea.
  enlaceArea: { minHeight: 44, justifyContent: 'center' },
  enlace: { ...tipografia.etiqueta, color: colores.azul, textDecorationLine: 'underline' },
  aviso: { marginTop: 12 },
});
