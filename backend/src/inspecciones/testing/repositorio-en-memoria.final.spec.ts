import { ANGULOS_OBLIGATORIOS, PLANTILLA_ANGULOS } from '../domain/plantilla-angulos.js';
import { LIMITES_EXCEPCIONES } from '../domain/excepciones.js';
import { entradaToma, InspeccionesRepositorioMemoria } from './repositorio-en-memoria.js';

// HU18 · T14 · RH18-32 a 35, RH18-47 a 49, CA-12, CA-30, CA-34. El repositorio en memoria imita las funciones hu18_* de la migración B
// (registrar excepción, retirar, cierre atómico) y los candados de la tabla de excepciones. Si estas pruebas dejan de reflejar la base,
// los casos de uso se estarían probando contra una base que no existe.
const OBLIG = [...ANGULOS_OBLIGATORIOS];
const OPCIONALES = PLANTILLA_ANGULOS.filter((a) => !a.obligatorio).map((a) => a.id);
const MAX = LIMITES_EXCEPCIONES.maxActivas;
let n = 0;
const clave = () => `${++n}0000000-0000-4000-8000-000000000000`;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code ?? 'ERROR';
  }
  return null;
};

// Servicio con inicial CERRADA (obligatorias + «asientos» confirmadas) y final abierta.
async function escenario(conInicial = true) {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: 'en_camino_regreso', conductorUserId: 'u-cond' });
  if (conInicial) {
    const ini = await repo.abrirInspeccion('s1');
    for (const a of [...OBLIG, 'asientos']) {
      const t = (await repo.registrarToma(entradaToma(ini.id, a, clave()))).toma;
      await repo.confirmarToma(t.id, 'u-cond', false);
    }
    await repo.cerrarInspeccion(ini.id, 'u-cond', OBLIG, 1);
  }
  const fin = await repo.abrirInspeccion('s1', 'final');
  const tomar = async (angulo: string, confirmar = true) => {
    const t = (await repo.registrarToma(entradaToma(fin.id, angulo, clave()))).toma;
    return confirmar ? repo.confirmarToma(t.id, 'u-cond', false) : t;
  };
  const registrar = (angulo: string, motivo = 'acceso_bloqueado', max = MAX) =>
    repo.registrarExcepcion({ inspeccionId: fin.id, angulo, motivo, actorUserId: 'u-cond', obligatorios: OBLIG, opcionales: OPCIONALES, maxActivas: max });
  const cerrar = (max = MAX) =>
    repo.cerrarInspeccionFinal({ inspeccionId: fin.id, actorUserId: 'u-cond', obligatorios: OBLIG, opcionales: OPCIONALES, version: 1, maxActivas: max });
  return { repo, fin, tomar, registrar, cerrar };
}

describe('tipos de inspección en memoria', () => {
  it('la inicial y la final de un servicio son inspecciones distintas e independientes', async () => {
    const { repo, fin } = await escenario();
    const ini = await repo.obtenerInspeccion('s1');
    expect(ini?.id).not.toBe(fin.id);
    expect((await repo.obtenerInspeccion('s1', 'final'))?.id).toBe(fin.id);
    expect(ini?.estado).toBe('cerrada');
    expect(fin.estado).toBe('en_curso');
  });
});

