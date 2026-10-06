import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { useEliminarCuenta } from '@/features/cuenta/application/useEliminarCuenta';
import {
  AVISO_NO_SE_DESHACE,
  AVISO_PQRS,
  PALABRA_CONFIRMACION,
  TITULO_SE_BORRA,
  TITULO_SE_CONSERVA,
  confirmacionValida,
  textoBotonEliminar,
  textosQueSeBorra,
  textosQueSeConserva,
} from '@/features/cuenta/domain/cuenta';

// «Eliminar mi cuenta» (HU33): aviso de lo que se borra y de lo que se conserva, confirmación escribiendo ELIMINAR y
// una sola llamada. Los bloqueos (servicios, pago pendiente) se muestran con el mensaje del servidor y no borran nada.
export default function EliminarCuenta() {
  const router = useRouter();
  const { user } = useAuth();
  const { fase, eliminar } = useEliminarCuenta();
  const [texto, setTexto] = useState('');

  const enviando = fase.fase === 'enviando' || fase.fase === 'completada';
  const error = fase.fase === 'error' ? fase.error : null;
  const habilitado = confirmacionValida(texto) && !enviando;

  return (
    <FondoLavado
      titulo="Eliminar mi cuenta"
      subtitulo="Lee con calma antes de confirmar"
      encabezadoFijo
      onVolver={() => router.back()}
    >
      <Aviso tipo="error" texto={AVISO_NO_SE_DESHACE} />

      <Text style={styles.titulo}>{TITULO_SE_BORRA}</Text>
      {textosQueSeBorra(user?.role ?? null).map((t) => (
        <Text key={t} style={styles.item}>
          • {t}
        </Text>
      ))}

      <Text style={[styles.titulo, styles.separado]}>{TITULO_SE_CONSERVA}</Text>
      {textosQueSeConserva(user?.role ?? null).map((t) => (
        <Text key={t} style={styles.item}>
          • {t}
        </Text>
      ))}

      <View style={styles.pqrs}>
        <Aviso tipo="info" texto={AVISO_PQRS} />
      </View>

      <CampoTexto
        etiqueta={`Escribe ${PALABRA_CONFIRMACION} para confirmar`}
        icono="alert-outline"
        placeholder={PALABRA_CONFIRMACION}
        value={texto}
        onChangeText={setTexto}
        autoCapitalize="characters"
        autoCorrect={false}
        editable={!enviando}
      />

      {error ? <Aviso tipo="error" texto={error.mensaje} /> : null}

      <View style={styles.botones}>
        {error?.tipo === 'bloqueo' && error.accion === 'verServicios' ? (
          <Boton texto="Ver mis servicios" variante="secundario" onPress={() => router.push('/servicios' as never)} />
        ) : null}
        <Boton
          texto={textoBotonEliminar(error)}
          onPress={eliminar}
          cargando={fase.fase === 'enviando'}
          deshabilitado={!habilitado}
        />
        <Boton texto="Cancelar" variante="secundario" onPress={() => router.back()} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto, marginBottom: 6 },
  separado: { marginTop: 14 },
  item: { ...tipografia.cuerpo, color: colores.textoSuave, marginBottom: 4 },
  pqrs: { marginTop: 14 },
  botones: { marginTop: 8, gap: 12 },
});
