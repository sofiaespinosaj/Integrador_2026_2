import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, degradado, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import {
  construirMensajeErrorChatbot,
  construirMensajesRespuestaChatbot,
  esVisibleChatbotParaUsuario,
  guardarHistorialChatbot,
  obtenerHistorialChatbot,
  puedeEnviarMensajeChatbot,
  resolverAccionPqrsChatbot,
  type MensajeChatUI,
} from '../domain/conversacionChatbot';
import { chatbotApi, MAX_LONGITUD_MENSAJE_CHATBOT } from '../infrastructure/chatbotApi';
import { chatbotSessionStorage } from '../infrastructure/chatbotSessionStorage';

export function ChatbotWidget() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, estado } = useAuth();
  const usuarioIdActual = user?.id ?? null;

  const [abierto, setAbierto] = useState(false);
  const [estadoChat, setEstadoChat] = useState<{
    usuarioId: string | null;
    mensajes: MensajeChatUI[];
  }>(() => ({
    usuarioId: usuarioIdActual,
    mensajes: obtenerHistorialChatbot(usuarioIdActual),
  }));
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [avisoPqrsSinSesion, setAvisoPqrsSinSesion] = useState<string | null>(null);

  const mensajes =
    estadoChat.usuarioId === usuarioIdActual
      ? estadoChat.mensajes
      : obtenerHistorialChatbot(usuarioIdActual);

  const flatListRef = useRef<FlatList<MensajeChatUI>>(null);
  const contadorIdRef = useRef(mensajes.length);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const siguienteId = (prefijo: string): string => {
    contadorIdRef.current += 1;
    return `${prefijo}-${Date.now()}-${contadorIdRef.current}`;
  };

  // Asegura que el UUID base exista desde que se monta el widget y limpia timers al desmontar
  useEffect(() => {
    void chatbotSessionStorage.obtenerOCrearSessionId();
    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, []);

  const actualizarMensajes = (actualizador: (prev: MensajeChatUI[]) => MensajeChatUI[]) => {
    setEstadoChat((prev) => {
      const base =
        prev.usuarioId === usuarioIdActual
          ? prev.mensajes
          : obtenerHistorialChatbot(usuarioIdActual);
      const siguiente = actualizador(base);
      guardarHistorialChatbot(usuarioIdActual, siguiente);
      return { usuarioId: usuarioIdActual, mensajes: siguiente };
    });
  };

  // Cuando el usuario tiene sesión activa, el asistente solo debe mostrarse para el rol 'cliente'
  if (!esVisibleChatbotParaUsuario(estado, user?.role)) {
    return null;
  }

  const desplazarAlFinal = () => {
    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const enviar = async () => {
    if (!puedeEnviarMensajeChatbot(texto, enviando)) return;
    const limpio = texto.trim();

    const mensajeUsuario: MensajeChatUI = {
      id: siguienteId('usr'),
      emisor: 'usuario',
      texto: limpio,
    };

    setTexto('');
    setAvisoPqrsSinSesion(null);
    actualizarMensajes((prev) => [...prev, mensajeUsuario]);
    setEnviando(true);
    desplazarAlFinal();

    try {
      const res = await chatbotApi.enviarMensaje(limpio, usuarioIdActual);
      const nuevosMensajes = construirMensajesRespuestaChatbot(res, siguienteId);
      actualizarMensajes((prev) => [...prev, ...nuevosMensajes]);
    } catch (error) {
      const mensajeError = construirMensajeErrorChatbot(error, siguienteId);
      actualizarMensajes((prev) => [...prev, mensajeError]);
    } finally {
      setEnviando(false);
      desplazarAlFinal();
    }
  };

  const irAPqrs = (mensajeId: string) => {
    const accion = resolverAccionPqrsChatbot(estado);
    if (accion.rutaDestino) {
      setAbierto(false);
      router.push(accion.rutaDestino as Href);
    } else if (accion.mostrarAvisoSinSesion) {
      setAvisoPqrsSinSesion(mensajeId);
      desplazarAlFinal();
    }
  };

  const renderMensaje = ({ item }: { item: MensajeChatUI }) => {
    if (item.emisor === 'usuario') {
      return (
        <View style={[styles.filaMensaje, styles.filaUsuario]}>
          <View style={styles.burbujaUsuario}>
            <Text style={styles.textoUsuario}>{item.texto}</Text>
          </View>
        </View>
      );
    }

    if (item.emisor === 'sistema') {
      return (
        <View style={styles.contenedorSistema}>
          <View style={styles.encabezadoSistema}>
            <MaterialCommunityIcons name="account-tie-voice" size={18} color={colores.azulProfundo} />
            <Text style={styles.tituloSistema}>Atención al cliente / Soporte</Text>
          </View>
          <Text style={styles.textoSistema}>{item.texto}</Text>

          {item.mostrarBotonPqrs ? (
            <View style={styles.bloqueAccionPqrs}>
              <Pressable
                style={styles.botonPqrs}
                onPress={() => irAPqrs(item.id)}
                accessibilityRole="button"
                accessibilityLabel="Ir al módulo de PQRS"
              >
                <MaterialCommunityIcons name="file-document-edit-outline" size={18} color={colores.blanco} />
                <Text style={styles.textoBotonPqrs}>Ir al módulo de PQRS</Text>
              </Pressable>

              {avisoPqrsSinSesion === item.id && estado !== 'conSesion' ? (
                <View style={styles.avisoLoginPqrs}>
                  <MaterialCommunityIcons name="information-outline" size={16} color={colores.info} />
                  <Text style={styles.textoAvisoLoginPqrs}>
                    Para radicar una PQRS asociada a tu cuenta, primero inicia sesión y luego entra a{' '}
                    <Text style={styles.negrita}>Perfil &gt; PQRS y Soporte</Text>.
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      );
    }

    return (
      <View style={[styles.filaMensaje, styles.filaAsistente]}>
        <View style={styles.avatarBot}>
          <MaterialCommunityIcons name="robot-happy-outline" size={18} color={colores.azul} />
        </View>
        <View style={styles.burbujaAsistente}>
          <Text style={styles.textoAsistente}>{item.texto}</Text>
        </View>
      </View>
    );
  };

  return (
    <>
      {/* Botón Flotante (FAB) */}
      <Pressable
        style={({ pressed }) => [
          styles.fab,
          { bottom: Math.max(insets.bottom, 16) + 12 },
          pressed && styles.fabPresionado,
        ]}
        onPress={() => setAbierto(true)}
        accessibilityRole="button"
        accessibilityLabel="Abrir chat de ayuda FlashWash"
      >
        <LinearGradient colors={degradado} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fabGradiente}>
          <MaterialCommunityIcons name="chat-question-outline" size={26} color={colores.blanco} />
        </LinearGradient>
      </Pressable>

      {/* Ventana Modal de Chat */}
      <Modal visible={abierto} animationType="slide" transparent onRequestClose={() => setAbierto(false)}>
        <View style={styles.modalFondo}>
          <KeyboardAvoidingView
            style={styles.modalContenedor}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            {/* Encabezado */}
            <LinearGradient
              colors={degradado}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.encabezado, { paddingTop: Math.max(insets.top, 16) }]}
            >
              <View style={styles.encabezadoInfo}>
                <View style={styles.iconoHeader}>
                  <MaterialCommunityIcons name="robot-happy" size={24} color={colores.azul} />
                </View>
                <View>
                  <Text style={styles.encabezadoTitulo}>Asistente FlashWash</Text>
                  <Text style={styles.encabezadoSubtitulo}>Soporte en línea 24/7</Text>
                </View>
              </View>

              <Pressable
                onPress={() => setAbierto(false)}
                hitSlop={12}
                style={styles.botonCerrar}
                accessibilityRole="button"
                accessibilityLabel="Cerrar chat"
              >
                <MaterialCommunityIcons name="close" size={22} color={colores.blanco} />
              </Pressable>
            </LinearGradient>

            {/* Historial de Mensajes */}
            <FlatList
              ref={flatListRef}
              data={mensajes}
              keyExtractor={(item) => item.id}
              renderItem={renderMensaje}
              contentContainerStyle={styles.listaMensajes}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={desplazarAlFinal}
              ListFooterComponent={
                enviando ? (
                  <View style={styles.indicadorEscribiendo}>
                    <ActivityIndicator size="small" color={colores.azul} />
                    <Text style={styles.textoEscribiendo}>El asistente está escribiendo...</Text>
                  </View>
                ) : undefined
              }
            />

            {/* Barra de entrada de texto */}
            <View style={[styles.barraInput, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              <TextInput
                style={styles.input}
                placeholder="Escribe tu pregunta aquí..."
                placeholderTextColor={colores.textoSuave}
                value={texto}
                onChangeText={setTexto}
                multiline
                maxLength={MAX_LONGITUD_MENSAJE_CHATBOT}
                editable={!enviando}
                returnKeyType="send"
                onSubmitEditing={() => void enviar()}
              />
              <Pressable
                style={[styles.botonEnviar, !puedeEnviarMensajeChatbot(texto, enviando) && styles.botonEnviarDeshabilitado]}
                onPress={() => void enviar()}
                disabled={!puedeEnviarMensajeChatbot(texto, enviando)}
                accessibilityRole="button"
                accessibilityLabel="Enviar mensaje"
              >
                <MaterialCommunityIcons name="send" size={20} color={colores.blanco} />
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    zIndex: 999,
    borderRadius: 30,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  fabPresionado: {
    opacity: 0.9,
    transform: [{ scale: 0.97 }],
  },
  fabGradiente: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalFondo: {
    flex: 1,
    backgroundColor: 'rgba(13, 27, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalContenedor: {
    flex: 1,
    marginTop: 48,
    backgroundColor: colores.fondo,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    overflow: 'hidden',
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  encabezadoInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconoHeader: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  encabezadoTitulo: {
    ...tipografia.cuerpoFuerte,
    color: colores.blanco,
  },
  encabezadoSubtitulo: {
    ...tipografia.ayuda,
    color: colores.espuma,
    marginTop: 2,
  },
  botonCerrar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listaMensajes: {
    padding: 16,
    gap: 12,
  },
  filaMensaje: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 4,
  },
  filaUsuario: {
    justifyContent: 'flex-end',
  },
  filaAsistente: {
    justifyContent: 'flex-start',
    gap: 8,
  },
  avatarBot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colores.espuma,
    borderWidth: 1,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  burbujaUsuario: {
    maxWidth: '78%',
    backgroundColor: colores.azul,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 4,
  },
  textoUsuario: {
    ...tipografia.cuerpo,
    color: colores.blanco,
    lineHeight: 20,
  },
  burbujaAsistente: {
    maxWidth: '78%',
    backgroundColor: colores.blanco,
    borderWidth: 1,
    borderColor: colores.borde,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
    borderBottomLeftRadius: 4,
  },
  textoAsistente: {
    ...tipografia.cuerpo,
    color: colores.texto,
    lineHeight: 21,
  },
  contenedorSistema: {
    backgroundColor: colores.espuma,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 16,
    padding: 14,
    marginVertical: 4,
  },
  encabezadoSistema: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  tituloSistema: {
    ...tipografia.etiqueta,
    color: colores.azulProfundo,
  },
  textoSistema: {
    ...tipografia.detalle,
    color: colores.texto,
    lineHeight: 20,
  },
  bloqueAccionPqrs: {
    marginTop: 12,
    gap: 8,
  },
  botonPqrs: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colores.azulProfundo,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  textoBotonPqrs: {
    ...tipografia.etiqueta,
    color: colores.blanco,
  },
  avisoLoginPqrs: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: colores.blanco,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  textoAvisoLoginPqrs: {
    flex: 1,
    ...tipografia.ayuda,
    color: colores.textoSuave,
    lineHeight: 17,
  },
  negrita: {
    fontWeight: '700',
    color: colores.texto,
  },
  indicadorEscribiendo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  textoEscribiendo: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
  barraInput: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    backgroundColor: colores.blanco,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
  },
  input: {
    ...tipografia.cuerpo,
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    backgroundColor: colores.fondo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    borderRadius: radio.campo,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colores.texto,
  },
  botonEnviar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colores.azul,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonEnviarDeshabilitado: {
    backgroundColor: colores.textoSuave,
    opacity: 0.45,
  },
});

