import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chatbotApi,
  MAX_LONGITUD_MENSAJE_CHATBOT,
  mensajeErrorChatbot,
  MSG_CHATBOT_NO_CONFIGURADO,
  MSG_ERROR_CONEXION_CHATBOT,
  MSG_MENSAJE_INVALIDO_CHATBOT,
  MSG_RESPUESTA_INVALIDA_CHATBOT,
} from './chatbotApi';
import { chatbotSessionStorage } from './chatbotSessionStorage';

vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
  },
}));

vi.mock('./chatbotSessionStorage', () => ({
  chatbotSessionStorage: {
    obtenerOCrearSessionId: vi.fn(),
  },
}));

describe('HU38: chatbotApi', () => {
  const envOriginal = process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL;
  const webhookUrl = 'https://n8n.flashwash.test/webhook/chat-asistente';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = webhookUrl;
    vi.mocked(chatbotSessionStorage.obtenerOCrearSessionId).mockResolvedValue('sess-uuid-001');
  });

  afterEach(() => {
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = envOriginal;
  });

  it('rechaza mensajes vacíos o de solo espacios sin invocar el webhook', async () => {
    await expect(chatbotApi.enviarMensaje('   ', 'user-1')).rejects.toThrow(
      MSG_MENSAJE_INVALIDO_CHATBOT,
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('rechaza mensajes que superan MAX_LONGITUD_MENSAJE_CHATBOT (500 caracteres) sin invocar el webhook', async () => {
    const demasiadoLargo = 'a'.repeat(MAX_LONGITUD_MENSAJE_CHATBOT + 1);

    await expect(chatbotApi.enviarMensaje(demasiadoLargo, 'user-1')).rejects.toThrow(
      MSG_MENSAJE_INVALIDO_CHATBOT,
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('acepta un mensaje en el límite exacto de MAX_LONGITUD_MENSAJE_CHATBOT (500 caracteres)', async () => {
    const exacto500 = 'x'.repeat(MAX_LONGITUD_MENSAJE_CHATBOT);
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta: 'Mensaje recibido.',
        requiere_humano: false,
      },
    });

    const respuesta = await chatbotApi.enviarMensaje(exacto500, 'user-1');

    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(respuesta.respuesta).toBe('Mensaje recibido.');
  });

  it('lanza MSG_CHATBOT_NO_CONFIGURADO cuando EXPO_PUBLIC_CHATBOT_WEBHOOK_URL está vacía', async () => {
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = '   ';

    await expect(chatbotApi.enviarMensaje('Hola', 'user-1')).rejects.toThrow(
      MSG_CHATBOT_NO_CONFIGURADO,
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('envía usuario_id autenticado, session_id aislado por usuario y mensaje recortado al webhook de n8n', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta: 'Operamos en Manizales y Villamaría.',
        requiere_humano: false,
      },
    });

    const respuesta = await chatbotApi.enviarMensaje(
      '  ¿Cuál es la cobertura?  ',
      'user-uuid-123',
    );

    expect(axios.post).toHaveBeenCalledWith(
      webhookUrl,
      {
        usuario_id: 'user-uuid-123',
        session_id: 'sess-uuid-001:user-uuid-123',
        mensaje_usuario: '¿Cuál es la cobertura?',
      },
      {
        timeout: 20_000,
        headers: { 'Content-Type': 'application/json' },
      },
    );
    expect(respuesta).toEqual({
      ok: true,
      respuesta: 'Operamos en Manizales y Villamaría.',
      requiere_humano: false,
    });
  });

  it('envía usuario_id como null y session_id con sufijo :anon cuando consulta sin sesión activa (login/registro)', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta: 'Puedes registrarte como cliente o conductor.',
        requiere_humano: false,
      },
    });

    await chatbotApi.enviarMensaje('¿Cómo me registro?', undefined);

    expect(axios.post).toHaveBeenCalledWith(
      webhookUrl,
      {
        usuario_id: null,
        session_id: 'sess-uuid-001:anon',
        mensaje_usuario: '¿Cómo me registro?',
      },
      expect.any(Object),
    );
  });

  it('habilita requiere_humano cuando el agente IA indica escalamiento a soporte PQRS', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta: 'Lamento el inconveniente. Puedes radicar una PQRS.',
        requiere_humano: true,
      },
    });

    const respuesta = await chatbotApi.enviarMensaje(
      'Quiero hablar con un asesor humano',
      'user-uuid-123',
    );

    expect(respuesta.requiere_humano).toBe(true);
  });

  it('lanza MSG_RESPUESTA_INVALIDA_CHATBOT cuando la respuesta no trae texto válido o es nula', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: { ok: true, respuesta: '   ', requiere_humano: false },
    });

    await expect(chatbotApi.enviarMensaje('Hola', 'user-1')).rejects.toThrow(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );

    vi.mocked(axios.post).mockResolvedValueOnce({ data: null });

    await expect(chatbotApi.enviarMensaje('Hola', 'user-1')).rejects.toThrow(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );
  });

  it('propaga el rechazo cuando axios.post falla por timeout o error de red y mensajeErrorChatbot lo traduce a MSG_ERROR_CONEXION_CHATBOT', async () => {
    const errorTimeout = new Error('timeout of 20000ms exceeded');
    vi.mocked(axios.post).mockRejectedValueOnce(errorTimeout);

    let capturado: unknown;
    try {
      await chatbotApi.enviarMensaje('¿Cuánto cuesta el lavado?', 'user-1');
    } catch (e) {
      capturado = e;
    }

    expect(capturado).toBe(errorTimeout);
    expect(mensajeErrorChatbot(capturado)).toBe(MSG_ERROR_CONEXION_CHATBOT);
  });

  it('mensajeErrorChatbot oculta errores crudos de Axios en inglés y conserva errores controlados en español', () => {
    expect(mensajeErrorChatbot(new Error('Request failed with status code 500'))).toBe(
      MSG_ERROR_CONEXION_CHATBOT,
    );
    expect(mensajeErrorChatbot(new Error('Network Error'))).toBe(
      MSG_ERROR_CONEXION_CHATBOT,
    );
    expect(mensajeErrorChatbot(new Error(MSG_CHATBOT_NO_CONFIGURADO))).toBe(
      MSG_CHATBOT_NO_CONFIGURADO,
    );
    expect(mensajeErrorChatbot(new Error(MSG_MENSAJE_INVALIDO_CHATBOT))).toBe(
      MSG_MENSAJE_INVALIDO_CHATBOT,
    );
    expect(mensajeErrorChatbot(new Error(MSG_RESPUESTA_INVALIDA_CHATBOT))).toBe(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );
  });
});
