import { describe, expect, it } from 'vitest';
import { avisoChatPendiente } from '../src/chat/application/aviso-chat.js';
import { DOCUMENTOS_REGISTRO } from '../src/legal/domain/documento.js';
import {
  cuerpoAvisoPendiente,
  DOCUMENTOS_DE_REGISTRO,
  ErrorSeguridad,
  correoDe,
  esRestoPropio,
  evaluarCuentaDePrueba,
  mismoCuerpo,
  prefijoCorreo,
} from './hu45-pruebas.mjs';

// HU45 · T-25 y T-26. Las ayudas de test:hu45 / test:rls:hu45 se prueban SIN RED: la guardia de cuentas de prueba debe
// negarse a tocar cualquier cuenta ajena y el cuerpo del 403 que los scripts esperan debe ser el que el backend arma.
const CORRIDA = 'abc12345';
const usuario = (extra = {}) => ({ id: 'u1', email: correoDe(CORRIDA, 1), app_metadata: { hu45_prueba: CORRIDA }, ...extra });

describe('guardia de cuentas de prueba (ningún camino borra una cuenta real)', () => {
  const creadas = new Set(['u1']);

  it('acepta una cuenta creada en esta corrida, con prefijo y marca', () => {
    expect(evaluarCuentaDePrueba({ id: 'u1', usuario: usuario(), creadas, corrida: CORRIDA })).toBe(true);
  });

  it.each([
    ['id vacío', { id: '', usuario: usuario(), creadas, corrida: CORRIDA }],
    ['corrida vacía', { id: 'u1', usuario: usuario(), creadas, corrida: '' }],
    ['id que no creó esta corrida', { id: 'u9', usuario: usuario({ id: 'u9' }), creadas, corrida: CORRIDA }],
    ['usuario que no corresponde al id', { id: 'u1', usuario: usuario({ id: 'otro' }), creadas, corrida: CORRIDA }],
    ['sin usuario', { id: 'u1', usuario: null, creadas, corrida: CORRIDA }],
    ['correo real', { id: 'u1', usuario: usuario({ email: 'persona@gmail.com' }), creadas, corrida: CORRIDA }],
    ['correo de otra corrida', { id: 'u1', usuario: usuario({ email: correoDe('zzzzzzzz', 1) }), creadas, corrida: CORRIDA }],
    ['correo con otro dominio', { id: 'u1', usuario: usuario({ email: `${prefijoCorreo(CORRIDA)}1@gmail.com` }), creadas, corrida: CORRIDA }],
    ['sin la marca', { id: 'u1', usuario: usuario({ app_metadata: {} }), creadas, corrida: CORRIDA }],
    ['marca de otra corrida', { id: 'u1', usuario: usuario({ app_metadata: { hu45_prueba: 'otra' } }), creadas, corrida: CORRIDA }],
    ['marca de otra HU (hu44)', { id: 'u1', usuario: usuario({ app_metadata: { hu44_prueba: CORRIDA } }), creadas, corrida: CORRIDA }],
    ['correo de HU44', { id: 'u1', usuario: usuario({ email: `hu44-${CORRIDA}-1@example.com` }), creadas, corrida: CORRIDA }],
  ])('se niega: %s', (_nombre, entrada) => {
    expect(() => evaluarCuentaDePrueba(entrada as Parameters<typeof evaluarCuentaDePrueba>[0])).toThrow(ErrorSeguridad);
  });
});

describe('barrido de restos de una corrida caída', () => {
  it('reconoce solo prefijo hu45- + dominio de prueba + marca', () => {
    expect(esRestoPropio({ email: 'hu45-zzzzzzzz-3@example.com', app_metadata: { hu45_prueba: 'zzzzzzzz' } })).toBe(true);
  });

  it.each([
    ['correo real', { email: 'persona@gmail.com', app_metadata: { hu45_prueba: 'x' } }],
    ['sin marca', { email: 'hu45-zzzzzzzz-3@example.com', app_metadata: {} }],
    ['otro prefijo', { email: 'hu44-zzzzzzzz-3@example.com', app_metadata: { hu45_prueba: 'x' } }],
    ['otro dominio', { email: 'hu45-zzzzzzzz-3@gmail.com', app_metadata: { hu45_prueba: 'x' } }],
    ['sin correo', { app_metadata: { hu45_prueba: 'x' } }],
  ])('NO toca: %s', (_nombre, u) => {
    expect(esRestoPropio(u)).toBe(false);
  });

  it('el prefijo y el correo tienen la forma documentada', () => {
    expect(prefijoCorreo('abc')).toBe('hu45-abc-');
    expect(correoDe('abc', 7)).toBe('hu45-abc-7@example.com');
  });
});

describe('lo que los scripts esperan del backend', () => {
  it.each(['enviar mensajes', 'ver el chat'] as const)('el cuerpo del 403 para «%s» es el que arma el caso de uso', (accion) => {
    const real = avisoChatPendiente(accion).getResponse();
    expect(mismoCuerpo({ statusCode: 403, ...(real as object) }, cuerpoAvisoPendiente(accion))).toBe(true);
  });

  it('los documentos que las cuentas de prueba aceptan al registrarse son los del backend (DOCUMENTOS_REGISTRO)', () => {
    expect(DOCUMENTOS_DE_REGISTRO.cliente).toEqual([...DOCUMENTOS_REGISTRO.cliente]);
    expect(DOCUMENTOS_DE_REGISTRO.conductor).toEqual([...DOCUMENTOS_REGISTRO.conductor]);
    expect(DOCUMENTOS_DE_REGISTRO.lavadero).toEqual([...DOCUMENTOS_REGISTRO.lavadero]);
    for (const documentos of Object.values(DOCUMENTOS_DE_REGISTRO)) expect(documentos).not.toContain('chat');
  });

  it('mismoCuerpo ignora el orden de las llaves pero no las llaves de más', () => {
    expect(mismoCuerpo({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(mismoCuerpo({ a: 1, b: 2 }, { a: 1 })).toBe(false);
    expect(mismoCuerpo({ a: 1 }, { a: 1, extra: true })).toBe(false);
  });
});
