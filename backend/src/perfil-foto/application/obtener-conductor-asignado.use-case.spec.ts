import { describe, expect, it } from 'vitest';
import { ESTADOS_CON_CONDUCTOR_VISIBLE, type ConductorLeido } from '../domain/conductor-asignado.js';
import { AlmacenEnMemoria, InterruptorFijo, LecturaEnMemoria, LimitadorFijo, RepositorioEnMemoria, ResumenDePrueba, USUARIO_A, USUARIO_B } from '../testing/dobles.js';
import { ObtenerConductorAsignadoUseCase } from './obtener-conductor-asignado.use-case.js';

const SERVICIO = '11111111-1111-4111-8111-111111111111';
const CONDUCTOR_USER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTRO_CONDUCTOR_USER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const RUTA = `${CONDUCTOR_USER}/22222222-2222-4222-8222-222222222222.jpg`;
const cliente = { userId: USUARIO_A, rol: 'cliente' };

const conductor = (extra: Partial<ConductorLeido> = {}): ConductorLeido => ({
  conductorId: '77777777-7777-4777-8777-777777777777',
  userId: CONDUCTOR_USER,
  nombre: 'JUAN SEBASTIAN',
  apellido: 'MOLINA ESCOBAR',
  estadoVerificacion: 'verificado',
  rostroVerificado: true,
  ...extra,
});

function armar(estado = 'en_camino_lavadero', c: ConductorLeido = conductor()) {
  const lectura = new LecturaEnMemoria();
  lectura.resultado = { tipo: 'ok', estado, conductor: c };
  const repo = new RepositorioEnMemoria();
  const almacen = new AlmacenEnMemoria();
  const resumen = new ResumenDePrueba();
  const interruptor = new InterruptorFijo(false);
  const lecturas = new LimitadorFijo();
  return { lectura, repo, almacen, resumen, interruptor, lecturas, caso: new ObtenerConductorAsignadoUseCase(lectura, repo, almacen, resumen, interruptor, lecturas) };
}
const codigoDe = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'sin error';
  } catch (e) {
    return (e as { getResponse?: () => { code?: string } }).getResponse?.().code ?? 'otro';
  }
};

