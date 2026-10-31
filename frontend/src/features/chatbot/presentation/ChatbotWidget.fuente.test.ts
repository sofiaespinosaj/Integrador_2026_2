import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  construirMensajeErrorChatbot,
  construirMensajesRespuestaChatbot,
  construirSessionIdContextual,
  ejecutarAccionPqrsChatbot,
  ejecutarEnvioMensajeChatbot,
  esVisibleChatbotParaUsuario,
  guardarHistorialChatbot,
  interpretarBooleanoWebhook,
  limpiarFormatoRespuesta,
  limpiarHistorialChatbot,
  MAX_LONGITUD_MENSAJE_CHATBOT,
  MENSAJE_BIENVENIDA,
  MSG_CHATBOT_NO_CONFIGURADO,
  MSG_ERROR_CONEXION_CHATBOT,
  MSG_RESPUESTA_INVALIDA_CHATBOT,
  obtenerHistorialChatbot,
  puedeEnviarMensajeChatbot,
  resolverAccionPqrsChatbot,
  TEXTO_ESCALAMIENTO_PQRS,
  type MensajeChatUI,
} from '../domain/conversacionChatbot';
import { chatbotApi, reiniciarLimitePeticionesChatbot } from '../infrastructure/chatbotApi';
import { chatbotSessionStorage } from '../infrastructure/chatbotSessionStorage';

vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
  },
}));

vi.mock('../infrastructure/chatbotSessionStorage', () => ({
  chatbotSessionStorage: {
    obtenerOCrearSessionId: vi.fn(),
    limpiarSessionId: vi.fn(),
  },
}));

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

const sinComentarios = (codigo: string) =>
  codigo
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/.*$/gm, '');

