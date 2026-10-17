import type { Response } from 'express';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { AbrirInspeccionUseCase } from '../application/abrir-inspeccion.use-case.js';
import type { CerrarInspeccionUseCase } from '../application/cerrar-inspeccion.use-case.js';
import type { ConfirmarTomaUseCase } from '../application/confirmar-toma.use-case.js';
import type { DescartarTomaUseCase } from '../application/descartar-toma.use-case.js';
import type { ObtenerInspeccionUseCase } from '../application/obtener-inspeccion.use-case.js';
import type { ObtenerUrlFotoUseCase } from '../application/obtener-url-foto.use-case.js';
import type { SubirTomaUseCase } from '../application/subir-toma.use-case.js';
import { InspeccionesController } from './inspecciones.controller.js';

// HU13 · T29. El controlador solo traduce: el actor sale del TOKEN (nunca del cuerpo), delega en los casos de uso y fija el código
// HTTP (201 toma nueva, 200 reintento). La lógica está en los casos de uso y se prueba allí.
const SERVICIO = '11111111-1111-4111-8111-111111111111';
const FOTO = '33333333-3333-4333-8333-333333333333';
const CLAVE = '44444444-4444-4444-8444-444444444444';
const conductor: AuthUser = { id: 'u-cond', email: 'c@x.test', role: 'conductor' };
const admin: AuthUser = { id: 'u-adm', email: 'a@x.test', role: 'admin' };
const sinRol: AuthUser = { id: 'u-0', email: 'z@x.test', role: null };

function crear() {
  const casos = {
    abrir: { execute: vi.fn(async () => ({ servicioId: SERVICIO, iniciada: true })) },
    obtener: { execute: vi.fn(async () => ({ servicioId: SERVICIO, iniciada: false })) },
    subir: { execute: vi.fn(async () => ({ foto: { id: FOTO, repetida: false }, nueva: true })) },
    confirmar: { execute: vi.fn(async () => ({ foto: { id: FOTO, estado: 'confirmada' } })) },
    descartar: { execute: vi.fn(async () => ({ foto: { id: FOTO, estado: 'descartada' } })) },
    cerrar: { execute: vi.fn(async () => ({ cerrada: true as const, repetida: false })) },
    url: { execute: vi.fn(async () => ({ url: 'https://x.test/u', expiraEnSegundos: 180 })) },
  };
  const controlador = new InspeccionesController(
    casos.abrir as unknown as AbrirInspeccionUseCase,
    casos.obtener as unknown as ObtenerInspeccionUseCase,
    casos.subir as unknown as SubirTomaUseCase,
    casos.confirmar as unknown as ConfirmarTomaUseCase,
    casos.descartar as unknown as DescartarTomaUseCase,
    casos.cerrar as unknown as CerrarInspeccionUseCase,
    casos.url as unknown as ObtenerUrlFotoUseCase,
  );
  let estado = 0;
  const res = { status: (n: number) => ((estado = n), res) } as unknown as Response;
  return { casos, controlador, res, estado: () => estado };
}
const archivo = (bytes = [1, 2, 3]) => ({ buffer: Buffer.from(bytes) }) as Express.Multer.File;

