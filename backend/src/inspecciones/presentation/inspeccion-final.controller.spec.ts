import type { Response } from 'express';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { AbrirInspeccionFinalUseCase } from '../application/abrir-inspeccion-final.use-case.js';
import type { CerrarInspeccionFinalUseCase } from '../application/cerrar-inspeccion-final.use-case.js';
import type { ConfirmarTomaUseCase } from '../application/confirmar-toma.use-case.js';
import type { DescartarTomaUseCase } from '../application/descartar-toma.use-case.js';
import type { ObtenerFotoInicialGuiaUseCase } from '../application/obtener-foto-inicial-guia.use-case.js';
import type { ObtenerInspeccionFinalUseCase } from '../application/obtener-inspeccion-final.use-case.js';
import type { ObtenerUrlFotoUseCase } from '../application/obtener-url-foto.use-case.js';
import type { RegistrarExcepcionUseCase } from '../application/registrar-excepcion.use-case.js';
import type { RetirarExcepcionUseCase } from '../application/retirar-excepcion.use-case.js';
import type { SubirTomaUseCase } from '../application/subir-toma.use-case.js';
import { InspeccionFinalController } from './inspeccion-final.controller.js';

// HU18 · T23 · RH18-06, RH18-80 a 84. El controlador solo traduce: el actor sale del TOKEN (nunca del cuerpo), delega en los casos de uso
// con el tipo `final` y fija el código HTTP (201 toma o excepción nueva, 200 reintento). La lógica está en los casos de uso.
const SERVICIO = '11111111-1111-4111-8111-111111111111';
const FOTO = '33333333-3333-4333-8333-333333333333';
const EXC = '66666666-6666-4666-8666-666666666666';
const CLAVE = '44444444-4444-4444-8444-444444444444';
const conductor: AuthUser = { id: 'u-cond', email: 'c@x.test', role: 'conductor' };
const admin: AuthUser = { id: 'u-adm', email: 'a@x.test', role: 'admin' };
const sinRol: AuthUser = { id: 'u-0', email: 'z@x.test', role: null };
const ACTOR = { rol: 'conductor', userId: 'u-cond' };

function crear() {
  const casos = {
    abrir: { execute: vi.fn(async () => ({ servicioId: SERVICIO, iniciada: true })) },
    obtener: { execute: vi.fn(async () => ({ servicioId: SERVICIO, iniciada: false })) },
    subir: { execute: vi.fn(async () => ({ foto: { id: FOTO, repetida: false }, nueva: true })) },
    confirmar: { execute: vi.fn(async () => ({ foto: { id: FOTO, estado: 'confirmada' } })) },
    descartar: { execute: vi.fn(async () => ({ foto: { id: FOTO, estado: 'descartada' } })) },
    url: { execute: vi.fn(async () => ({ url: 'https://x.test/u', expiraEnSegundos: 180 })) },
    guia: { execute: vi.fn(async () => ({ disponible: false as const })) },
    registrar: { execute: vi.fn(async () => ({ excepcion: { id: EXC }, nueva: true })) },
    retirar: { execute: vi.fn(async () => ({ retirada: true as const, repetida: false })) },
    cerrar: { execute: vi.fn(async () => ({ cerrada: true as const, repetida: false, excepciones: 1 })) },
  };
  const controlador = new InspeccionFinalController(
    casos.abrir as unknown as AbrirInspeccionFinalUseCase,
    casos.obtener as unknown as ObtenerInspeccionFinalUseCase,
    casos.subir as unknown as SubirTomaUseCase,
    casos.confirmar as unknown as ConfirmarTomaUseCase,
    casos.descartar as unknown as DescartarTomaUseCase,
    casos.url as unknown as ObtenerUrlFotoUseCase,
    casos.guia as unknown as ObtenerFotoInicialGuiaUseCase,
    casos.registrar as unknown as RegistrarExcepcionUseCase,
    casos.retirar as unknown as RetirarExcepcionUseCase,
    casos.cerrar as unknown as CerrarInspeccionFinalUseCase,
  );
  let estado = 0;
  const res = { status: (n: number) => ((estado = n), res) } as unknown as Response;
  return { casos, controlador, res, estado: () => estado };
}
const archivo = (bytes = [1, 2, 3]) => ({ buffer: Buffer.from(bytes) }) as Express.Multer.File;

