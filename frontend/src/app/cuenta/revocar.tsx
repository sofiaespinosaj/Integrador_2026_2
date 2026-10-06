import { useRouter } from 'expo-router';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useRevocarBiometria } from '@/features/cuenta/application/useRevocarBiometria';
import {
  TEXTOS_REVOCAR,
  TITULO_REVOCAR_AVISO,
  TITULO_REVOCAR_PREGUNTA,
  TEXTO_REVOCAR_PREGUNTA,
} from '@/features/cuenta/domain/cuenta';

// «Revocar autorización biométrica» (HU33, RF-70 a RF-76): borra los datos biométricos y DESACTIVA la cuenta (no la elimina).
// Los bloqueos (servicios, pago pendiente) se muestran con el mensaje del servidor y no cambian nada.
export default function RevocarBiometria() {
  const router = useRouter();
  const { fase, revocar } = useRevocarBiometria();

  const enviando = fase.fase === 'enviando' || fase.fase === 'completada';
  const error = fase.fase === 'error' ? fase.error : null;

  const confirmar = () =>
    Alert.alert(TITULO_REVOCAR_PREGUNTA, TEXTO_REVOCAR_PREGUNTA, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Revocar', style: 'destructive', onPress: () => void revocar() },
    ]);

  return (
    <FondoLavado
      titulo="Revocar autorización"
      subtitulo="Tu cuenta quedará desactivada"
      encabezadoFijo
      onVolver={() => router.back()}
    >
      <Aviso tipo="info" texto={TITULO_REVOCAR_AVISO} />

      {TEXTOS_REVOCAR.map((t) => (
        <Text key={t} style={styles.item}>
          • {t}
        </Text>
      ))}

      {error ? <Aviso tipo="error" texto={error.mensaje} /> : null}

      <View style={styles.botones}>
        {error?.tipo === 'bloqueo' && error.accion === 'verServicios' ? (
          <Boton texto="Ver mis servicios" variante="secundario" onPress={() => router.push('/servicios' as never)} />
        ) : null}
        <Boton
          texto={error?.tipo === 'sinConexion' ? 'Reintentar' : 'Revocar autorización'}
          onPress={confirmar}
          cargando={fase.fase === 'enviando'}
          deshabilitado={enviando && fase.fase !== 'enviando'}
        />
        <Boton texto="Cancelar" variante="secundario" onPress={() => router.back()} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  item: { ...tipografia.cuerpo, color: colores.textoSuave, marginBottom: 6 },
  botones: { marginTop: 14, gap: 12 },
});
