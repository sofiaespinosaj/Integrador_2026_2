import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { authApi } from '@/features/auth/infrastructure/auth';
import { MSG_TELEFONO, normalizarTelefono, telefonoValido } from '@/features/auth/domain/telefono';

// Teléfono de contacto de cliente y conductor. A diferencia de los datos oficiales de identidad, la persona sí puede cambiarlo o quitarlo.
export function CampoTelefonoPerfil({ actual, alGuardar }: { actual?: string; alGuardar: () => Promise<void> }) {
  const [valor, setValor] = useState(actual ?? '');
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string } | null>(null);

  const valido = telefonoValido(valor);
  const cambio = normalizarTelefono(valor) !== (actual ?? '');

  const guardar = async () => {
    setGuardando(true);
    setAviso(null);
    try {
      await authApi.updateTelefono(normalizarTelefono(valor));
      await alGuardar();
      Alert.alert(
        normalizarTelefono(valor) === '' ? 'Teléfono eliminado' : 'Teléfono guardado',
        normalizarTelefono(valor) === '' ? 'Quitamos tu teléfono de contacto.' : 'Tu teléfono de contacto se guardó correctamente.',
      );
    } catch (e) {
      setAviso({ texto: mensajeDeError(e) });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <View style={styles.contenedor}>
      <CampoTexto
        etiqueta="Teléfono de contacto"
        icono="phone-outline"
        placeholder="Ej: 300 123 4567"
        value={valor}
        onChangeText={setValor}
        keyboardType="phone-pad"
        maxLength={20}
        ayuda={valido ? 'Opcional. Puedes dejarlo vacío para quitarlo.' : MSG_TELEFONO}
        ayudaError={!valido}
      />
      {aviso ? <Aviso texto={aviso.texto} tipo="error" /> : null}
      <Boton texto="Guardar teléfono" onPress={guardar} cargando={guardando} deshabilitado={!valido || !cambio} />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { gap: 12, marginTop: 8 },
});
