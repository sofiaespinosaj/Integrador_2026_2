import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analizarJpeg } from '../src/inspecciones/infrastructure/analizador-jpeg.js';
import { CambiarMiFotoUseCase } from '../src/perfil-foto/application/cambiar-mi-foto.use-case.js';
import { CerrojoPorUsuario } from '../src/perfil-foto/application/cerrojo-por-usuario.js';
import { AlmacenEnMemoria, LimitadorFijo, PerfilesEnMemoria, RepositorioEnMemoria, USUARIO_A } from '../src/perfil-foto/testing/dobles.js';
import {
  DOS_MB,
  analizarArgumentosRetiro,
  ErrorSeguridad,
  correoDe,
  esRestoPropio,
  evaluarCuentaDePrueba,
  jpegDePrueba,
  pngFalso,
  prefijoCorreo,
} from './hu44-pruebas.mjs';

// HU44 · T-12. Las ayudas de test:hu44 / test:rls:hu44 se prueban SIN RED: los JPEG que arman deben ser aceptados o rechazados por el
// servidor exactamente como el script espera, y la guardia de cuentas de prueba debe negarse a tocar cualquier cuenta ajena.
const CORRIDA = 'abc12345';
const usuario = (extra = {}) => ({ id: 'u1', email: correoDe(CORRIDA, 1), app_metadata: { hu44_prueba: CORRIDA }, ...extra });

describe('guardia de cuentas de prueba (RNF de seguridad: ningún camino borra una cuenta real)', () => {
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
    ['marca de otra corrida', { id: 'u1', usuario: usuario({ app_metadata: { hu44_prueba: 'otra' } }), creadas, corrida: CORRIDA }],
  ])('se niega: %s', (_n, entrada) => {
    expect(() => evaluarCuentaDePrueba(entrada as never)).toThrow(ErrorSeguridad);
  });
  it('el barrido de restos exige prefijo hu44-, dominio de prueba Y marca', () => {
    expect(esRestoPropio(usuario())).toBe(true);
    expect(esRestoPropio(usuario({ app_metadata: {} }))).toBe(false);
    expect(esRestoPropio(usuario({ email: 'hu33-x-1@example.com' }))).toBe(false);
    expect(esRestoPropio(usuario({ email: 'hu44-x-1@gmail.com' }))).toBe(false);
    expect(esRestoPropio(null)).toBe(false);
  });
});

describe('JPEG de prueba frente al servidor real (analizarJpeg + el caso de uso)', () => {
  it('el JPEG válido, con EXIF y GPS, pasa y sale SIN EXIF ni cola', () => {
    const r = analizarJpeg(jpegDePrueba({ gps: true, orientacion: 1, cola: 'ubicación 4.6,-74.0 placa ABC123' }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.limpio.includes(Buffer.from('Exif'))).toBe(false);
      expect(r.limpio.includes(Buffer.from('ABC123'))).toBe(false);
      expect([r.ancho, r.alto]).toEqual([400, 400]);
    }
  });
  it('el JPEG girado, el PNG y el pequeño se rechazan con el código que el script espera', () => {
    expect(analizarJpeg(jpegDePrueba({ orientacion: 6 }))).toEqual({ ok: false, codigo: 'FOTO_GIRADA' });
    expect(analizarJpeg(pngFalso())).toEqual({ ok: false, codigo: 'FOTO_NO_ES_JPEG' });
    const peque = analizarJpeg(jpegDePrueba({ ancho: 100, alto: 100 }));
    expect(peque.ok).toBe(true); // el analizador lo acepta; es el caso de uso quien exige 200–4096
  });

  async function intentar(archivo: Buffer) {
    const caso = new CambiarMiFotoUseCase(new PerfilesEnMemoria([[USUARIO_A, 'cliente']]), new RepositorioEnMemoria(), new AlmacenEnMemoria(), new LimitadorFijo(), new CerrojoPorUsuario());
    try {
      await caso.execute({ userId: USUARIO_A, rol: 'cliente' }, archivo);
      return 'aceptada';
    } catch (e) {
      return (e as { getResponse: () => { code: string } }).getResponse().code;
    }
  }
  it.each([
    ['válida', jpegDePrueba(), 'aceptada'],
    ['válida con EXIF y GPS', jpegDePrueba({ gps: true, orientacion: 1, cola: 'x' }), 'aceptada'],
    ['de 200 px (límite inferior)', jpegDePrueba({ ancho: 200, alto: 200 }), 'aceptada'],
    ['de 199 px', jpegDePrueba({ ancho: 199, alto: 400 }), 'FOTO_FUERA_DE_LIMITES'],
    ['de 4097 px', jpegDePrueba({ ancho: 4097, alto: 400 }), 'FOTO_FUERA_DE_LIMITES'],
    ['girada', jpegDePrueba({ orientacion: 6 }), 'FOTO_GIRADA'],
    ['PNG', pngFalso(), 'FOTO_NO_ES_JPEG'],
    ['de más de 2 MB', jpegDePrueba({ pesoMinimo: DOS_MB + 1 }), 'FOTO_MUY_GRANDE'],
  ])('%s → %s', async (_n, archivo, esperado) => {
    expect(await intentar(archivo)).toBe(esperado);
  });
  it('un JPEG de exactamente 2 MB todavía se acepta (el límite es «más de»)', async () => {
    expect(jpegDePrueba({ pesoMinimo: DOS_MB }).length).toBe(DOS_MB);
    expect(await intentar(jpegDePrueba({ pesoMinimo: DOS_MB }))).toBe('aceptada');
  });
});

