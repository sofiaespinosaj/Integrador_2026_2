import { describe, expect, it } from 'vitest';
import {
  BOTON_ACEPTAR,
  BOTON_GUARDANDO,
  BOTON_SALIR,
  CODIGO_AVISO_CHAT_PENDIENTE,
  esAvisoChatPendiente,
  esVersionNoVigenteChat,
  puedeAceptarAviso,
  SLUG_AVISO_CHAT,
  TIPO_AVISO_CHAT,
  TITULO_AVISO_CHAT,
} from './aviso-chat';

const errorHttp = (status: number, data: unknown) => ({ response: { status, data } });

describe('esAvisoChatPendiente (HU45)', () => {
  it('403 con el código AVISO_CHAT_PENDIENTE → verdadero', () => {
    expect(esAvisoChatPendiente(errorHttp(403, { statusCode: 403, message: 'x', code: CODIGO_AVISO_CHAT_PENDIENTE }))).toBe(true);
    expect(CODIGO_AVISO_CHAT_PENDIENTE).toBe('AVISO_CHAT_PENDIENTE');
  });

  it('403 sin código u otro código → falso (siguen siendo errores normales)', () => {
    expect(esAvisoChatPendiente(errorHttp(403, { statusCode: 403, message: 'No tienes acceso a este chat' }))).toBe(false);
    expect(esAvisoChatPendiente(errorHttp(403, { code: 'POLITICA_SERVICIO_PENDIENTE' }))).toBe(false);
  });

  it('el código con otro estado HTTP → falso', () => {
    expect(esAvisoChatPendiente(errorHttp(409, { code: CODIGO_AVISO_CHAT_PENDIENTE }))).toBe(false);
    expect(esAvisoChatPendiente(errorHttp(500, { code: CODIGO_AVISO_CHAT_PENDIENTE }))).toBe(false);
  });

  it('errores sin respuesta (red) o que no son de la API → falso', () => {
    expect(esAvisoChatPendiente(new Error('Network Error'))).toBe(false);
    expect(esAvisoChatPendiente({ response: undefined })).toBe(false);
    expect(esAvisoChatPendiente(null)).toBe(false);
    expect(esAvisoChatPendiente(undefined)).toBe(false);
    expect(esAvisoChatPendiente('403')).toBe(false);
  });
});

describe('esVersionNoVigenteChat (409 de POST /aceptaciones)', () => {
  it('409 con VERSION_NO_VIGENTE → verdadero; cualquier otro caso → falso', () => {
    expect(esVersionNoVigenteChat(errorHttp(409, { code: 'VERSION_NO_VIGENTE' }))).toBe(true);
    expect(esVersionNoVigenteChat(errorHttp(409, { code: 'OTRO' }))).toBe(false);
    expect(esVersionNoVigenteChat(errorHttp(403, { code: 'VERSION_NO_VIGENTE' }))).toBe(false);
    expect(esVersionNoVigenteChat(new Error('x'))).toBe(false);
  });
});

describe('puedeAceptarAviso: el botón solo se activa con el texto cargado', () => {
  it.each([
    ['cargando', false],
    ['error', false],
    ['aceptando', false],
    ['listo', true],
  ] as const)('fase %s → %s', (fase, esperado) => {
    expect(puedeAceptarAviso(fase)).toBe(esperado);
  });
});

describe('textos y nombres fijos', () => {
  it('el título y los botones son los pedidos', () => {
    expect(TITULO_AVISO_CHAT).toBe('Aviso de Privacidad y Términos de Uso del Chat');
    expect(BOTON_ACEPTAR).toBe('Aceptar y continuar');
    expect(BOTON_GUARDANDO).toBe('Guardando…');
    expect(BOTON_SALIR).toBe('Ahora no');
  });

  it('el documento se pide al servidor con el slug de legal/aviso-chat.md y se acepta el tipo chat', () => {
    expect(SLUG_AVISO_CHAT).toBe('aviso-chat');
    expect(TIPO_AVISO_CHAT).toBe('chat');
  });
});