describe('HU38: Ejecución de comportamiento del Widget de Chatbot (envío, errores y PQRS)', () => {
  const envOriginal = process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL;
  const webhookUrl = 'https://n8n.lavacarti.test/webhook/chat-asistente';
  const uuidCliente = '550e8400-e29b-41d4-a716-446655440000';

  beforeEach(() => {
    vi.clearAllMocks();
    reiniciarLimitePeticionesChatbot();
    limpiarHistorialChatbot();
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = webhookUrl;
    vi.mocked(chatbotSessionStorage.obtenerOCrearSessionId).mockResolvedValue('sess-001');
  });

  afterEach(() => {
    process.env.EXPO_PUBLIC_CHATBOT_WEBHOOK_URL = envOriginal;
  });

  const crearArnésWidget = () => {
    let seq = 0;
    let textoActual = '';
    let avisoPqrsId: string | null = null;
    const historial: MensajeChatUI[] = [MENSAJE_BIENVENIDA];
    const estadosEnviando: boolean[] = [];
    let scrolls = 0;
    let modalAbierto = true;
    const rutasNavegadas: string[] = [];

    const generarId = (p: string) => `${p}-${++seq}`;

    return {
      historial,
      estadosEnviando,
      rutasNavegadas,
      getTexto: () => textoActual,
      setTexto: (t: string) => {
        textoActual = t;
      },
      getAvisoPqrsId: () => avisoPqrsId,
      getModalAbierto: () => modalAbierto,
      getScrolls: () => scrolls,
      generarId,
      callbacksEnvio: {
        limpiarTexto: () => {
          textoActual = '';
        },
        limpiarAvisoPqrs: () => {
          avisoPqrsId = null;
        },
        agregarMensajes: (nuevos: MensajeChatUI[]) => {
          historial.push(...nuevos);
        },
        setEnviando: (e: boolean) => {
          estadosEnviando.push(e);
        },
        desplazarAlFinal: () => {
          scrolls += 1;
        },
      },
      callbacksPqrs: {
        cerrarModal: () => {
          modalAbierto = false;
        },
        navegar: (ruta: '/pqrs/nueva') => {
          rutasNavegadas.push(ruta);
        },
        mostrarAvisoEnMensaje: (id: string) => {
          avisoPqrsId = id;
        },
        desplazarAlFinal: () => {
          scrolls += 1;
        },
      },
    };
  };

  it('ejecuta navegación a /pqrs/nueva y cierra el modal cuando el usuario tiene sesión activa', () => {
    const arnés = crearArnésWidget();

    ejecutarAccionPqrsChatbot('conSesion', 'sys-2', arnés.callbacksPqrs);

    expect(arnés.getModalAbierto()).toBe(false);
    expect(arnés.rutasNavegadas).toEqual(['/pqrs/nueva']);
    expect(arnés.getAvisoPqrsId()).toBeNull();
  });

  it('muestra aviso sobre el mensaje pulsado sin navegar cuando el usuario está sin sesión (login/registro)', () => {
    const arnés = crearArnésWidget();

    ejecutarAccionPqrsChatbot('sinSesion', 'sys-99', arnés.callbacksPqrs);

    expect(arnés.getModalAbierto()).toBe(true);
    expect(arnés.rutasNavegadas).toHaveLength(0);
    expect(arnés.getAvisoPqrsId()).toBe('sys-99');
    expect(arnés.getScrolls()).toBe(1);
  });

  it('cuando n8n devuelve requiere_humano como texto "false", NO agrega tarjeta de escalamiento a PQRS', async () => {
    const arnés = crearArnésWidget();
    arnés.setTexto('¿Cuáles son los métodos de pago?');

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: 'true',
        respuesta: 'Aceptamos PSE y Bre-B a través de Megapagos.',
        requiere_humano: 'false',
      },
    });

    const exito = await ejecutarEnvioMensajeChatbot(
      arnés.getTexto(),
      false,
      uuidCliente,
      (m, u) => chatbotApi.enviarMensaje(m, u),
      arnés.generarId,
      arnés.callbacksEnvio,
    );

    expect(exito).toBe(true);
    expect(arnés.getTexto()).toBe('');
    expect(arnés.estadosEnviando).toEqual([true, false]);
    expect(arnés.historial).toEqual([
      MENSAJE_BIENVENIDA,
      { id: 'usr-1', emisor: 'usuario', texto: '¿Cuáles son los métodos de pago?' },
      { id: 'bot-2', emisor: 'asistente', texto: 'Aceptamos PSE y Bre-B a través de Megapagos.' },
    ]);
  });

  it('cuando n8n devuelve requiere_humano como texto "true", agrega burbuja del asistente y tarjeta de sistema con botón a PQRS', async () => {
    const arnés = crearArnésWidget();
    arnés.setTexto('Estoy inconforme con el servicio');

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: true,
        respuesta: 'Lamento mucho tu inconformidad.',
        requiere_humano: 'true',
      },
    });

    const exito = await ejecutarEnvioMensajeChatbot(
      arnés.getTexto(),
      false,
      uuidCliente,
      (m, u) => chatbotApi.enviarMensaje(m, u),
      arnés.generarId,
      arnés.callbacksEnvio,
    );

    expect(exito).toBe(true);
    expect(arnés.historial).toEqual([
      MENSAJE_BIENVENIDA,
      { id: 'usr-1', emisor: 'usuario', texto: 'Estoy inconforme con el servicio' },
      { id: 'bot-2', emisor: 'asistente', texto: 'Lamento mucho tu inconformidad.' },
      {
        id: 'sys-3',
        emisor: 'sistema',
        texto: TEXTO_ESCALAMIENTO_PQRS,
        mostrarBotonPqrs: true,
      },
    ]);
  });

  it('cuando el webhook responde ok: false, agrega mensaje de error con botón a PQRS (mostrarBotonPqrs: true)', async () => {
    const arnés = crearArnésWidget();
    arnés.setTexto('¿Dónde está mi vehículo?');

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: {
        ok: false,
        respuesta: 'Error al consultar el modelo',
        requiere_humano: false,
      },
    });

    const exito = await ejecutarEnvioMensajeChatbot(
      arnés.getTexto(),
      false,
      uuidCliente,
      (m, u) => chatbotApi.enviarMensaje(m, u),
      arnés.generarId,
      arnés.callbacksEnvio,
    );

    expect(exito).toBe(false);
    expect(arnés.historial).toEqual([
      MENSAJE_BIENVENIDA,
      { id: 'usr-1', emisor: 'usuario', texto: '¿Dónde está mi vehículo?' },
      {
        id: 'err-2',
        emisor: 'sistema',
        texto: MSG_RESPUESTA_INVALIDA_CHATBOT,
        mostrarBotonPqrs: true,
      },
    ]);
  });

  it('cuando el webhook devuelve respuesta sin JSON (HTML/texto) o falla por timeout, incluye botón a PQRS en la tarjeta de error', async () => {
    const arnés = crearArnésWidget();
    arnés.setTexto('Hola');

    vi.mocked(axios.post).mockResolvedValueOnce({
      data: '<html>504 Gateway Time-out</html>',
    });

    const exitoSinJson = await ejecutarEnvioMensajeChatbot(
      arnés.getTexto(),
      false,
      uuidCliente,
      (m, u) => chatbotApi.enviarMensaje(m, u),
      arnés.generarId,
      arnés.callbacksEnvio,
    );

    expect(exitoSinJson).toBe(false);
    expect(arnés.historial.at(-1)).toEqual({
      id: 'err-2',
      emisor: 'sistema',
      texto: MSG_RESPUESTA_INVALIDA_CHATBOT,
      mostrarBotonPqrs: true,
    });

    arnés.setTexto('Segundo intento');
    vi.mocked(axios.post).mockRejectedValueOnce(new Error('timeout of 20000ms exceeded'));

    const exitoTimeout = await ejecutarEnvioMensajeChatbot(
      arnés.getTexto(),
      false,
      uuidCliente,
      (m, u) => chatbotApi.enviarMensaje(m, u),
      arnés.generarId,
      arnés.callbacksEnvio,
    );

    expect(exitoTimeout).toBe(false);
    expect(arnés.historial.at(-1)).toEqual({
      id: 'err-4',
      emisor: 'sistema',
      texto: MSG_ERROR_CONEXION_CHATBOT,
      mostrarBotonPqrs: true,
    });
  });
});