describe('registrarExcepcion (imita hu18_registrar_excepcion)', () => {
  it('registra, devuelve la excepción activa y es idempotente por (ángulo, motivo)', async () => {
    const { registrar, repo, fin } = await escenario();
    const a = await registrar('tablero', 'falla_del_dispositivo');
    expect(a.repetida).toBe(false);
    expect(a.excepcion).toMatchObject({ angulo: 'tablero', motivo: 'falla_del_dispositivo', estado: 'activa' });
    const b = await registrar('tablero', 'falla_del_dispositivo');
    expect(b.repetida).toBe(true);
    expect(b.excepcion.id).toBe(a.excepcion.id);
    expect((await repo.listarExcepciones(fin.id)).length).toBe(1);
  });

  it('motivo fuera de la lista → MOTIVO_NO_VALIDO; otro motivo en el mismo ángulo → EXCEPCION_YA_REGISTRADA', async () => {
    const { registrar } = await escenario();
    expect(await code(registrar('tablero', 'otro'))).toBe('MOTIVO_NO_VALIDO');
    expect(await code(registrar('tablero', 'elemento_inexistente'))).toBe('MOTIVO_NO_VALIDO');
    await registrar('tablero', 'acceso_bloqueado');
    expect(await code(registrar('tablero', 'espacio_insuficiente'))).toBe('EXCEPCION_YA_REGISTRADA');
  });

  it('solo un ángulo exigido admite excepción: opcional con foto inicial sí; sin foto inicial o inexistente no', async () => {
    const { registrar } = await escenario();
    expect((await registrar('asientos')).repetida).toBe(false);
    expect(await code(registrar('baul'))).toBe('EXCEPCION_NO_PERMITIDA');
    expect(await code(registrar('no_existe'))).toBe('EXCEPCION_NO_PERMITIDA');
  });

  it('sin inspección inicial cerrada solo se exigen las obligatorias (D17)', async () => {
    const { registrar } = await escenario(false);
    expect(await code(registrar('asientos'))).toBe('EXCEPCION_NO_PERMITIDA');
    expect((await registrar('tablero')).repetida).toBe(false);
  });

  it('un ángulo con toma confirmada no admite excepción', async () => {
    const { registrar, tomar } = await escenario();
    await tomar('capo');
    expect(await code(registrar('capo'))).toBe('EXCEPCION_NO_PERMITIDA');
  });

  it('una toma solo subida (sin confirmar) no impide la excepción', async () => {
    const { registrar, tomar } = await escenario();
    await tomar('capo', false);
    expect((await registrar('capo')).repetida).toBe(false);
  });

  it('el tope: la cuarta excepción efectiva falla con TOPE_EXCEPCIONES y el máximo', async () => {
    const { registrar } = await escenario();
    for (const a of ['tablero', 'capo', 'trasera']) await registrar(a);
    const e = await registrar('frontal').catch((x) => x);
    expect(e.code).toBe('TOPE_EXCEPCIONES');
    expect(e.getResponse()).toMatchObject({ max: MAX });
  });

  it('CONTEO EFECTIVO: excepción → toma confirmada en ese ángulo → se puede registrar otra sin superar el tope (CA-30)', async () => {
    const { registrar, tomar, repo, fin } = await escenario();
    for (const a of ['tablero', 'capo', 'trasera']) await registrar(a);
    expect(await code(registrar('frontal'))).toBe('TOPE_EXCEPCIONES');
    await tomar('trasera'); // la excepción de «trasera» sigue activa pero ya no cuenta
    expect((await registrar('frontal')).repetida).toBe(false);
    const activas = (await repo.listarExcepciones(fin.id)).filter((x) => x.estado === 'activa');
    expect(activas.length).toBe(4);
    expect(await code(registrar('lateral_izquierdo'))).toBe('TOPE_EXCEPCIONES');
  });

  it('tope no válido (nulo, 0 o igual al número de obligatorias) → error genérico, no registra nada', async () => {
    const { registrar, repo, fin } = await escenario();
    for (const max of [0, -1, OBLIG.length, OBLIG.length + 5, Number.NaN]) expect(await code(registrar('tablero', 'acceso_bloqueado', max))).toBe('NO_DISPONIBLE');
    expect((await repo.listarExcepciones(fin.id)).length).toBe(0);
  });

  it('en la inspección inicial o inexistente → NO_ENCONTRADO; con la final cerrada → INSPECCION_CERRADA', async () => {
    const { repo, registrar, tomar, cerrar } = await escenario();
    const ini = await repo.obtenerInspeccion('s1');
    const args = { actorUserId: 'u', obligatorios: OBLIG, opcionales: OPCIONALES, maxActivas: MAX, angulo: 'tablero', motivo: 'acceso_bloqueado' };
    expect(await code(repo.registrarExcepcion({ ...args, inspeccionId: ini!.id }))).toBe('NO_ENCONTRADO');
    expect(await code(repo.registrarExcepcion({ ...args, inspeccionId: 'no-existe' }))).toBe('NO_ENCONTRADO');
    for (const a of [...OBLIG, 'asientos']) await tomar(a);
    expect((await cerrar()).cerrada).toBe(true);
    expect(await code(registrar('tablero'))).toBe('INSPECCION_CERRADA');
  });
});