describe('contrato de los scripts de integración (leen su propio código)', () => {
  const flujo = readFileSync(`${__dirname}/probar-flujo-hu44.mjs`, 'utf8');
  const rls = readFileSync(`${__dirname}/probar-rls-hu44.mjs`, 'utf8');

  it('solo aceptan --confirmo y no reciben correos, ids ni tokens de fuera', () => {
    for (const s of [flujo, rls]) {
      expect(s).toContain("'--confirmo'");
      expect(s).toMatch(/Argumento no permitido/);
      expect(s).not.toMatch(/process\.env\.(HU44_)?(CORREO|EMAIL|TOKEN|USER_ID)/);
    }
  });
  it('todo borrado pasa por la guardia de cuentas de prueba', () => {
    for (const s of [flujo, rls]) {
      expect(s).toContain('evaluarCuentaDePrueba');
      expect(s).toContain('deleteUser');
      expect(s).toContain('esRestoPropio');
    }
  });
  it('no llaman a ningún servicio externo (solo el backend local y Supabase)', () => {
    for (const s of [flujo, rls]) expect(s).not.toMatch(/didit|twilio|megapagos|runt|simit/i);
  });
  it('no imprimen claves ni tokens', () => {
    for (const s of [flujo, rls]) expect(s).not.toMatch(/console\.\w+\([^)]*(SERVICE_ROLE|PUBLISHABLE|access_token|accessToken|password)/i);
  });
  it('verifican «limpieza en 0» al terminar', () => {
    expect(flujo).toMatch(/limpieza en 0/i);
    expect(rls).toMatch(/limpieza en 0/i);
  });
});

describe('soporte: argumentos del retiro de una foto indebida', () => {
  const ID = '3f2a9c1e-5b7d-4e8a-9c0f-1a2b3c4d5e6f';
  it('acepta usuario y motivo; sin --confirmo solo es una simulación', () => {
    expect(analizarArgumentosRetiro(['--usuario', ID, '--motivo', 'Foto con contenido ofensivo'])).toEqual({
      ok: true,
      usuario: ID,
      motivo: 'Foto con contenido ofensivo',
      confirmo: false,
    });
    expect(analizarArgumentosRetiro(['--usuario', ID.toUpperCase(), '--motivo', 'Foto con contenido ofensivo', '--confirmo'])).toMatchObject({ ok: true, usuario: ID, confirmo: true });
  });
  it('rechaza id inválido, motivo corto o ausente, valores faltantes y argumentos desconocidos', () => {
    expect(analizarArgumentosRetiro(['--usuario', 'no-es-uuid', '--motivo', 'Foto con contenido ofensivo']).ok).toBe(false);
    expect(analizarArgumentosRetiro(['--usuario', ID]).ok).toBe(false);
    expect(analizarArgumentosRetiro(['--usuario', ID, '--motivo', 'corto']).ok).toBe(false);
    expect(analizarArgumentosRetiro(['--usuario', ID, '--motivo']).ok).toBe(false);
    expect(analizarArgumentosRetiro(['--usuario', ID, '--motivo', 'Foto con contenido ofensivo', '--todos']).ok).toBe(false);
  });
});
