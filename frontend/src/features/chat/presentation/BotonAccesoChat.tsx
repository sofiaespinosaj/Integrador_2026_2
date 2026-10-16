import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colores, radio, tipografia } from '@/core/ui/tema';

interface BotonAccesoChatProps {
  servicioId: string;
  estadoServicio: string;
  rolDestino?: 'conductor' | 'cliente';
  noLeidos?: number;
  compacto?: boolean;
}

export function BotonAccesoChat({
  servicioId,
  estadoServicio,
  rolDestino = 'conductor',
  noLeidos = 0,
  compacto = false,
}: BotonAccesoChatProps) {
  const router = useRouter();
  const esSolicitado = estadoServicio === 'solicitado';

  const textoRol = rolDestino === 'conductor' ? 'el conductor' : 'el cliente';
  const titulo = esSolicitado
    ? 'Chat disponible al asignar conductor'
    : `Chat con ${textoRol}`;

  const alPresionar = () => {
    if (esSolicitado) return;
    router.push(`/servicios/${servicioId}/chat`);
  };

  if (compacto) {
    return (
      <TouchableOpacity
        style={[styles.botonCompacto, esSolicitado ? styles.botonDeshabilitado : null]}
        onPress={alPresionar}
        disabled={esSolicitado}
        activeOpacity={0.8}
        accessibilityLabel={titulo}
      >
        <MaterialCommunityIcons
          name={esSolicitado ? 'chat-sleep-outline' : 'chat-processing-outline'}
          size={20}
          color={esSolicitado ? '#94A3B8' : '#0284C7'}
        />
        {noLeidos > 0 ? (
          <View style={styles.badgePequeno}>
            <Text style={styles.textoBadgePequeno}>{noLeidos}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={[styles.boton, esSolicitado ? styles.botonDeshabilitado : null]}
      onPress={alPresionar}
      disabled={esSolicitado}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={titulo}
    >
      <View style={styles.filaIzquierda}>
        <View style={[styles.iconoFondo, esSolicitado ? styles.iconoFondoDeshabilitado : null]}>
          <MaterialCommunityIcons
            name={esSolicitado ? 'clock-outline' : 'chat-processing-outline'}
            size={22}
            color={esSolicitado ? '#94A3B8' : '#0284C7'}
          />
        </View>
        <View style={styles.columnaTexto}>
          <Text style={[styles.tituloBoton, esSolicitado ? styles.textoDeshabilitado : null]}>
            {titulo}
          </Text>
          <Text style={styles.subtituloBoton}>
            {esSolicitado
              ? 'Te avisaremos apenas se asigne un conductor'
              : 'Coordina acceso, llaves y novedades en tiempo real'}
          </Text>
        </View>
      </View>

      <View style={styles.filaDerecha}>
        {noLeidos > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.textoBadge}>{noLeidos}</Text>
          </View>
        ) : null}
        {!esSolicitado ? (
          <MaterialCommunityIcons name="chevron-right" size={22} color="#0284C7" />
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: radio.boton,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginVertical: 8,
  },
  botonDeshabilitado: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  filaIzquierda: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconoFondo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconoFondoDeshabilitado: {
    backgroundColor: '#F1F5F9',
  },
  columnaTexto: {
    flex: 1,
  },
  tituloBoton: {
    ...tipografia.cuerpoFuerte,
    fontSize: 15,
    color: '#0369A1',
  },
  textoDeshabilitado: {
    color: '#64748B',
  },
  subtituloBoton: {
    ...tipografia.etiqueta,
    color: '#64748B',
    marginTop: 2,
  },
  filaDerecha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badge: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  textoBadge: {
    color: colores.blanco,
    fontSize: 12,
    fontWeight: '700',
  },
  botonCompacto: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E0F2FE',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  badgePequeno: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#EF4444',
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoBadgePequeno: {
    color: colores.blanco,
    fontSize: 10,
    fontWeight: '700',
  },
});