describe('retirarExcepcion (imita hu18_retirar_excepcion)', () => {
  it('retira sin borrar, es idempotente y permite registrar otra activa en el ángulo', async () => {
    const { registrar, repo, fin } = await escenario();
    const e = (await registrar('tablero', 'acceso_bloqueado')).excepcion;
    expect((await repo.retirarExcepcion(fin.id, e.id, 'u-cond')).repetida).toBe(false);
    expect((await repo.retirarExcepcion(fin.id, e.id, 'u-cond')).repetida).toBe(true);
    expect((await repo.listarExcepciones(fin.id)).find((x) => x.id === e.id)?.estado).toBe('retirada');
    expect((await registrar('tablero', 'espacio_insuficiente')).repetida).toBe(false);
    expect((await repo.listarExcepciones(fin.id)).length).toBe(2);
  });

  it('excepción inexistente o de otra inspección → NO_ENCONTRADO; cerrada → INSPECCION_CERRADA salvo que ya estuviera retirada', async () => {
    const { registrar, repo, fin, tomar, cerrar } = await escenario();
    expect(await code(repo.retirarExcepcion(fin.id, 'no-existe', 'u'))).toBe('NO_ENCONTRADO');
    const e = (await registrar('tablero')).excepcion;
    for (const a of [...OBLIG.filter((x) => x !== 'tablero'), 'asientos']) await tomar(a);
    expect((await cerrar()).cerrada).toBe(true);
    expect(await code(repo.retirarExcepcion(fin.id, e.id, 'u'))).toBe('INSPECCION_CERRADA');
  });
});