describe('HU38: Reglas de dominio de conversación del Chatbot', () => {
  it('esVisibleChatbotParaUsuario permite acceso sin sesión y en sesión activa solo para rol cliente', () => {
    expect(esVisibleChatbotParaUsuario('sinSesion', undefined)).toBe(true);
    expect(esVisibleChatbotParaUsuario('cargando', null)).toBe(true);
    expect(esVisibleChatbotParaUsuario('conSesion', 'cliente')).toBe(true);
    expect(esVisibleChatbotParaUsuario('conSesion', 'conductor')).toBe(false);
    expect(esVisibleChatbotParaUsuario('conSesion', 'lavadero')).toBe(false);
    expect(esVisibleChatbotParaUsuario('conSesion', 'admin')).toBe(false);
  });

  it('puedeEnviarMensajeChatbot bloquea mensajes vacíos, mayores a 500 caracteres o mientras enviando es true', () => {
    expect(puedeEnviarMensajeChatbot('', false)).toBe(false);
    expect(puedeEnviarMensajeChatbot('   ', false)).toBe(false);
    expect(puedeEnviarMensajeChatbot('Hola', true)).toBe(false);
    expect(puedeEnviarMensajeChatbot('a'.repeat(MAX_LONGITUD_MENSAJE_CHATBOT + 1), false)).toBe(
      false,
    );
    expect(puedeEnviarMensajeChatbot('a'.repeat(MAX_LONGITUD_MENSAJE_CHATBOT), false)).toBe(true);
    expect(puedeEnviarMensajeChatbot('¿Cuánto cuesta el lavado?', false)).toBe(true);
  });

  it('interpretarBooleanoWebhook solo acepta true o "true" y evalúa "false" como false', () => {
    expect(interpretarBooleanoWebhook(true)).toBe(true);
    expect(interpretarBooleanoWebhook('true')).toBe(true);
    expect(interpretarBooleanoWebhook(' TRUE ')).toBe(true);
    expect(interpretarBooleanoWebhook(false)).toBe(false);
    expect(interpretarBooleanoWebhook('false')).toBe(false);
    expect(interpretarBooleanoWebhook('FALSE')).toBe(false);
    expect(interpretarBooleanoWebhook(1)).toBe(false);
    expect(interpretarBooleanoWebhook(null)).toBe(false);
    expect(interpretarBooleanoWebhook(undefined)).toBe(false);
  });

  it('limpiarFormatoRespuesta elimina **texto**, __texto__, `texto` y # al inicio de línea sin borrar caracteres legítimos (#1001, 2*3, tu_correo__ejemplo)', () => {
    const crudo =
      '# Guía rápida\n1. **Inicio de sesión:** Abre la app…\n2. __Contraseña:__ Escribe `MiClave123`\n- Tu número de radicado será #1001.\n- Total: 2*3 horas (tu_correo__ejemplo).';
    const limpio = limpiarFormatoRespuesta(crudo);

    expect(limpio).not.toContain('**');
    expect(limpio).not.toContain('`');
    expect(limpio).not.toMatch(/^\s*#/m);
    expect(limpio).toContain('#1001');
    expect(limpio).toContain('2*3');
    expect(limpio).toContain('tu_correo__ejemplo');
    expect(limpio).toBe(
      'Guía rápida\n1. Inicio de sesión: Abre la app…\n2. Contraseña: Escribe MiClave123\n- Tu número de radicado será #1001.\n- Total: 2*3 horas (tu_correo__ejemplo).',
    );
  });

  it('construirMensajeErrorChatbot incluye mostrarBotonPqrs: true para dar salida a PQRS cuando falla la conexión', () => {
    const msgRed = construirMensajeErrorChatbot(
      new Error('Network Error'),
      (p) => `${p}-1`,
    );
    expect(msgRed).toEqual({
      id: 'err-1',
      emisor: 'sistema',
      texto: MSG_ERROR_CONEXION_CHATBOT,
      mostrarBotonPqrs: true,
    });

    const msgConfig = construirMensajeErrorChatbot(
      new Error(MSG_CHATBOT_NO_CONFIGURADO),
      (p) => `${p}-2`,
    );
    expect(msgConfig).toEqual({
      id: 'err-2',
      emisor: 'sistema',
      texto: MSG_CHATBOT_NO_CONFIGURADO,
      mostrarBotonPqrs: true,
    });
  });

  it('construirSessionIdContextual aísla el session_id con UUID válido o :anon', () => {
    const uuidA = '550e8400-e29b-41d4-a716-446655440000';
    const uuidB = '660e8400-e29b-41d4-a716-446655440001';
    expect(construirSessionIdContextual('uuid-base', null)).toBe('uuid-base:anon');
    expect(construirSessionIdContextual('uuid-base', undefined)).toBe('uuid-base:anon');
    expect(construirSessionIdContextual('uuid-base', `  ${uuidA}  `)).toBe(`uuid-base:${uuidA}`);
    expect(construirSessionIdContextual('uuid-base', uuidB)).toBe(`uuid-base:${uuidB}`);
  });

  it('conserva el historial en memoria al navegar entre /login y /registro y lo aísla al cambiar de usuario', () => {
    limpiarHistorialChatbot();

    expect(obtenerHistorialChatbot(null)).toEqual([MENSAJE_BIENVENIDA]);

    const historialAnon = [
      MENSAJE_BIENVENIDA,
      { id: 'usr-1', emisor: 'usuario' as const, texto: '¿Cómo me registro?' },
    ];
    guardarHistorialChatbot(null, historialAnon);

    expect(obtenerHistorialChatbot(undefined)).toEqual(historialAnon);
    expect(obtenerHistorialChatbot('cliente-1')).toEqual([MENSAJE_BIENVENIDA]);

    limpiarHistorialChatbot(null);
    expect(obtenerHistorialChatbot(null)).toEqual([MENSAJE_BIENVENIDA]);
  });

  it('construirMensajesRespuestaChatbot y resolverAccionPqrsChatbot mantienen contrato esperado', () => {
    expect(
      construirMensajesRespuestaChatbot(
        { ok: true, respuesta: 'Hola', requiere_humano: false },
        (p) => `${p}-1`,
      ),
    ).toHaveLength(1);
    expect(resolverAccionPqrsChatbot('conSesion').rutaDestino).toBe('/pqrs/nueva');
  });
});

describe('HU38: Reglas de presentación y sistema de diseño (ChatbotWidget.tsx)', () => {
  const codigo = sinComentarios(leer('./ChatbotWidget.tsx'));

  it('usa la marca oficial LavaCarTi, delega acciones al dominio y limpia sesión al cerrar sesión en AuthContext y en el widget', () => {
    const authContext = sinComentarios(leer('../../auth/application/AuthContext.tsx'));
    expect(codigo).toContain('Asistente LavaCarTi');
    expect(codigo).not.toContain('FlashWash');
    expect(codigo).toContain('ejecutarEnvioMensajeChatbot(');
    expect(codigo).toContain('ejecutarAccionPqrsChatbot(');
    expect(codigo).toContain('limpiarHistorialChatbot()');
    expect(codigo).toContain('chatbotSessionStorage.limpiarSessionId()');
    expect(authContext).toContain('chatbotSessionStorage.limpiarSessionId()');
    expect(authContext).toContain('limpiarHistorialChatbot()');
  });

  it('no usa onSubmitEditing sobre el TextInput multilínea y acota el aviso de PQRS al mensaje pulsado', () => {
    expect(codigo).not.toContain('onSubmitEditing');
    expect(codigo).toContain('avisoPqrsSinSesion === item.id');
    expect(codigo).toMatch(/Perfil\s*(&gt;|>)\s*PQRS y Soporte/);
  });

  it('sin colores hexadecimales sueltos, sin fontFamily y sin fontSize escritos a mano', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).not.toMatch(/fontFamily/);
    expect(codigo).not.toMatch(/fontSize\s*:/);
  });

  it('cumple accesibilidad en todos los Pressable y usa tokens de @/core/ui/tema', () => {
    expect(codigo).toContain("from '@/core/ui/tema'");
    const ocurrenciasPressable = (codigo.match(/<Pressable\b/g) ?? []).length;
    const ocurrenciasRole = (codigo.match(/accessibilityRole="button"/g) ?? []).length;
    const ocurrenciasLabel = (codigo.match(/accessibilityLabel="/g) ?? []).length;
    expect(ocurrenciasPressable).toBe(4);
    expect(ocurrenciasRole).toBe(ocurrenciasPressable);
    expect(ocurrenciasLabel).toBe(ocurrenciasPressable);
  });
});
