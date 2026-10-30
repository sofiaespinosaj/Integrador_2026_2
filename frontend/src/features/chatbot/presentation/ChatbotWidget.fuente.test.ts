import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  construirMensajeErrorChatbot,
  construirMensajesRespuestaChatbot,
  construirSessionIdContextual,
  esVisibleChatbotParaUsuario,
  guardarHistorialChatbot,
  limpiarHistorialChatbot,
  MAX_LONGITUD_MENSAJE_CHATBOT,
  MENSAJE_BIENVENIDA,
  MSG_CHATBOT_NO_CONFIGURADO,
  MSG_ERROR_CONEXION_CHATBOT,
  obtenerHistorialChatbot,
  puedeEnviarMensajeChatbot,
  resolverAccionPqrsChatbot,
  TEXTO_ESCALAMIENTO_PQRS,
} from '../domain/conversacionChatbot';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

const sinComentarios = (codigo: string) =>
  codigo
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/.*$/gm, '');

describe('HU38: Comportamiento de conversación y escalamiento del Chatbot', () => {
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

  it('construirMensajesRespuestaChatbot retorna solo la burbuja del asistente cuando requiere_humano es false', () => {
    let seq = 0;
    const generarId = (p: string) => `${p}-${++seq}`;

    const mensajes = construirMensajesRespuestaChatbot(
      {
        ok: true,
        respuesta: 'Operamos en Manizales y Villamaría.',
        requiere_humano: false,
      },
      generarId,
    );

    expect(mensajes).toEqual([
      {
        id: 'bot-1',
        emisor: 'asistente',
        texto: 'Operamos en Manizales y Villamaría.',
      },
    ]);
  });

  it('construirMensajesRespuestaChatbot agrega mensaje de sistema con botón a PQRS cuando requiere_humano es true', () => {
    let seq = 0;
    const generarId = (p: string) => `${p}-${++seq}`;

    const mensajes = construirMensajesRespuestaChatbot(
      {
        ok: true,
        respuesta: 'Lamento tu inconformidad con el servicio.',
        requiere_humano: true,
      },
      generarId,
    );

    expect(mensajes).toEqual([
      {
        id: 'bot-1',
        emisor: 'asistente',
        texto: 'Lamento tu inconformidad con el servicio.',
      },
      {
        id: 'sys-2',
        emisor: 'sistema',
        texto: TEXTO_ESCALAMIENTO_PQRS,
        mostrarBotonPqrs: true,
      },
    ]);
  });

  it('construirMensajeErrorChatbot transforma errores crudos de red y preserva errores controlados', () => {
    const msgRed = construirMensajeErrorChatbot(
      new Error('Network Error'),
      (p) => `${p}-1`,
    );
    expect(msgRed).toEqual({
      id: 'err-1',
      emisor: 'sistema',
      texto: MSG_ERROR_CONEXION_CHATBOT,
    });

    const msgConfig = construirMensajeErrorChatbot(
      new Error(MSG_CHATBOT_NO_CONFIGURADO),
      (p) => `${p}-2`,
    );
    expect(msgConfig).toEqual({
      id: 'err-2',
      emisor: 'sistema',
      texto: MSG_CHATBOT_NO_CONFIGURADO,
    });
  });

  it('resolverAccionPqrsChatbot redirige a /pqrs/nueva con sesión activa y muestra aviso en login/registro', () => {
    expect(resolverAccionPqrsChatbot('conSesion')).toEqual({
      rutaDestino: '/pqrs/nueva',
      mostrarAvisoSinSesion: false,
    });
    expect(resolverAccionPqrsChatbot('sinSesion')).toEqual({
      rutaDestino: null,
      mostrarAvisoSinSesion: true,
    });
  });

  it('construirSessionIdContextual aísla el session_id entre usuarios distintos y el estado anónimo', () => {
    expect(construirSessionIdContextual('uuid-base', null)).toBe('uuid-base:anon');
    expect(construirSessionIdContextual('uuid-base', undefined)).toBe('uuid-base:anon');
    expect(construirSessionIdContextual('uuid-base', '  usr-a  ')).toBe('uuid-base:usr-a');
    expect(construirSessionIdContextual('uuid-base', 'usr-b')).toBe('uuid-base:usr-b');
  });

  it('conserva el historial en memoria al navegar entre /login y /registro y lo aísla al cambiar de usuario', () => {
    limpiarHistorialChatbot();

    expect(obtenerHistorialChatbot(null)).toEqual([MENSAJE_BIENVENIDA]);

    const historialAnon = [
      MENSAJE_BIENVENIDA,
      { id: 'usr-1', emisor: 'usuario' as const, texto: '¿Cómo me registro?' },
    ];
    guardarHistorialChatbot(null, historialAnon);

    // Al pasar de /login (null) a /registro (undefined), conserva la conversación anónima
    expect(obtenerHistorialChatbot(undefined)).toEqual(historialAnon);

    // Un cliente autenticado inicia con su propio historial limpio sin ver la charla de otro contexto
    expect(obtenerHistorialChatbot('cliente-1')).toEqual([MENSAJE_BIENVENIDA]);

    limpiarHistorialChatbot(null);
    expect(obtenerHistorialChatbot(null)).toEqual([MENSAJE_BIENVENIDA]);
  });
});

describe('HU38: Reglas de presentación y sistema de diseño (ChatbotWidget.tsx)', () => {
  const codigo = sinComentarios(leer('./ChatbotWidget.tsx'));

  it('delega visibilidad, envío, construcción de mensajes y navegación PQRS a conversacionChatbot y chatbotApi', () => {
    expect(codigo).toContain('esVisibleChatbotParaUsuario(estado, user?.role)');
    expect(codigo).toContain('puedeEnviarMensajeChatbot(texto, enviando)');
    expect(codigo).toMatch(/chatbotApi\s*\.enviarMensaje\(/);
    expect(codigo).toContain('construirMensajesRespuestaChatbot(res, siguienteId)');
    expect(codigo).toContain('construirMensajeErrorChatbot(error, siguienteId)');
    expect(codigo).toContain('resolverAccionPqrsChatbot(estado)');
    expect(codigo).toContain('obtenerHistorialChatbot(usuarioIdActual)');
    expect(codigo).toContain('guardarHistorialChatbot(usuarioIdActual, siguiente)');
  });

  it('muestra orientación hacia Perfil > PQRS y Soporte asociada al mensaje específico cuando ocurre sin sesión', () => {
    expect(codigo).toContain('avisoPqrsSinSesion === item.id');
    expect(codigo).toMatch(/Perfil\s*(&gt;|>)\s*PQRS y Soporte/);
  });

  it('limpia el temporizador de scroll al desmontar el componente para evitar fugas de memoria', () => {
    expect(codigo).toContain('scrollTimeoutRef');
    expect(codigo).toContain('clearTimeout(scrollTimeoutRef.current)');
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
