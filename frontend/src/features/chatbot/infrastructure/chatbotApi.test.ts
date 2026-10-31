import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_LONGITUD_MENSAJE_CHATBOT,
  MAX_PETICIONES_POR_MINUTO_CHATBOT,
  mensajeErrorChatbot,
  MSG_CHATBOT_NO_CONFIGURADO,
  MSG_ERROR_CONEXION_CHATBOT,
  MSG_LIMITE_PETICIONES_CHATBOT,
  MSG_MENSAJE_INVALIDO_CHATBOT,
  MSG_RESPUESTA_INVALIDA_CHATBOT,
} from '../domain/conversacionChatbot';
import { chatbotApi, reiniciarLimitePeticionesChatbot } from './chatbotApi';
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
  const webhookUrl = 'https://n8n.lavacarti.test/webhook/chat-asistente';
  const uuidCliente = '550e8400-e29b-41d4-a716-446655440000';

  beforeEach(() => {
    vi.clearAllMocks();
    reiniciarLimitePeticionesChatbot();
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = webhookUrl;
    vi.mocked(chatbotSessionStorage.obtenerOCrearSessionId).mockResolvedValue('sess-uuid-001');
  });

  afterEach(() => {
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = envOriginal;
  });

  it('rechaza mensajes vacíos o de solo espacios sin invocar el webhook', async () => {
    await expect(chatbotApi.enviarMensaje('   ', uuidCliente)).rejects.toThrow(
      MSG_MENSAJE_INVALIDO_CHATBOT,
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('rechaza mensajes que superan MAX_LONGITUD_MENSAJE_CHATBOT (500 caracteres) sin invocar el webhook', async () => {
    const demasiadoLargo = 'a'.repeat(MAX_LONGITUD_MENSAJE_CHATBOT + 1);

    await expect(chatbotApi.enviarMensaje(demasiadoLargo, uuidCliente)).rejects.toThrow(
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

    const respuesta = await chatbotApi.enviarMensaje(exacto500, uuidCliente);

    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(respuesta.respuesta).toBe('Mensaje recibido.');
  });

  it('lanza MSG_CHATBOT_NO_CONFIGURADO cuando EXPO_PUBLIC_CHATBOT_WEBHOOK_URL está vacía o no usa HTTPS', async () => {
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = '   ';
    await expect(chatbotApi.enviarMensaje('Hola', uuidCliente)).rejects.toThrow(
      MSG_CHATBOT_NO_CONFIGURADO,
    );

    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = 'http://inseguro.test/webhook';
    await expect(chatbotApi.enviarMensaje('Hola', uuidCliente)).rejects.toThrow(
      MSG_CHATBOT_NO_CONFIGURADO,
    );

    expect(axios.post).not.toHaveBeenCalled();
  });

  it('envía usuario_id UUID válido, session_id aislado por usuario y mensaje recortado al webhook de n8n', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta: 'Operamos en Manizales y Villamaría.',
        requiere_humano: false,
      },
    });

    const respuesta = await chatbotApi.enviarMensaje(
      '  ¿Cuál es la cobertura?  ',
      uuidCliente,
    );

    expect(axios.post).toHaveBeenCalledWith(
      webhookUrl,
      {
        usuario_id: uuidCliente,
        session_id: `sess-uuid-001:${uuidCliente}`,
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

  it('envía usuario_id como null y session_id con sufijo :anon sin sesión activa o si el id no es un UUID', async () => {
    vi.mocked(axios.post).mockResolvedValue({
      data: {
        ok: true,
        respuesta: 'Puedes registrarte como cliente o conductor.',
        requiere_humano: false,
      },
    });

    await chatbotApi.enviarMensaje('¿Cómo me registro?', undefined);
    expect(axios.post).toHaveBeenLastCalledWith(
      webhookUrl,
      {
        usuario_id: null,
        session_id: 'sess-uuid-001:anon',
        mensaje_usuario: '¿Cómo me registro?',
      },
      expect.any(Object),
    );

    await chatbotApi.enviarMensaje('¿Cómo inicio sesión?', 'id-no-uuid');
    expect(axios.post).toHaveBeenLastCalledWith(
      webhookUrl,
      {
        usuario_id: null,
        session_id: 'sess-uuid-001:anon',
        mensaje_usuario: '¿Cómo inicio sesión?',
      },
      expect.any(Object),
    );
  });

  it('interpreta requiere_humano correctamente cuando n8n devuelve booleanos o strings ("false" vs "true")', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: 'true',
        respuesta: 'Respuesta normal sin escalamiento.',
        requiere_humano: 'false',
      },
    });

    const resFalsoTexto = await chatbotApi.enviarMensaje('¿Qué horarios manejan?', uuidCliente);
    expect(resFalsoTexto.requiere_humano).toBe(false);

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta: 'Lamento el inconveniente. Puedes radicar una PQRS.',
        requiere_humano: 'true',
      },
    });

    const resVerdaderoTexto = await chatbotApi.enviarMensaje(
      'Quiero hablar con un asesor humano',
      uuidCliente,
    );
    expect(resVerdaderoTexto.requiere_humano).toBe(true);
  });

  it('limpia el formato Markdown crudo (**texto**, __texto__, `texto`, # al inicio) conservando numeración, saltos de línea y caracteres legítimos (#1001, 2*3)', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta:
          '### Pasos para ingresar\n1. **Inicio de sesión:** Abre la app…\n2. __Correo:__ Escribe `tu_correo@ejemplo.com`\n- Tu número de radicado será #1001 (Total: 2*3 horas).',
        requiere_humano: false,
      },
    });

    const res = await chatbotApi.enviarMensaje('¿Cómo inicio sesión?', uuidCliente);

    expect(res.respuesta).not.toContain('**');
    expect(res.respuesta).not.toContain('__');
    expect(res.respuesta).not.toContain('`');
    expect(res.respuesta).not.toMatch(/^\s*#/m);
    expect(res.respuesta).toBe(
      'Pasos para ingresar\n1. Inicio de sesión: Abre la app…\n2. Correo: Escribe tu_correo@ejemplo.com\n- Tu número de radicado será #1001 (Total: 2*3 horas).',
    );
  });

  it('lanza MSG_RESPUESTA_INVALIDA_CHATBOT cuando ok es false/"false", la respuesta no es JSON o el texto está vacío', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({
      data: { ok: false, respuesta: 'Fallo en el agente', requiere_humano: false },
    });
    await expect(chatbotApi.enviarMensaje('Hola', uuidCliente)).rejects.toThrow(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: { ok: 'false', respuesta: 'Fallo en el agente', requiere_humano: false },
    });
    await expect(chatbotApi.enviarMensaje('Hola', uuidCliente)).rejects.toThrow(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: '<html>502 Bad Gateway</html>',
    });
    await expect(chatbotApi.enviarMensaje('Hola', uuidCliente)).rejects.toThrow(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: { ok: true, respuesta: '   ', requiere_humano: false },
    });
    await expect(chatbotApi.enviarMensaje('Hola', uuidCliente)).rejects.toThrow(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );
  });

  it('aplica límite de peticiones por minuto y bloquea ráfagas excesivas con MSG_LIMITE_PETICIONES_CHATBOT', async () => {
    vi.mocked(axios.post).mockResolvedValue({
      data: {
        ok: true,
        respuesta: 'Ok',
        requiere_humano: false,
      },
    });

    for (let i = 0; i < MAX_PETICIONES_POR_MINUTO_CHATBOT; i += 1) {
      await chatbotApi.enviarMensaje(`Pregunta ${i}`, uuidCliente);
    }

    await expect(chatbotApi.enviarMensaje('Pregunta extra', uuidCliente)).rejects.toThrow(
      MSG_LIMITE_PETICIONES_CHATBOT,
    );
    expect(axios.post).toHaveBeenCalledTimes(MAX_PETICIONES_POR_MINUTO_CHATBOT);
  });

  it('propaga el rechazo cuando axios.post falla por timeout o error de red y mensajeErrorChatbot lo traduce a MSG_ERROR_CONEXION_CHATBOT', async () => {
    const errorTimeout = new Error('timeout of 20000ms exceeded');
    vi.mocked(axios.post).mockRejectedValueOnce(errorTimeout);

    let capturado: unknown;
    try {
      await chatbotApi.enviarMensaje('¿Cuánto cuesta el lavado?', uuidCliente);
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
    expect(mensajeErrorChatbot(new Error(MSG_LIMITE_PETICIONES_CHATBOT))).toBe(
      MSG_LIMITE_PETICIONES_CHATBOT,
    );
    expect(mensajeErrorChatbot(new Error(MSG_RESPUESTA_INVALIDA_CHATBOT))).toBe(
      MSG_RESPUESTA_INVALIDA_CHATBOT,
    );
  });
});
