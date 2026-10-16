import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { formatearHoraMensaje } from '../domain/estado-chat';
import type { MensajeUI } from '../domain/mensaje';

interface BurbujaMensajeProps {
  mensaje: MensajeUI;
  esMio: boolean;
}

export function BurbujaMensaje({ mensaje, esMio }: BurbujaMensajeProps) {
  const hora = formatearHoraMensaje(mensaje.createdAt);
  const esLeido = Boolean(mensaje.leidoAt);

  return (
    <View style={[styles.contenedorFila, esMio ? styles.filaPropia : styles.filaAjena]}>
      <View style={[styles.burbuja, esMio ? styles.burbujaPropia : styles.burbujaAjena]}>
        {!esMio ? (
          <Text style={styles.nombreRemitente} numberOfLines={1}>
            {mensaje.remitenteNombre}
          </Text>
        ) : null}

        <Text style={[styles.textoMensaje, esMio ? styles.textoPropio : styles.textoAjeno]}>
          {mensaje.contenido}
        </Text>

        <View style={styles.metadatos}>
          <Text style={[styles.hora, esMio ? styles.horaPropia : styles.horaAjena]}>
            {hora}
          </Text>

          {esMio ? (
            <View style={styles.indicadorEstado}>
              {mensaje.estadoEnvio === 'enviando' ? (
                <MaterialCommunityIcons name="clock-outline" size={13} color="rgba(255,255,255,0.7)" />
              ) : mensaje.estadoEnvio === 'fallido' ? (
                <MaterialCommunityIcons name="alert-circle-outline" size={13} color="#FCA5A5" />
              ) : esLeido ? (
                <MaterialCommunityIcons name="check-all" size={15} color="#93C5FD" />
              ) : (
                <MaterialCommunityIcons name="check" size={14} color="rgba(255,255,255,0.8)" />
              )}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedorFila: {
    marginVertical: 4,
    paddingHorizontal: 12,
    flexDirection: 'row',
  },
  filaPropia: {
    justifyContent: 'flex-end',
  },
  filaAjena: {
    justifyContent: 'flex-start',
  },
  burbuja: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderRadius: radio.campo,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  burbujaPropia: {
    backgroundColor: '#0284C7',
    borderBottomRightRadius: 4,
  },
  burbujaAjena: {
    backgroundColor: '#F1F5F9',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  nombreRemitente: {
    ...tipografia.etiqueta,
    color: '#0369A1',
    fontWeight: '700',
    marginBottom: 3,
  },
  textoMensaje: {
    ...tipografia.cuerpo,
    fontSize: 15,
    lineHeight: 21,
  },
  textoPropio: {
    color: colores.blanco,
  },
  textoAjeno: {
    color: '#0F172A',
  },
  metadatos: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
    gap: 4,
  },
  hora: {
    fontSize: 11,
  },
  horaPropia: {
    color: 'rgba(255, 255, 255, 0.75)',
  },
  horaAjena: {
    color: '#64748B',
  },
  indicadorEstado: {
    marginLeft: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
