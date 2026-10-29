import axios from 'axios';
import { chatbotSessionStorage } from './chatbotSessionStorage';

export interface PeticionChatbot {
  usuario_id: string;
  session_id: string;
  mensaje_usuario: string;
}

export interface RespuestaChatbot {
  ok: boolean;
  respuesta: string;
  requiere_humano: boolean;
}

const WEBHOOK_URL = process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL?.trim() ?? '';

export const MSG_CHATBOT_NO_CONFIGURADO =
  'El servicio de asistencia virtual no está configurado (EXPO_PUBLIC_CHATBOT_WEBHOOK_URL).';

export const chatbotApi = {
  /**
   * Envía el mensaje del usuario al webhook de n8n conservando el `session_id` anónimo.
   */
  async enviarMensaje(mensajeUsuario: string, usuarioId?: string): Promise<RespuestaChatbot> {
    if (!WEBHOOK_URL) {
      throw new Error(MSG_CHATBOT_NO_CONFIGURADO);
    }

    const sessionId = await chatbotSessionStorage.obtenerOCrearSessionId();
    const payload: PeticionChatbot = {
      usuario_id: usuarioId || sessionId,
      session_id: sessionId,
      mensaje_usuario: mensajeUsuario.trim(),
    };

    const { data } = await axios.post<RespuestaChatbot>(WEBHOOK_URL, payload, {
      timeout: 20_000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!data || typeof data.respuesta !== 'string') {
      throw new Error('Respuesta inválida del asistente virtual.');
    }

    return {
      ok: Boolean(data.ok),
      respuesta: data.respuesta,
      requiere_humano: Boolean(data.requiere_humano),
    };
  },
};

