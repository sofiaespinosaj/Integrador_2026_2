import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { useChatServicio } from '@/features/chat/application/useChatServicio';
import { esChatSoloLectura } from '@/features/chat/domain/estado-chat';
import type { MensajeUI } from '@/features/chat/domain/mensaje';
import { BannerModoSoloLectura } from '@/features/chat/presentation/BannerModoSoloLectura';
import { BarraEntradaMensaje } from '@/features/chat/presentation/BarraEntradaMensaje';
import { AvisoChatModal } from '@/features/chat/presentation/AvisoChatModal';
import { BurbujaMensaje } from '@/features/chat/presentation/BurbujaMensaje';

import { useChatNotificaciones } from '@/features/chat/application/ChatNotificacionesContext';

export default function PantallaChatServicio() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const servicioId = String(id);
  const { user } = useAuth();
  const { registrarChatActivo, removerNotificacionesPorServicio } = useChatNotificaciones();
  const insets = useSafeAreaInsets();
  const listaRef = useRef<FlatList<MensajeUI>>(null);
  const [tecladoVisible, setTecladoVisible] = useState(false);
  const pathname = usePathname();
  // La pantalla puede seguir montada al cambiar de pestaña: la ruta real indica si el chat está a la vista.
  const estaEnFoco = pathname.includes(servicioId) && pathname.includes('/chat');

  const {
    cargando,
    error,
    estadoChat,
    mensajes,
    enviando,
    enviarMensaje,
    recargar,
    avisoPendiente,
    alAceptarAviso,
  } = useChatServicio(servicioId, estaEnFoco);

  // Lista de mensajes con clave id estrictamente única para evitar advertencias de FlatList
  const listaMensajes = useMemo(() => {
    const vistos = new Set<string>();
    return mensajes.filter((m) => {
      if (!m.id || vistos.has(m.id)) return false;
      vistos.add(m.id);
      return true;
    });
  }, [mensajes]);

  // Función para desplazarse al último mensaje de forma segura
  const irAlFinal = (animado = true) => {
    listaRef.current?.scrollToEnd({ animated: animado });
  };

  // Auto-scroll y registro de foco activo en la pantalla de chat
  useFocusEffect(
    useCallback(() => {
      registrarChatActivo(servicioId);
      removerNotificacionesPorServicio(servicioId);
      irAlFinal(false);
      const t1 = setTimeout(() => irAlFinal(false), 80);
      const t2 = setTimeout(() => irAlFinal(true), 320);
      return () => {
        registrarChatActivo(null);
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }, [servicioId, registrarChatActivo, removerNotificacionesPorServicio])
  );

  // Scroll al final al terminar de cargar los mensajes
  useEffect(() => {
    if (!cargando && listaMensajes.length > 0) {
      const t1 = setTimeout(() => irAlFinal(false), 60);
      const t2 = setTimeout(() => irAlFinal(true), 280);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [cargando, listaMensajes.length]);

  // Auto-scroll al final al recibir o actualizar mensajes
  useEffect(() => {
    if (listaMensajes.length > 0) {
      const timer = setTimeout(() => {
        irAlFinal(true);
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [listaMensajes.length]);

  // Listener para subir la conversación automáticamente al abrir el teclado
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      setTecladoVisible(true);
      setTimeout(() => irAlFinal(true), 60);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setTecladoVisible(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const volver = () => {
    router.replace(`/servicios/${servicioId}` as Href);
  };

  const manejarEnviar = async (texto: string) => {
    await enviarMensaje(texto);
    setTimeout(() => irAlFinal(true), 60);
  };

  const esSoloLectura = estadoChat ? esChatSoloLectura(estadoChat.modo) : false;
  const esDeshabilitado = estadoChat?.modo === 'deshabilitado';
  const otroParticipante = estadoChat?.otroParticipante;

  const tituloHeader = otroParticipante
    ? `${otroParticipante.nombre}`
    : 'Chat del servicio';
  const subtituloHeader = otroParticipante
    ? otroParticipante.rol === 'conductor'
      ? 'Conductor asignado'
      : 'Cliente LavaCarTi'
    : 'LavaCarTi';

  return (
    <View style={[styles.raiz, { paddingTop: insets.top }]}>
      {/* Encabezado Seguro sin exposición de números telefónicos */}
      <View style={styles.encabezado}>
        <TouchableOpacity
          style={styles.botonVolver}
          onPress={volver}
          activeOpacity={0.7}
          accessibilityLabel="Volver al servicio"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.avatar}>
          <MaterialCommunityIcons
            name={otroParticipante?.rol === 'conductor' ? 'car-wash' : 'account'}
            size={22}
            color={colores.blanco}
          />
        </View>

        <View style={styles.infoEncabezado}>
          <Text style={styles.tituloHeader} numberOfLines={1}>
            {tituloHeader}
          </Text>
          <View style={styles.filaSubtitulo}>
            <View style={[styles.puntoEnVivo, esSoloLectura ? styles.puntoGris : null]} />
            <Text style={styles.subtituloHeader} numberOfLines={1}>
              {subtituloHeader} • {esSoloLectura ? 'Solo lectura' : 'En vivo'}
            </Text>
          </View>
        </View>

        <View style={styles.badgePrivacidad}>
          <MaterialCommunityIcons name="shield-check" size={18} color="#0284C7" />
        </View>
      </View>

      {/* Contenido principal con ajuste dinámico de teclado */}
      <KeyboardAvoidingView
        style={styles.contenedorFlex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {cargando ? (
          <View style={styles.centro}>
            <ActivityIndicator size="large" color="#0284C7" />
            <Text style={styles.textoCargando}>Cargando mensajes del servicio...</Text>
          </View>
        ) : error ? (
          <View style={styles.centro}>
            <MaterialCommunityIcons name="alert-circle-outline" size={48} color="#EF4444" />
            <Text style={styles.textoError}>{error}</Text>
            <TouchableOpacity style={styles.botonReintentar} onPress={recargar}>
              <Text style={styles.textoBotonReintentar}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        ) : esDeshabilitado ? (
          <View style={styles.centro}>
            <MaterialCommunityIcons name="clock-outline" size={54} color="#64748B" />
            <Text style={styles.tituloDeshabilitado}>Chat no disponible aún</Text>
            <Text style={styles.textoDeshabilitado}>
              {estadoChat?.motivo ||
                'El chat se habilitará automáticamente tan pronto como un conductor sea asignado a tu servicio.'}
            </Text>
            <TouchableOpacity style={styles.botonVolverServicio} onPress={volver}>
              <Text style={styles.textoBotonVolver}>Volver al detalle del servicio</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <FlatList
              ref={listaRef}
              data={listaMensajes}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <BurbujaMensaje mensaje={item} esMio={item.remitenteId === user?.id} />
              )}
              contentContainerStyle={styles.listaContenido}
              showsVerticalScrollIndicator={false}
              onContentSizeChange={() => {
                irAlFinal(true);
              }}
              onLayout={() => {
                irAlFinal(false);
              }}
              ListHeaderComponent={
                <View style={styles.avisoInicio}>
                  <MaterialCommunityIcons name="shield-lock-outline" size={16} color="#0369A1" />
                  <Text style={styles.textoAvisoInicio}>
                    Chat seguro interno. Los números personales están protegidos. Coordina aquí la entrega, llaves y detalles del lavado.
                  </Text>
                </View>
              }
              ListEmptyComponent={
                <View style={styles.listaVacia}>
                  <MaterialCommunityIcons name="chat-outline" size={40} color="#CBD5E1" />
                  <Text style={styles.textoVacio}>
                    No hay mensajes aún. Envía el primero para coordinar con {tituloHeader}.
                  </Text>
                </View>
              }
            />

            {/* Banner de solo lectura o Barra de entrada con padding inferior adaptable */}
            {esSoloLectura ? (
              <BannerModoSoloLectura motivo={estadoChat?.motivo} />
            ) : (
              <View
                style={{
                  paddingBottom: tecladoVisible
                    ? 4
                    : insets.bottom > 0
                      ? insets.bottom
                      : 8,
                }}
              >
                <BarraEntradaMensaje
                  onEnviar={manejarEnviar}
                  enviando={enviando}
                  deshabilitado={avisoPendiente}
                  onFocus={() => {
                    setTimeout(() => irAlFinal(true), 120);
                  }}
                />
              </View>
            )}
          </>
        )}
      </KeyboardAvoidingView>

      {/* HU45: hasta aceptar el aviso del chat, el modal cubre toda la vista. Salir (Atrás, «Ahora no») no habilita el chat. */}
      {avisoPendiente ? <AvisoChatModal onAceptado={alAceptarAviso} onSalir={volver} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: {
    flex: 1,
    backgroundColor: colores.blanco,
  },
  contenedorFlex: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colores.blanco,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  botonVolver: {
    padding: 6,
    borderRadius: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#0284C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  infoEncabezado: {
    flex: 1,
  },
  tituloHeader: {
    ...tipografia.cuerpoFuerte,
    fontSize: 16,
    color: '#0F172A',
  },
  filaSubtitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  puntoEnVivo: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },
  puntoGris: {
    backgroundColor: '#94A3B8',
  },
  subtituloHeader: {
    ...tipografia.etiqueta,
    color: '#64748B',
  },
  badgePrivacidad: {
    padding: 6,
  },
  centro: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  textoCargando: {
    ...tipografia.cuerpo,
    color: '#64748B',
  },
  textoError: {
    ...tipografia.cuerpo,
    color: '#EF4444',
    textAlign: 'center',
  },
  botonReintentar: {
    backgroundColor: '#0284C7',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radio.boton,
  },
  textoBotonReintentar: {
    color: colores.blanco,
    fontWeight: '600',
  },
  tituloDeshabilitado: {
    ...tipografia.seccion,
    fontSize: 18,
    color: '#1E293B',
    marginTop: 6,
  },
  textoDeshabilitado: {
    ...tipografia.cuerpo,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
  },
  botonVolverServicio: {
    marginTop: 12,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radio.boton,
  },
  textoBotonVolver: {
    color: '#0369A1',
    fontWeight: '600',
  },
  listaContenido: {
    paddingVertical: 12,
  },
  avisoInicio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E0F2FE',
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radio.campo,
  },
  textoAvisoInicio: {
    ...tipografia.etiqueta,
    color: '#0369A1',
    flex: 1,
    lineHeight: 18,
  },
  listaVacia: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 30,
    gap: 10,
  },
  textoVacio: {
    ...tipografia.cuerpo,
    color: '#94A3B8',
    textAlign: 'center',
  },
});