describe('InspeccionesController', () => {
  it('abrir: pasa el actor del token y devuelve la vista tal cual', async () => {
    const { controlador, casos } = crear();
    expect(await controlador.abrir(conductor, SERVICIO)).toEqual({ servicioId: SERVICIO, iniciada: true });
    expect(casos.abrir.execute).toHaveBeenCalledWith({ rol: 'conductor', userId: 'u-cond' }, SERVICIO);
  });

  it('obtener: lo pueden pedir el conductor y el administrador, con su propio rol', async () => {
    const { controlador, casos } = crear();
    await controlador.obtener(admin, SERVICIO);
    expect(casos.obtener.execute).toHaveBeenCalledWith({ rol: 'admin', userId: 'u-adm' }, SERVICIO);
  });

  it('una cuenta sin rol (role null) llega al caso de uso con rol vacío: nunca pasa por conductor ni admin', async () => {
    const { controlador, casos } = crear();
    await controlador.abrir(sinRol, SERVICIO);
    expect(casos.abrir.execute).toHaveBeenCalledWith({ rol: '', userId: 'u-0' }, SERVICIO);
  });

  describe('subir', () => {
    it('toma nueva → 201 y { foto }', async () => {
      const { controlador, casos, res, estado } = crear();
      const r = await controlador.subir(conductor, SERVICIO, archivo(), { angulo: 'frontal', claveToma: CLAVE }, res);
      expect(estado()).toBe(201);
      expect(r).toEqual({ foto: { id: FOTO, repetida: false } });
      expect(casos.subir.execute).toHaveBeenCalledWith({
        actor: { rol: 'conductor', userId: 'u-cond' },
        servicioId: SERVICIO,
        archivo: Buffer.from([1, 2, 3]),
        angulo: 'frontal',
        claveToma: CLAVE,
      });
    });

    it('reintento de una subida ya guardada → 200', async () => {
      const { controlador, casos, res, estado } = crear();
      casos.subir.execute.mockResolvedValueOnce({ foto: { id: FOTO, repetida: true }, nueva: false });
      await controlador.subir(conductor, SERVICIO, archivo(), { angulo: 'frontal', claveToma: CLAVE }, res);
      expect(estado()).toBe(200);
    });

    it('sin archivo o sin campos, el caso de uso recibe undefined / cadena vacía y decide el error', async () => {
      const { controlador, casos, res } = crear();
      await controlador.subir(conductor, SERVICIO, undefined, {}, res);
      expect(casos.subir.execute).toHaveBeenCalledWith(expect.objectContaining({ archivo: undefined, angulo: '', claveToma: '' }));
    });

    it('los datos del actor NO se toman del cuerpo aunque el cuerpo los traiga', async () => {
      const { controlador, casos, res } = crear();
      await controlador.subir(conductor, SERVICIO, archivo(), { angulo: 'frontal', claveToma: CLAVE, userId: 'otro', rol: 'admin' } as never, res);
      expect(casos.subir.execute).toHaveBeenCalledWith(expect.objectContaining({ actor: { rol: 'conductor', userId: 'u-cond' } }));
    });
  });

  it('confirmar: la aceptación solo vale si es exactamente true; sin cuerpo, false', async () => {
    const { controlador, casos } = crear();
    await controlador.confirmar(conductor, SERVICIO, FOTO, { aceptoAdvertencias: true });
    await controlador.confirmar(conductor, SERVICIO, FOTO, {});
    await controlador.confirmar(conductor, SERVICIO, FOTO, undefined as never);
    expect(casos.confirmar.execute.mock.calls.map((c) => (c as unknown[])[3])).toEqual([true, false, false]);
    expect(casos.confirmar.execute).toHaveBeenCalledWith({ rol: 'conductor', userId: 'u-cond' }, SERVICIO, FOTO, true);
  });

  it('descartar, cerrar y url delegan con el actor y los identificadores', async () => {
    const { controlador, casos } = crear();
    expect(await controlador.descartar(conductor, SERVICIO, FOTO)).toEqual({ foto: { id: FOTO, estado: 'descartada' } });
    expect(await controlador.cerrar(conductor, SERVICIO)).toEqual({ cerrada: true, repetida: false });
    expect(await controlador.url(admin, SERVICIO, FOTO)).toEqual({ url: 'https://x.test/u', expiraEnSegundos: 180 });
    expect(casos.descartar.execute).toHaveBeenCalledWith({ rol: 'conductor', userId: 'u-cond' }, SERVICIO, FOTO);
    expect(casos.cerrar.execute).toHaveBeenCalledWith({ rol: 'conductor', userId: 'u-cond' }, SERVICIO);
    expect(casos.url.execute).toHaveBeenCalledWith({ rol: 'admin', userId: 'u-adm' }, SERVICIO, FOTO);
  });

  it('un error del caso de uso sube tal cual (lo formatea el filtro)', async () => {
    const { controlador, casos } = crear();
    casos.cerrar.execute.mockRejectedValueOnce(new Error('boom'));
    await expect(controlador.cerrar(conductor, SERVICIO)).rejects.toThrow('boom');
  });
});
