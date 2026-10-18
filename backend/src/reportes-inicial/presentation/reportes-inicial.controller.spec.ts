import { ErrorReporte } from '../application/errores-reporte.js';
import { LimitadorReportes, type TipoLimite } from '../infrastructure/limitador-reportes.js';
import { ReportesInicialController } from './reportes-inicial.controller.js';
import { ReportesPendientesController } from './reportes-pendientes.controller.js';

// HU15 · T16a · RH15-01, 20…33, 49, 60, 78. Comportamiento de los controladores con casos de uso falsos: el actor SIEMPRE sale del token, los
// códigos 201/200 de las acciones, y que el límite por usuario se aplique ANTES de ejecutar nada (y con el cubo correcto).
const USER = { id: 'u-1', email: 'x@y.z', role: 'conductor' as const };
const ID = '123e4567-e89b-42d3-a456-426614174000';
const HID = '223e4567-e89b-42d3-a456-426614174000';
const FID = '323e4567-e89b-42d3-a456-426614174000';

function montar(limitador: Pick<LimitadorReportes, 'exigir'> = { exigir: vi.fn() }) {
  const caso = <T>(resultado: T) => ({ execute: vi.fn(async () => resultado) });
  const casos = {
    crear: caso({ reporteId: 'r1', creado: true }),
    obtener: caso({ disponible: true, id: 'r1' }),
    auditar: caso({ hallazgoId: HID, estado: 'confirmado' }),
    agregar: caso({ hallazgoId: 'h9' }),
    enviar: caso({ estado: 'enviado_cliente', repetida: false }),
    ajustar: caso({ reporteId: 'r2', repetida: false }),
    responder: caso({ resultado: 'aceptado', repetida: false, conCorrecciones: false }),
    visto: caso(undefined),
    url: caso({ url: 'https://x', expiraEnSegundos: 180 }),
    pendientes: caso([{ servicioId: 's1' }]),
    avisos: caso([{ servicioId: 's1' }]),
  };
  const controlador = new ReportesInicialController(
    casos.crear as never, casos.obtener as never, casos.auditar as never, casos.agregar as never, casos.enviar as never,
    casos.ajustar as never, casos.responder as never, casos.visto as never, casos.url as never, limitador as never,
  );
  const pendientes = new ReportesPendientesController(casos.pendientes as never, casos.avisos as never, limitador as never, caso([]) as never, caso(undefined) as never);
  const res = () => ({ status: vi.fn() });
  return { casos, controlador, pendientes, res };
}
const ACTOR = { rol: 'conductor', userId: 'u-1' };

describe('el actor sale del token (nunca del cuerpo)', () => {
  it('rol e id del usuario autenticado; una cuenta sin rol llega con rol vacío', async () => {
    const m = montar();
    await m.controlador.obtener(USER, ID);
    expect(m.casos.obtener.execute).toHaveBeenCalledWith(ACTOR, ID);
    await m.controlador.obtener({ ...USER, role: null } as never, ID);
    expect(m.casos.obtener.execute).toHaveBeenLastCalledWith({ rol: '', userId: 'u-1' }, ID);
  });
});

