import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { detectarTelefonoEnBorrador } from '../domain/estado-chat';

interface BarraEntradaMensajeProps {
  onEnviar: (texto: string) => Promise<void>;
  enviando: boolean;
  deshabilitado?: boolean;
  onFocus?: () => void;
}

export function BarraEntradaMensaje({
  onEnviar,
  enviando,
  deshabilitado = false,
  onFocus,
}: BarraEntradaMensajeProps) {
  const [texto, setTexto] = useState('');
  const [enviandoLocal, setEnviandoLocal] = useState(false);

  const tieneTelefono = detectarTelefonoEnBorrador(texto);
  const puedeEnviar = texto.trim().length > 0 && !enviando && !enviandoLocal && !deshabilitado;

  const manejarEnvio = async () => {
    if (!puedeEnviar) return;
    const aEnviar = texto;
    setTexto('');
    setEnviandoLocal(true);
    try {
      await onEnviar(aEnviar);
    } catch {
      setTexto(aEnviar); // Recuperar texto si falló
    } finally {
      setEnviandoLocal(false);
    }
  };

  return (
    <View style={styles.contenedor}>
      {tieneTelefono ? (
        <View style={styles.alertaPrivacidad}>
          <MaterialCommunityIcons name="shield-lock-outline" size={14} color="#0369A1" />
          <Text style={styles.textoAlertaPrivacidad}>
            Por seguridad, los números de teléfono se ocultan automáticamente.
          </Text>
        </View>
      ) : null}

      <View style={styles.filaInput}>
        <TextInput
          style={[styles.input, deshabilitado ? styles.inputDeshabilitado : null]}
          placeholder={deshabilitado ? 'Chat deshabilitado' : 'Escribe un mensaje...'}
          placeholderTextColor="#94A3B8"
          value={texto}
          onChangeText={setTexto}
          onFocus={onFocus}
          multiline
          maxLength={1000}
          editable={!deshabilitado && !enviando && !enviandoLocal}
        />

        <TouchableOpacity
          style={[styles.botonEnviar, !puedeEnviar ? styles.botonDeshabilitado : null]}
          onPress={manejarEnvio}
          disabled={!puedeEnviar}
          activeOpacity={0.8}
          accessibilityLabel="Enviar mensaje"
        >
          {enviando || enviandoLocal ? (
            <ActivityIndicator size="small" color={colores.blanco} />
          ) : (
            <MaterialCommunityIcons name="send" size={18} color={colores.blanco} />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: colores.blanco,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  alertaPrivacidad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 6,
  },
  textoAlertaPrivacidad: {
    ...tipografia.etiqueta,
    color: '#0369A1',
    flex: 1,
  },
  filaInput: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: radio.campo,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 44,
    maxHeight: 120,
    fontSize: 15,
    color: '#0F172A',
  },
  inputDeshabilitado: {
    backgroundColor: '#E2E8F0',
    color: '#94A3B8',
  },
  botonEnviar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0284C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  botonDeshabilitado: {
    backgroundColor: '#94A3B8',
  },
});
