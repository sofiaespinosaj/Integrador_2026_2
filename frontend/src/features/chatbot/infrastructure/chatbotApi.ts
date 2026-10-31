import axios from 'axios';
import {
  construirSessionIdContextual,
  interpretarBooleanoWebhook,
  limpiarFormatoRespuesta,
  MAX_LONGITUD_MENSAJE_CHATBOT,
  MAX_PETICIONES_POR_MINUTO_CHATBOT,
  MSG_CHATBOT_NO_CONFIGURADO,
  MSG_LIMITE_PETICIONES_CHATBOT,
  MSG_MENSAJE_INVALIDO_CHATBOT,
  MSG_RESPUESTA_INVALIDA_CHATBOT,
  normalizarUsuarioIdWebhook,
  VENTANA_RATE_LIMIT_CHATBOT_MS,
  type PeticionChatbot,
  type RespuestaChatbot,
} from '../domain/conversacionChatbot';
import { chatbotSessionStorage } from './chatbotSessionStorage';

let marcasDeTiempoEnvios: number[] = [];

function verificarLimitePeticiones(ahoraMs = Date.now()): void {
  marcasDeTiempoEnvios = marcasDeTiempoEnvios.filter(
    (t) => ahoraMs - t < VENTANA_RATE_LIMIT_CHATBOT_MS,
  );
  if (marcasDeTiempoEnvios.length >= MAX_PETICIONES_POR_MINUTO_CHATBOT) {
    throw new Error(MSG_LIMITE_PETICIONES_CHATBOT);
  }
  marcasDeTiempoEnvios.push(ahoraMs);
}

export function reiniciarLimitePeticionesChatbot(): void {
  marcasDeTiempoEnvios = [];
}

function esUrlWebhookValida(url: string): boolean {
  return /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(url);
}

export const chatbotApi = {
  /**
   * Envía el mensaje del usuario al webhook de n8n aislando el `session_id` por contexto,
   * validando límites de uso y normalizando `usuario_id` y booleanos de respuesta.
   */
  async enviarMensaje(mensajeUsuario: string, usuarioId?: string | null): Promise<RespuestaChatbot> {
    const limpio = mensajeUsuario.trim();
    if (!limpio || limpio.length > MAX_LONGITUD_MENSAJE_CHATBOT) {
      throw new Error(MSG_MENSAJE_INVALIDO_CHATBOT);
    }

    const webhookUrl = process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL?.trim() ?? '';
    if (!webhookUrl || !esUrlWebhookValida(webhookUrl)) {
      throw new Error(MSG_CHATBOT_NO_CONFIGURADO);
    }

    verificarLimitePeticiones();

    const sessionIdBase = await chatbotSessionStorage.obtenerOCrearSessionId();
    const usuarioNormalizado = normalizarUsuarioIdWebhook(usuarioId);
    const payload: PeticionChatbot = {
      usuario_id: usuarioNormalizado,
      session_id: construirSessionIdContextual(sessionIdBase, usuarioNormalizado),
      mensaje_usuario: limpio,
    };

    const { data } = await axios.post<unknown>(webhookUrl, payload, {
      timeout: 20_000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    if (!data || typeof data !== 'object') {
      throw new Error(MSG_RESPUESTA_INVALIDA_CHATBOT);
    }

    const cuerpo = data as Record<string, unknown>;
    const ok = cuerpo.ok === undefined ? true : interpretarBooleanoWebhook(cuerpo.ok);
    const respuesta =
      typeof cuerpo.respuesta === 'string' ? limpiarFormatoRespuesta(cuerpo.respuesta) : '';

    if (!ok || !respuesta) {
      throw new Error(MSG_RESPUESTA_INVALIDA_CHATBOT);
    }

    return {
      ok: true,
      respuesta,
      requiere_humano: interpretarBooleanoWebhook(cuerpo.requiere_humano),
    };
  },
};