describe('HU44 · ObtenerConductorAsignadoUseCase', () => {
  it('con foto: nombre completo y URL firmada de 120 s de SU carpeta', async () => {
    const m = armar();
    await m.repo.guardar(CONDUCTOR_USER, 'conductor', RUTA);
    const r = await m.caso.execute(cliente, SERVICIO);
    expect(r.conductor.nombreCompleto).toBe('JUAN SEBASTIAN MOLINA ESCOBAR');
    expect(r.conductor.fotoUrl).toBe(`https://storage.test/firmada/${RUTA}?exp=120`);
    expect(r.resumenRegulatorio).toBeNull();
  });

  it('la lectura recibe el servicio de la URL y el usuario del TOKEN (nunca un id de conductor)', async () => {
    const m = armar();
    await m.caso.execute(cliente, SERVICIO);
    expect(m.lectura.consultas).toEqual([[SERVICIO, USUARIO_A]]);
  });

  it('la respuesta no expone ids ni rutas del conductor', async () => {
    const m = armar();
    await m.repo.guardar(CONDUCTOR_USER, 'conductor', RUTA);
    const texto = JSON.stringify(await m.caso.execute(cliente, SERVICIO));
    expect(texto).not.toContain(CONDUCTOR_USER + '"');
    expect(Object.keys((await m.caso.execute(cliente, SERVICIO)).conductor).sort()).toEqual(['apellido', 'fotoUrl', 'nombre', 'nombreCompleto']);
  });

  it('sin foto: nombre y fotoUrl null (la app muestra el ícono)', async () => {
    const m = armar();
    const r = await m.caso.execute(cliente, SERVICIO);
    expect(r.conductor.fotoUrl).toBeNull();
    expect(r.conductor.nombreCompleto).toBe('JUAN SEBASTIAN MOLINA ESCOBAR');
  });

  it.each(ESTADOS_CON_CONDUCTOR_VISIBLE.map((e) => [e]))('en el estado %s entrega la foto', async (estado) => {
    const m = armar(estado);
    await m.repo.guardar(CONDUCTOR_USER, 'conductor', RUTA);
    expect((await m.caso.execute(cliente, SERVICIO)).conductor.fotoUrl).not.toBeNull();
  });

  it.each(['solicitado', 'vehiculo_entregado', 'finalizado', 'cancelado', 'estado_raro', ''])('en el estado «%s» → 404 genérico (privacidad del conductor)', async (estado) => {
    const m = armar(estado);
    await m.repo.guardar(CONDUCTOR_USER, 'conductor', RUTA);
    expect(await codigoDe(m.caso.execute(cliente, SERVICIO))).toBe('NO_ENCONTRADO');
  });

  it('servicio inexistente, ajeno o sin conductor → el MISMO 404 (B17)', async () => {
    const m = armar();
    m.lectura.resultado = { tipo: 'no_encontrado' };
    try {
      await m.caso.execute(cliente, SERVICIO);
      expect.unreachable();
    } catch (e) {
      expect((e as { getStatus: () => number }).getStatus()).toBe(404);
      expect((e as { getResponse: () => unknown }).getResponse()).toEqual({ message: 'No encontrado', code: 'NO_ENCONTRADO' });
    }
  });

  it('un estado no permitido responde exactamente igual que un servicio ajeno (no revela que existe)', async () => {
    const a = armar('cancelado');
    const b = armar();
    b.lectura.resultado = { tipo: 'no_encontrado' };
    const resp = async (m: ReturnType<typeof armar>) => {
      try {
        await m.caso.execute(cliente, SERVICIO);
      } catch (e) {
        return JSON.stringify((e as { getResponse: () => unknown }).getResponse()) + (e as { getStatus: () => number }).getStatus();
      }
      return '';
    };
    expect(await resp(a)).toBe(await resp(b));
  });

  it.each([
    ['conductor', { userId: USUARIO_A, rol: 'conductor' }],
    ['administrador', { userId: USUARIO_A, rol: 'admin' }],
    ['lavadero', { userId: USUARIO_A, rol: 'lavadero' }],
    ['sin rol', { userId: USUARIO_A, rol: '' }],
    ['sin userId', { userId: '', rol: 'cliente' }],
  ])('%s → 403 y no consulta nada', async (_n, quien) => {
    const m = armar();
    expect(await codigoDe(m.caso.execute(quien, SERVICIO))).toBe('PROHIBIDO');
    expect(m.lectura.consultas).toEqual([]);
  });

  it('sin cupo de lecturas → 429 DEMASIADAS_CONSULTAS y no se consulta nada; el cupo es del usuario del token', async () => {
    const m = armar();
    await m.caso.execute(cliente, SERVICIO);
    expect(m.lecturas.consultas).toEqual([USUARIO_A]);
    m.lecturas.respuesta = { permitido: false, esperaSegundos: 15 };
    m.lectura.consultas.length = 0;
    try {
      await m.caso.execute(cliente, SERVICIO);
      expect.unreachable();
    } catch (e) {
      expect((e as { getStatus: () => number }).getStatus()).toBe(429);
      expect((e as { getResponse: () => unknown }).getResponse()).toMatchObject({ code: 'DEMASIADAS_CONSULTAS', esperaSegundos: 15 });
    }
    expect(m.lectura.consultas).toEqual([]);
  });

  it('un actor que no es cliente recibe 403 sin gastar cupo de lecturas', async () => {
    const m = armar();
    expect(await codigoDe(m.caso.execute({ userId: USUARIO_A, rol: 'conductor' }, SERVICIO))).toBe('PROHIBIDO');
    expect(m.lecturas.consultas).toEqual([]);
  });

  it('cliente sin fila de perfil → 403', async () => {
    const m = armar();
    m.lectura.resultado = { tipo: 'sin_perfil' };
    expect(await codigoDe(m.caso.execute(cliente, SERVICIO))).toBe('PROHIBIDO');
  });

  it('cambio de conductor: cada llamada entrega la foto del conductor ACTUAL, nunca la del anterior (B9)', async () => {
    const m = armar();
    const rutaNueva = `${OTRO_CONDUCTOR_USER}/33333333-3333-4333-8333-333333333333.jpg`;
    await m.repo.guardar(CONDUCTOR_USER, 'conductor', RUTA);
    await m.repo.guardar(OTRO_CONDUCTOR_USER, 'conductor', rutaNueva);
    const antes = await m.caso.execute(cliente, SERVICIO);
    m.lectura.resultado = { tipo: 'ok', estado: 'en_camino_recogida', conductor: conductor({ userId: OTRO_CONDUCTOR_USER, nombre: 'ANA', apellido: 'RUIZ' }) };
    const despues = await m.caso.execute(cliente, SERVICIO);
    expect(antes.conductor.fotoUrl).toContain(RUTA);
    expect(despues.conductor.nombreCompleto).toBe('ANA RUIZ');
    expect(despues.conductor.fotoUrl).toContain(rutaNueva);
    expect(despues.conductor.fotoUrl).not.toContain(CONDUCTOR_USER);
  });

  it('conductor anonimizado: «Cuenta eliminada» y sin foto (B11)', async () => {
    const m = armar('en_camino_lavadero', conductor({ nombre: 'Cuenta', apellido: 'eliminada', rostroVerificado: false }));
    const r = await m.caso.execute(cliente, SERVICIO);
    expect(r.conductor.nombreCompleto).toBe('Cuenta eliminada');
    expect(r.conductor.fotoUrl).toBeNull();
  });

  describe('nombres que pueden faltar', () => {
    it.each([
      [null, null, ''],
      ['  ANA ', ' RUIZ  ', 'ANA RUIZ'],
      ['ANA', null, 'ANA'],
      [null, 'RUIZ', 'RUIZ'],
      ['Juan   Carlos', 'López', 'Juan Carlos López'],
    ])('«%s» + «%s» → «%s»', async (nombre, apellido, esperado) => {
      const m = armar('en_lavadero', conductor({ nombre, apellido }));
      const r = await m.caso.execute(cliente, SERVICIO);
      expect(r.conductor.nombreCompleto).toBe(esperado);
      expect(r.conductor.nombre).toBe(nombre ?? '');
    });
  });

  describe('la foto es opcional: un fallo de la foto nunca tumba el nombre', () => {
    it('falla la base al buscar la foto', async () => {
      const m = armar();
      m.repo.fallos.obtener = true;
      const r = await m.caso.execute(cliente, SERVICIO);
      expect(r.conductor.fotoUrl).toBeNull();
      expect(r.conductor.nombreCompleto).toBe('JUAN SEBASTIAN MOLINA ESCOBAR');
    });
    it('falla Storage al firmar', async () => {
      const m = armar();
      await m.repo.guardar(CONDUCTOR_USER, 'conductor', RUTA);
      m.almacen.fallos.firmar = true;
      expect((await m.caso.execute(cliente, SERVICIO)).conductor.fotoUrl).toBeNull();
    });
    it('conductor sin user_id → sin foto', async () => {
      const m = armar('en_lavadero', conductor({ userId: null }));
      expect((await m.caso.execute(cliente, SERVICIO)).conductor.fotoUrl).toBeNull();
    });
    it('una ruta guardada que NO es de ese conductor jamás se firma (defensa extra al CHECK)', async () => {
      const m = armar();
      await m.repo.guardar(CONDUCTOR_USER, 'conductor', `${OTRO_CONDUCTOR_USER}/33333333-3333-4333-8333-333333333333.jpg`);
      expect((await m.caso.execute(cliente, SERVICIO)).conductor.fotoUrl).toBeNull();
    });
  });

  it('un fallo de la lectura del servicio SÍ se propaga (503): sin servicio no hay qué mostrar', async () => {
    const m = armar();
    m.lectura.buscar = async () => {
      throw Object.assign(new Error('x'), { getResponse: () => ({ code: 'ALMACENAMIENTO_NO_DISPONIBLE' }) });
    };
    expect(await codigoDe(m.caso.execute(cliente, SERVICIO))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
  });

  it('el id de otro cliente no cambia el resultado: la pertenencia la decide la lectura con el usuario del token', async () => {
    const m = armar();
    await m.caso.execute({ userId: USUARIO_B, rol: 'cliente' }, SERVICIO);
    expect(m.lectura.consultas).toEqual([[SERVICIO, USUARIO_B]]);
  });
});