describe('InspeccionFinalController', () => {
  it('abrir y obtener: pasan el actor del token; el administrador lee con su propio rol', async () => {
    const { controlador, casos } = crear();
    expect(await controlador.abrir(conductor, SERVICIO)).toEqual({ servicioId: SERVICIO, iniciada: true });
    expect(casos.abrir.execute).toHaveBeenCalledWith(ACTOR, SERVICIO);
    await controlador.obtener(admin, SERVICIO);
    expect(casos.obtener.execute).toHaveBeenCalledWith({ rol: 'admin', userId: 'u-adm' }, SERVICIO);
  });

  it('una cuenta sin rol llega con rol vacío: nunca pasa por conductor ni admin', async () => {
    const { controlador, casos } = crear();
    await controlador.abrir(sinRol, SERVICIO);
    expect(casos.abrir.execute).toHaveBeenCalledWith({ rol: '', userId: 'u-0' }, SERVICIO);
  });

  it('subir: siempre con tipo final, 201 si la toma es nueva y 200 si es el reintento de una ya guardada', async () => {
    const a = crear();
    expect(await a.controlador.subir(conductor, SERVICIO, archivo(), { angulo: 'frontal', claveToma: CLAVE }, a.res)).toEqual({ foto: { id: FOTO, repetida: false } });
    expect(a.estado()).toBe(201);
    expect(a.casos.subir.execute).toHaveBeenCalledWith({ actor: ACTOR, servicioId: SERVICIO, archivo: Buffer.from([1, 2, 3]), angulo: 'frontal', claveToma: CLAVE, tipo: 'final' });
    const b = crear();
    b.casos.subir.execute.mockResolvedValueOnce({ foto: { id: FOTO, repetida: true }, nueva: false });
    await b.controlador.subir(conductor, SERVICIO, archivo(), { angulo: 'frontal', claveToma: CLAVE }, b.res);
    expect(b.estado()).toBe(200);
  });

  it('subir sin archivo o sin cuerpo no revienta: los campos llegan vacíos al caso de uso', async () => {
    const { controlador, casos } = crear();
    await controlador.subir(conductor, SERVICIO, undefined, undefined as never, { status: () => ({}) } as unknown as Response);
    expect(casos.subir.execute).toHaveBeenCalledWith(expect.objectContaining({ archivo: undefined, angulo: '', claveToma: '', tipo: 'final' }));
  });

  it('confirmar, descartar y url: con tipo final', async () => {
    const { controlador, casos } = crear();
    await controlador.confirmar(conductor, SERVICIO, FOTO, { aceptoAdvertencias: true });
    expect(casos.confirmar.execute).toHaveBeenCalledWith(ACTOR, SERVICIO, FOTO, true, 'final');
    await controlador.confirmar(conductor, SERVICIO, FOTO, undefined as never);
    expect(casos.confirmar.execute).toHaveBeenLastCalledWith(ACTOR, SERVICIO, FOTO, false, 'final');
    await controlador.descartar(conductor, SERVICIO, FOTO);
    expect(casos.descartar.execute).toHaveBeenCalledWith(ACTOR, SERVICIO, FOTO, 'final');
    await controlador.url(admin, SERVICIO, FOTO);
    expect(casos.url.execute).toHaveBeenCalledWith({ rol: 'admin', userId: 'u-adm' }, SERVICIO, FOTO, 'final');
  });

  it('aceptoAdvertencias solo vale si es exactamente true', async () => {
    const { controlador, casos } = crear();
    await controlador.confirmar(conductor, SERVICIO, FOTO, { aceptoAdvertencias: 'true' as never });
    expect(casos.confirmar.execute).toHaveBeenCalledWith(ACTOR, SERVICIO, FOTO, false, 'final');
  });

  it('fotoInicial: pasa el ángulo de la URL con el actor del token', async () => {
    const { controlador, casos } = crear();
    expect(await controlador.fotoInicial(conductor, SERVICIO, 'frontal')).toEqual({ disponible: false });
    expect(casos.guia.execute).toHaveBeenCalledWith(ACTOR, SERVICIO, 'frontal');
  });

  it('registrarExcepcion: 201 la nueva, 200 si ya existía; solo pasa ángulo y motivo', async () => {
    const a = crear();
    await a.controlador.registrarExcepcion(conductor, SERVICIO, { angulo: 'frontal', motivo: 'acceso_bloqueado' }, a.res);
    expect(a.estado()).toBe(201);
    expect(a.casos.registrar.execute).toHaveBeenCalledWith(ACTOR, SERVICIO, { angulo: 'frontal', motivo: 'acceso_bloqueado' });
    const b = crear();
    b.casos.registrar.execute.mockResolvedValueOnce({ excepcion: { id: EXC }, nueva: false });
    await b.controlador.registrarExcepcion(conductor, SERVICIO, { angulo: 'frontal', motivo: 'acceso_bloqueado' }, b.res);
    expect(b.estado()).toBe(200);
  });

  it('registrarExcepcion sin cuerpo no revienta', async () => {
    const { controlador, casos } = crear();
    await controlador.registrarExcepcion(conductor, SERVICIO, undefined as never, { status: () => ({}) } as unknown as Response);
    expect(casos.registrar.execute).toHaveBeenCalledWith(ACTOR, SERVICIO, { angulo: undefined, motivo: undefined });
  });

  it('retirarExcepcion y cerrar: delegan con el actor del token', async () => {
    const { controlador, casos } = crear();
    expect(await controlador.retirarExcepcion(conductor, SERVICIO, EXC)).toEqual({ retirada: true, repetida: false });
    expect(casos.retirar.execute).toHaveBeenCalledWith(ACTOR, SERVICIO, EXC);
    expect(await controlador.cerrar(conductor, SERVICIO)).toEqual({ cerrada: true, repetida: false, excepciones: 1 });
    expect(casos.cerrar.execute).toHaveBeenCalledWith(ACTOR, SERVICIO);
  });

  it('un error del caso de uso se propaga tal cual (lo traduce el filtro)', async () => {
    const { controlador, casos } = crear();
    casos.cerrar.execute.mockRejectedValueOnce(new Error('boom'));
    await expect(controlador.cerrar(conductor, SERVICIO)).rejects.toThrow('boom');
  });
});
