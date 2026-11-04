import { describe, expect, it } from 'vitest';
import { AlmacenEnMemoria, LimitadorFijo, PerfilesEnMemoria, RepositorioEnMemoria, USUARIO_A, USUARIO_B } from '../testing/dobles.js';
import { BorrarFotoPerfil } from './borrar-foto-perfil.js';
import { CerrojoPorUsuario } from './cerrojo-por-usuario.js';
import { ObtenerMiFotoUseCase } from './obtener-mi-foto.use-case.js';
import { QuitarMiFotoUseCase } from './quitar-mi-foto.use-case.js';

const RUTA_A = `${USUARIO_A}/11111111-1111-4111-8111-111111111111.jpg`;
const RUTA_A2 = `${USUARIO_A}/22222222-2222-4222-8222-222222222222.jpg`;
const RUTA_B = `${USUARIO_B}/33333333-3333-4333-8333-333333333333.jpg`;
const actor = { userId: USUARIO_A, rol: 'cliente' };

function armar() {
  const almacen = new AlmacenEnMemoria();
  const repo = new RepositorioEnMemoria();
  const limitador = new LimitadorFijo();
  const perfiles = new PerfilesEnMemoria([[USUARIO_A, 'cliente'], [USUARIO_B, 'conductor']]);
  const borrar = new BorrarFotoPerfil(almacen, repo);
  const lecturas = new LimitadorFijo();
  return {
    almacen,
    repo,
    limitador,
    lecturas,
    borrar,
    obtener: new ObtenerMiFotoUseCase(perfiles, repo, almacen, lecturas),
    quitar: new QuitarMiFotoUseCase(perfiles, limitador, new CerrojoPorUsuario(), borrar),
  };
}
const codigoDe = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'sin error';
  } catch (e) {
    return (e as { getResponse?: () => { code?: string } }).getResponse?.().code ?? 'otro';
  }
};
async function conFoto(m: ReturnType<typeof armar>) {
  m.almacen.objetos.set(RUTA_A, Buffer.from('a'));
  m.almacen.objetos.set(RUTA_B, Buffer.from('b'));
  await m.repo.guardar(USUARIO_A, 'cliente', RUTA_A);
  await m.repo.guardar(USUARIO_B, 'conductor', RUTA_B);
}

