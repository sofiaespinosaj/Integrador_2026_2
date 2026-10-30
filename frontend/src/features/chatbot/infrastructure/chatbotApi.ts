import axios from 'axios';
import {
  MAX_LONGITUD_MENSAJE_CHATBOT,
  mensajeErrorChatbot,
  MSG_CHATBOT_NO_CONFIGURADO,
  MSG_ERROR_CONEXION_CHATBOT,
  MSG_MENSAJE_INVALIDO_CHATBOT,
  MSG_RESPUESTA_INVALIDA_CHATBOT,
  type PeticionChatbot,
  type RespuestaChatbot,
} from '../domain/conversacionChatbot';
import { chatbotSessionStorage } from './chatbotSessionStorage';

export {
  MAX_LONGITUD_MENSAJE_CHATBOT,
  mensajeErrorChatbot,
  MSG_CHATBOT_NO_CONFIGURADO,
  MSG_ERROR_CONEXION_CHATBOT,
  MSG_MENSAJE_INVALIDO_CHATBOT,
  MSG_RESPUESTA_INVALIDA_CHATBOT,
  type PeticionChatbot,
  type RespuestaChatbot,
};

export const chatbotApi = {
  /**
   * Envía el mensaje del usuario al webhook de n8n conservando el `session_id`
   * y enviando `usuario_id: null` cuando la consulta se realiza sin sesión activa.
   */
  async enviarMensaje(mensajeUsuario: string, usuarioId?: string | null): Promise<RespuestaChatbot> {
    const limpio = mensajeUsuario.trim();
    if (!limpio || limpio.length > MAX_LONGITUD_MENSAJE_CHATBOT) {
      throw new Error(MSG_MENSAJE_INVALIDO_CHATBOT);
    }

    const webhookUrl = process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL?.trim() ?? '';
    if (!webhookUrl) {
      throw new Error(MSG_CHATBOT_NO_CONFIGURADO);
    }

    const sessionId = await chatbotSessionStorage.obtenerOCrearSessionId();
    const payload: PeticionChatbot = {
      usuario_id: usuarioId ?? null,
      session_id: sessionId,
      mensaje_usuario: limpio,
    };

    const { data } = await axios.post<RespuestaChatbot>(webhookUrl, payload, {
      timeout: 20_000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!data || typeof data.respuesta !== 'string' || !data.respuesta.trim()) {
      throw new Error(MSG_RESPUESTA_INVALIDA_CHATBOT);
    }

    return {
      ok: Boolean(data.ok),
      respuesta: data.respuesta,
      requiere_humano: Boolean(data.requiere_humano),
    };
  },
};