describe('cerrarInspeccionFinal (imita hu18_cerrar_inspeccion_final)', () => {
  it('faltan ángulos exigidos sin tomas ni excepciones: no cierra, lista los que faltan en el orden de la plantilla y no cambia nada', async () => {
    const { cerrar, tomar, registrar, repo, fin } = await escenario();
    await tomar('frontal');
    await registrar('tablero');
    const r = await cerrar();
    expect(r.cerrada).toBe(false);
    expect(r.faltan).toEqual([...OBLIG.filter((a) => a !== 'frontal' && a !== 'tablero'), 'asientos']);
    expect((await repo.obtenerInspeccion('s1', 'final'))?.estado).toBe('en_curso');
    expect(fin.estado).toBe('en_curso');
  });

  it('cierra con exactamente el tope y deja una toma pendiente como descartada', async () => {
    const { cerrar, tomar, registrar, repo, fin } = await escenario();
    for (const a of OBLIG.slice(0, 7)) await tomar(a);
    await tomar('baul', false);
    await registrar('rueda_trasera_derecha');
    await registrar('rueda_trasera_izquierda');
    await registrar('tablero');
    await tomar('asientos');
    const r = await cerrar();
    expect(r).toMatchObject({ cerrada: true, repetida: false, excepciones: 3 });
    expect((await repo.obtenerInspeccion('s1', 'final'))?.estado).toBe('cerrada');
    expect((await repo.listarTomas(fin.id)).find((t) => t.angulo === 'baul')?.estado).toBe('descartada');
    expect((await cerrar()).repetida).toBe(true); // idempotente
  });

  it('no puede cerrar con todo en excepciones: el tope lo impide (CA-32)', async () => {
    const { cerrar, registrar } = await escenario();
    for (const a of OBLIG.slice(0, MAX)) await registrar(a);
    const r = await cerrar();
    expect(r.cerrada).toBe(false);
    expect(r.faltan.length).toBe(OBLIG.length + 1 - MAX);
  });

  it('una excepción sustituida por una toma confirmada se retira al cerrar y no cuenta', async () => {
    const { cerrar, tomar, registrar, repo, fin } = await escenario();
    const e = (await registrar('tablero')).excepcion;
    for (const a of [...OBLIG.filter((x) => x !== 'tablero'), 'asientos', 'tablero']) await tomar(a);
    const r = await cerrar();
    expect(r).toMatchObject({ cerrada: true, excepciones: 0 });
    expect((await repo.listarExcepciones(fin.id)).find((x) => x.id === e.id)?.estado).toBe('retirada');
  });

  it('tope no válido → error y la inspección sigue en curso', async () => {
    const { cerrar, repo } = await escenario();
    expect(await code(cerrar(OBLIG.length))).toBe('NO_DISPONIBLE');
    expect((await repo.obtenerInspeccion('s1', 'final'))?.estado).toBe('en_curso');
  });

  it('en la inicial → NO_ENCONTRADO', async () => {
    const { repo } = await escenario();
    const ini = await repo.obtenerInspeccion('s1');
    expect(
      await code(repo.cerrarInspeccionFinal({ inspeccionId: ini!.id, actorUserId: 'u', obligatorios: OBLIG, opcionales: OPCIONALES, version: 1, maxActivas: MAX })),
    ).toBe('NO_ENCONTRADO');
  });
});

describe('lecturas para la guía y la vista', () => {
  it('listarAngulosConBaseInicial: solo las tomas confirmadas de la inicial CERRADA', async () => {
    const { repo } = await escenario();
    expect((await repo.listarAngulosConBaseInicial('s1')).sort()).toEqual([...OBLIG, 'asientos'].sort());
    const sin = await escenario(false);
    expect(await sin.repo.listarAngulosConBaseInicial('s1')).toEqual([]);
  });

  it('obtenerTomaInicialVigente: la toma confirmada del ángulo, o null', async () => {
    const { repo } = await escenario();
    expect((await repo.obtenerTomaInicialVigente('s1', 'frontal'))?.estado).toBe('confirmada');
    expect(await repo.obtenerTomaInicialVigente('s1', 'baul')).toBeNull();
    expect(await repo.obtenerTomaInicialVigente('otro', 'frontal')).toBeNull();
  });

  it('una inicial sin cerrar no es base', async () => {
    const repo = new InspeccionesRepositorioMemoria();
    repo.agregarServicio({ id: 's1', estado: 'en_camino_regreso', conductorUserId: 'u' });
    const ini = await repo.abrirInspeccion('s1');
    const t = (await repo.registrarToma(entradaToma(ini.id, 'frontal', clave()))).toma;
    await repo.confirmarToma(t.id, 'u', false);
    expect(await repo.obtenerTomaInicialVigente('s1', 'frontal')).toBeNull();
    expect(await repo.listarAngulosConBaseInicial('s1')).toEqual([]);
  });

  it('obtenerHitos devuelve lo programado y nulos si no hay nada', async () => {
    const { repo } = await escenario();
    expect(await repo.obtenerHitos('s1')).toEqual({ enCaminoRegresoAt: null, cerradaAt: null });
    repo.definirHitos('s1', { enCaminoRegresoAt: '2026-10-21T10:00:00Z', cerradaAt: '2026-10-21T10:30:00Z' });
    expect(await repo.obtenerHitos('s1')).toEqual({ enCaminoRegresoAt: '2026-10-21T10:00:00Z', cerradaAt: '2026-10-21T10:30:00Z' });
  });
});