describe('HU44 · ObtenerMiFotoUseCase', () => {
  it('sin foto: tieneFoto false, url null', async () => {
    const m = armar();
    expect(await m.obtener.execute(actor)).toEqual({ tieneFoto: false, url: null, expiraEnSegundos: 0 });
  });

  it('con foto: URL firmada de 300 s de SU ruta', async () => {
    const m = armar();
    await conFoto(m);
    const r = await m.obtener.execute(actor);
    expect(r.tieneFoto).toBe(true);
    expect(r.expiraEnSegundos).toBe(300);
    expect(r.url).toContain(RUTA_A);
    expect(r.url).not.toContain(RUTA_B);
  });

  it('administrador, sin perfil o rol que no coincide → 403', async () => {
    const m = armar();
    expect(await codigoDe(m.obtener.execute({ userId: USUARIO_A, rol: 'admin' }))).toBe('PROHIBIDO');
    expect(await codigoDe(m.obtener.execute({ userId: 'x', rol: 'cliente' }))).toBe('PROHIBIDO');
    expect(await codigoDe(m.obtener.execute({ userId: USUARIO_A, rol: 'conductor' }))).toBe('PROHIBIDO');
  });

  it('sin cupo de lecturas → 429 DEMASIADAS_CONSULTAS con Retry-After y sin consultar nada; cuenta contra el usuario del token', async () => {
    const m = armar();
    await conFoto(m);
    await m.obtener.execute(actor);
    expect(m.lecturas.consultas).toEqual([USUARIO_A]);
    m.lecturas.respuesta = { permitido: false, esperaSegundos: 20 };
    try {
      await m.obtener.execute(actor);
      expect.unreachable();
    } catch (e) {
      expect((e as { getStatus: () => number }).getStatus()).toBe(429);
      expect((e as { getResponse: () => unknown }).getResponse()).toMatchObject({ code: 'DEMASIADAS_CONSULTAS', esperaSegundos: 20 });
    }
  });

  it('un actor no permitido recibe 403 sin gastar cupo de lecturas', async () => {
    const m = armar();
    expect(await codigoDe(m.obtener.execute({ userId: USUARIO_A, rol: 'admin' }))).toBe('PROHIBIDO');
    expect(m.lecturas.consultas).toEqual([]);
  });

  it('falla de Storage al firmar → 503', async () => {
    const m = armar();
    await conFoto(m);
    m.almacen.fallos.firmar = true;
    expect(await codigoDe(m.obtener.execute(actor))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
  });
});

describe('HU44 · BorrarFotoPerfil', () => {
  it('borra todos los archivos del usuario y su fila, sin tocar a otros', async () => {
    const m = armar();
    await conFoto(m);
    m.almacen.objetos.set(RUTA_A2, Buffer.from('huérfano'));
    await m.borrar.ejecutar(USUARIO_A);
    expect(m.almacen.rutasDe(USUARIO_A)).toEqual([]);
    expect(m.repo.filas.has(USUARIO_A)).toBe(false);
    expect(m.almacen.rutasDe(USUARIO_B)).toEqual([RUTA_B]);
    expect(m.repo.filas.has(USUARIO_B)).toBe(true);
  });

  it('es idempotente: sin foto no falla y repetirlo tampoco', async () => {
    const m = armar();
    await m.borrar.ejecutar(USUARIO_A);
    await m.borrar.ejecutar(USUARIO_A);
    await conFoto(m);
    await m.borrar.ejecutar(USUARIO_A);
    await m.borrar.ejecutar(USUARIO_A);
    expect(m.repo.filas.has(USUARIO_A)).toBe(false);
  });

  it('falla Storage: la fila se conserva y el reintento termina el trabajo', async () => {
    const m = armar();
    await conFoto(m);
    m.almacen.fallos.borrarTodasMenos = true;
    expect(await codigoDe(m.borrar.ejecutar(USUARIO_A))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    expect(m.repo.filas.has(USUARIO_A)).toBe(true);
    expect(m.almacen.rutasDe(USUARIO_A)).toEqual([RUTA_A]);
    m.almacen.fallos.borrarTodasMenos = false;
    await m.borrar.ejecutar(USUARIO_A);
    expect(m.repo.filas.has(USUARIO_A)).toBe(false);
    expect(m.almacen.rutasDe(USUARIO_A)).toEqual([]);
  });

  it('falla la base tras borrar el archivo: el reintento borra la fila', async () => {
    const m = armar();
    await conFoto(m);
    m.repo.fallos.quitar = true;
    expect(await codigoDe(m.borrar.ejecutar(USUARIO_A))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    expect(m.almacen.rutasDe(USUARIO_A)).toEqual([]);
    m.repo.fallos.quitar = false;
    await m.borrar.ejecutar(USUARIO_A);
    expect(m.repo.filas.has(USUARIO_A)).toBe(false);
  });

  it('borra el prefijo del usuario aunque ya no exista la fila (no depende de ella)', async () => {
    const m = armar();
    m.almacen.objetos.set(RUTA_A, Buffer.from('a'));
    await m.borrar.ejecutar(USUARIO_A);
    expect(m.almacen.rutasDe(USUARIO_A)).toEqual([]);
  });
});

describe('HU44 · QuitarMiFotoUseCase', () => {
  it('quita la foto y responde «sin foto»', async () => {
    const m = armar();
    await conFoto(m);
    expect(await m.quitar.execute(actor)).toEqual({ tieneFoto: false, url: null, expiraEnSegundos: 0 });
    expect(m.repo.filas.has(USUARIO_A)).toBe(false);
    expect(m.almacen.rutasDe(USUARIO_A)).toEqual([]);
  });

  it('sin foto: 200 «sin foto», sin error (B19)', async () => {
    const m = armar();
    expect(await m.quitar.execute(actor)).toEqual({ tieneFoto: false, url: null, expiraEnSegundos: 0 });
  });

  it('dos veces seguidas no falla', async () => {
    const m = armar();
    await conFoto(m);
    await m.quitar.execute(actor);
    await expect(m.quitar.execute(actor)).resolves.toMatchObject({ tieneFoto: false });
  });

  it('comparte el contador de ritmo con «cambiar» y cuenta contra el usuario del token', async () => {
    const m = armar();
    await m.quitar.execute(actor);
    expect(m.limitador.consultas).toEqual([USUARIO_A]);
  });

  it('sin cupo → 429 con la espera, sin tocar el almacén', async () => {
    const m = armar();
    await conFoto(m);
    m.limitador.respuesta = { permitido: false, esperaSegundos: 90 };
    try {
      await m.quitar.execute(actor);
      expect.unreachable();
    } catch (e) {
      expect((e as { getStatus: () => number }).getStatus()).toBe(429);
      expect((e as { getResponse: () => unknown }).getResponse()).toMatchObject({ esperaSegundos: 90 });
    }
    expect(m.repo.filas.has(USUARIO_A)).toBe(true);
    expect(m.almacen.llamadas).toEqual([]);
  });

  it('falla de Storage → 503 y la foto se conserva (B20); el reintento la quita', async () => {
    const m = armar();
    await conFoto(m);
    m.almacen.fallos.borrarTodasMenos = true;
    expect(await codigoDe(m.quitar.execute(actor))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    expect(m.repo.filas.has(USUARIO_A)).toBe(true);
    m.almacen.fallos.borrarTodasMenos = false;
    await m.quitar.execute(actor);
    expect(m.repo.filas.has(USUARIO_A)).toBe(false);
  });

  it.each([
    ['administrador', { userId: USUARIO_A, rol: 'admin' }],
    ['lavadero', { userId: USUARIO_A, rol: 'lavadero' }],
    ['sin rol', { userId: USUARIO_A, rol: '' }],
    ['sin perfil', { userId: 'otro', rol: 'cliente' }],
  ])('%s → 403 y no borra nada', async (_n, quien) => {
    const m = armar();
    await conFoto(m);
    expect(await codigoDe(m.quitar.execute(quien))).toBe('PROHIBIDO');
    expect(m.repo.filas.size).toBe(2);
    expect(m.almacen.objetos.size).toBe(2);
  });

  it('solo borra la foto de quien lo pide, nunca la de otro usuario', async () => {
    const m = armar();
    await conFoto(m);
    await m.quitar.execute(actor);
    expect(m.repo.filas.has(USUARIO_B)).toBe(true);
    expect(m.almacen.rutasDe(USUARIO_B)).toEqual([RUTA_B]);
  });
});

// HU44 · RF-15 — Un conductor puede CAMBIAR su foto pero no quitarla; el servidor lo decide por el rol del token.
describe('HU44 · QuitarMiFotoUseCase · el conductor no puede quitar su foto', () => {
  const conductor = { userId: USUARIO_B, rol: 'conductor' };

  it('conductor → 403 CONDUCTOR_NO_PUEDE_QUITAR; no consume cupo y su foto queda intacta', async () => {
    const m = armar();
    await conFoto(m);
    expect(await codigoDe(m.quitar.execute(conductor))).toBe('CONDUCTOR_NO_PUEDE_QUITAR');
    expect(m.limitador.consultas).toEqual([]);
    expect(m.repo.filas.get(USUARIO_B)?.ruta).toBe(RUTA_B);
    expect(m.almacen.objetos.has(RUTA_B)).toBe(true);
  });

  it('también sin foto: la operación no le corresponde al conductor', async () => {
    const m = armar();
    expect(await codigoDe(m.quitar.execute(conductor))).toBe('CONDUCTOR_NO_PUEDE_QUITAR');
  });

  it('el cliente sí puede quitar la suya', async () => {
    const m = armar();
    await conFoto(m);
    await expect(m.quitar.execute(actor)).resolves.toMatchObject({ tieneFoto: false });
  });

  it('quien se hace pasar por conductor sin tener perfil de conductor recibe el 403 genérico', async () => {
    const m = armar();
    expect(await codigoDe(m.quitar.execute({ userId: 'sin-perfil', rol: 'conductor' }))).toBe('PROHIBIDO');
  });

  it('la eliminación de cuenta (BorrarFotoPerfil) sí borra la foto de un conductor', async () => {
    const m = armar();
    await conFoto(m);
    await m.borrar.ejecutar(USUARIO_B);
    expect(m.repo.filas.has(USUARIO_B)).toBe(false);
    expect(m.almacen.rutasDe(USUARIO_B)).toEqual([]);
  });
});