describe('POST / (crear o retomar)', () => {
  it('crea → 201 y devuelve la vista del reporte', async () => {
    const m = montar();
    const res = m.res();
    expect(await m.controlador.crear(USER, ID, res as never)).toEqual({ disponible: true, id: 'r1' });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(m.casos.crear.execute).toHaveBeenCalledWith(ACTOR, ID);
    expect(m.casos.obtener.execute).toHaveBeenCalledWith(ACTOR, ID);
  });

  it('retoma uno existente (creado = false) → 200', async () => {
    const m = montar();
    m.casos.crear.execute.mockResolvedValueOnce({ reporteId: 'r1', creado: false });
    const res = m.res();
    await m.controlador.crear(USER, ID, res as never);
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('si el caso de uso falla no se lee ni se fija ningún código', async () => {
    const m = montar();
    m.casos.crear.execute.mockRejectedValueOnce(new ErrorReporte('INSPECCION_SIN_CERRAR'));
    const res = m.res();
    await expect(m.controlador.crear(USER, ID, res as never)).rejects.toBeInstanceOf(ErrorReporte);
    expect(m.casos.obtener.execute).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe('las demás acciones', () => {
  it('GET / lee el reporte; GET fotos/:fotoId/url pide la URL firmada', async () => {
    const m = montar();
    await m.controlador.url(USER, ID, FID);
    expect(m.casos.url.execute).toHaveBeenCalledWith(ACTOR, ID, FID);
  });

  it('agregar a mano pasa exactamente lo que el cuerpo trae (el caso de uso lo valida)', async () => {
    const m = montar();
    const cuerpo = { fotoId: FID, tipo: 'golpe', zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, comentario: 'nota' };
    expect(await m.controlador.agregarHallazgo(USER, ID, cuerpo as never)).toEqual({ hallazgoId: 'h9' });
    expect(m.casos.agregar.execute).toHaveBeenCalledWith(ACTOR, ID, cuerpo);
  });

  it('auditar un hallazgo pasa el servicio, el hallazgo y los cambios', async () => {
    const m = montar();
    await m.controlador.auditarHallazgo(USER, ID, HID, { estado: 'confirmado', comentario: 'x' } as never);
    expect(m.casos.auditar.execute).toHaveBeenCalledWith(ACTOR, ID, HID, { estado: 'confirmado', comentario: 'x' });
  });

  it('enviar, responder y marcar visto llaman a su caso de uso con el actor del token', async () => {
    const m = montar();
    await m.controlador.enviar(USER, ID);
    expect(m.casos.enviar.execute).toHaveBeenCalledWith(ACTOR, ID);
    await m.controlador.responder(USER, ID, { aceptar: true } as never);
    expect(m.casos.responder.execute).toHaveBeenCalledWith(ACTOR, ID, { aceptar: true });
    await m.controlador.visto(USER, ID);
    expect(m.casos.visto.execute).toHaveBeenCalledWith(ACTOR, ID);
  });

  it('ajustar: versión nueva → 201; ya existía (repetida) → 200', async () => {
    const m = montar();
    const nueva = m.res();
    expect(await m.controlador.ajustar(USER, ID, nueva as never)).toEqual({ reporteId: 'r2', repetida: false });
    expect(nueva.status).toHaveBeenCalledWith(201);
    m.casos.ajustar.execute.mockResolvedValueOnce({ reporteId: 'r2', repetida: true });
    const repetida = m.res();
    await m.controlador.ajustar(USER, ID, repetida as never);
    expect(repetida.status).toHaveBeenCalledWith(200);
  });

  it('visto no devuelve nada (200 sin cuerpo útil)', async () => {
    expect(await montar().controlador.visto(USER, ID)).toBeUndefined();
  });
});

describe('listas de las pantallas', () => {
  it('pendientes del cliente y avisos del conductor usan el actor del token', async () => {
    const m = montar();
    expect(await m.pendientes.pendientes({ ...USER, role: 'cliente' })).toEqual([{ servicioId: 's1' }]);
    expect(m.casos.pendientes.execute).toHaveBeenCalledWith({ rol: 'cliente', userId: 'u-1' });
    expect(await m.pendientes.avisos(USER)).toEqual([{ servicioId: 's1' }]);
    expect(m.casos.avisos.execute).toHaveBeenCalledWith(ACTOR);
  });
});

describe('límite por usuario (RH15-60): se aplica ANTES de ejecutar nada y con el cubo correcto', () => {
  const USO: Array<[string, TipoLimite, (m: ReturnType<typeof montar>) => Promise<unknown>, keyof ReturnType<typeof montar>['casos']]> = [
    ['crear', 'escritura', (m) => m.controlador.crear(USER, ID, m.res() as never), 'crear'],
    ['obtener', 'lectura', (m) => m.controlador.obtener(USER, ID), 'obtener'],
    ['agregarHallazgo', 'escritura', (m) => m.controlador.agregarHallazgo(USER, ID, {} as never), 'agregar'],
    ['auditarHallazgo', 'escritura', (m) => m.controlador.auditarHallazgo(USER, ID, HID, {} as never), 'auditar'],
    ['enviar', 'escritura', (m) => m.controlador.enviar(USER, ID), 'enviar'],
    ['ajustar', 'escritura', (m) => m.controlador.ajustar(USER, ID, m.res() as never), 'ajustar'],
    ['responder', 'escritura', (m) => m.controlador.responder(USER, ID, {} as never), 'responder'],
    ['visto', 'escritura', (m) => m.controlador.visto(USER, ID), 'visto'],
    ['url', 'fotos', (m) => m.controlador.url(USER, ID, FID), 'url'],
    ['pendientes', 'lectura', (m) => m.pendientes.pendientes(USER), 'pendientes'],
    ['avisos', 'lectura', (m) => m.pendientes.avisos(USER), 'avisos'],
  ];

  it.each(USO)('%s usa el cubo «%s» con el id del TOKEN', async (_nombre, tipo, llamar) => {
    const exigir = vi.fn();
    await llamar(montar({ exigir }));
    expect(exigir).toHaveBeenCalledWith('u-1', tipo);
  });

  it.each(USO)('%s: si el límite lanza 429, el caso de uso NO se ejecuta', async (_nombre, _tipo, llamar, caso) => {
    const m = montar({
      exigir: () => {
        throw new ErrorReporte('DEMASIADAS_PETICIONES', { esperaSegundos: 5 });
      },
    });
    // Algunos manejadores no son `async`: el límite lanza de forma síncrona (Nest lo captura igual), así que se envuelve en una función async.
    await expect((async () => llamar(m))()).rejects.toMatchObject({ code: 'DEMASIADAS_PETICIONES' });
    expect(m.casos[caso].execute).not.toHaveBeenCalled();
  });
});
