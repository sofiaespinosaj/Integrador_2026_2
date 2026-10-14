import { buscarAngulo } from '../domain/plantilla-angulos.js';
import { ADVERTENCIAS, FALLAS_DURAS } from '../domain/problemas.js';
import { LimitadorSubidas } from '../infrastructure/limitador-subidas.js';
import {
  AlmacenFotosMemoria,
  entradaToma,
  InspeccionesRepositorioMemoria,
  resultadoAceptable,
  ValidadorCalidadFalso,
} from '../testing/repositorio-en-memoria.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { SubirTomaUseCase } from './subir-toma.use-case.js';

// HU13 · T23 · RF-07…RF-19, RF-24, RF-30, RF-55. Subir una toma: autorizar → validar la entrada → atajo idempotente → tope de
// intentos → límite por usuario → analizar → guardar en Storage → registrar en la base. La compensación de Storage es la T24.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const CLAVE_1 = '11111111-1111-4111-8111-111111111111';
const CLAVE_2 = '22222222-2222-4222-8222-222222222222';
const CLAVE_3 = '33333333-3333-4333-8333-333333333333';
const ORIGINAL = Buffer.from([9, 9, 9, 9]);
const LIMPIO = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 7]);

function escenario(opciones: { estado?: string; maxSubidas?: number } = {}) {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado: opciones.estado ?? 'inspeccion_inicial', conductorUserId: 'u-cond' });
  repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u-otro' });
  const almacen = new AlmacenFotosMemoria();
  const validador = new ValidadorCalidadFalso(resultadoAceptable(LIMPIO));
  let t = 0;
  const limitador = new LimitadorSubidas(opciones.maxSubidas ?? 20, 60_000, () => t);
  let n = 0;
  const caso = new SubirTomaUseCase(repo, almacen, validador, limitador, () => `obj-${++n}`);
  const subir = (parcial: Partial<Parameters<SubirTomaUseCase['execute']>[0]> = {}) =>
    caso.execute({ actor: CONDUCTOR, servicioId: 's1', archivo: ORIGINAL, angulo: 'frontal', claveToma: CLAVE_1, ...parcial });
  return { repo, almacen, validador, limitador, subir, avanzar: (ms: number) => (t += ms) };
}
const fallo = async (p: Promise<unknown>): Promise<ErrorInspeccion> => {
  try {
    await p;
  } catch (e) {
    return e as ErrorInspeccion;
  }
  throw new Error('Se esperaba un error y no hubo');
};
const code = (e: ErrorInspeccion) => (e.getResponse() as { code: string }).code;

describe('SubirTomaUseCase · camino feliz', () => {
  it('guarda la toma: abre la inspección al vuelo, sube los bytes LIMPIOS (no los originales) y registra la fila', async () => {
    const { subir, repo, almacen } = escenario();
    const r = await subir();
    expect(r.nueva).toBe(true);
    expect(r.foto).toMatchObject({ angulo: 'frontal', intento: 1, estado: 'subida', aceptable: true, problemas: [], conAdvertencias: false, repetida: false });

    const insp = await repo.obtenerInspeccion('s1');
    expect(insp).not.toBeNull();
    const [toma] = await repo.listarTomas(insp!.id);
    expect(toma.ruta).toBe(`${insp!.id}/obj-1.jpg`);
    expect(almacen.objetos.get(toma.ruta)?.equals(LIMPIO)).toBe(true);
    expect(almacen.objetos.get(toma.ruta)?.equals(ORIGINAL)).toBe(false);
  });

  it('la ruta del objeto es opaca: ni el ángulo ni el servicio ni la clave aparecen en ella', async () => {
    const { subir, almacen } = escenario();
    await subir();
    const [ruta] = [...almacen.objetos.keys()];
    expect(ruta).toMatch(/^insp-\d+\/obj-\d+\.jpg$/);
    expect(ruta).not.toMatch(/frontal|s1|1111/);
  });

  it('valida con la orientación que espera el ángulo (apaisada en frente, cualquiera en una rueda)', async () => {
    const { subir, validador } = escenario();
    await subir({ angulo: 'frontal', claveToma: CLAVE_1 });
    await subir({ angulo: 'rueda_delantera_izquierda', claveToma: CLAVE_2 });
    expect(validador.llamadas.map((l) => l.orientacion)).toEqual([buscarAngulo('frontal')!.orientacion, buscarAngulo('rueda_delantera_izquierda')!.orientacion]);
    expect(validador.llamadas.map((l) => l.orientacion)).toEqual(['apaisada', 'cualquiera']);
  });

  it('una toma con advertencias se guarda con aceptable = false y sus problemas, sin lanzar error', async () => {
    const { subir, validador, repo } = escenario();
    validador.resultado = { ...resultadoAceptable(LIMPIO), aceptable: false, problemas: [ADVERTENCIAS.BORROSA] };
    const r = await subir();
    expect(r.foto.aceptable).toBe(false);
    expect(r.foto.problemas).toEqual([{ codigo: 'BORROSA', texto: ADVERTENCIAS.BORROSA.texto }]);
    expect((await repo.listarTomas((await repo.obtenerInspeccion('s1'))!.id))[0].aceptable).toBe(false);
  });

  it('repetir un ángulo con una clave nueva reemplaza la toma vigente: intento 2', async () => {
    const { subir, repo } = escenario();
    await subir({ claveToma: CLAVE_1 });
    const r = await subir({ claveToma: CLAVE_2 });
    expect(r.foto.intento).toBe(2);
    const tomas = await repo.listarTomas((await repo.obtenerInspeccion('s1'))!.id);
    expect(tomas.map((t) => t.estado)).toEqual(['reemplazada', 'subida']);
  });

  it('la respuesta nunca trae la ruta ni la clave', async () => {
    const { subir } = escenario();
    expect(JSON.stringify(await subir())).not.toMatch(/obj-|insp-|ruta|claveToma|1111/);
  });

  it('no modifica el búfer que recibe', async () => {
    const { subir } = escenario();
    const entrada = Buffer.from(ORIGINAL);
    await subir({ archivo: entrada });
    expect(entrada.equals(ORIGINAL)).toBe(true);
  });
});

describe('SubirTomaUseCase · acceso y estado', () => {
  it('otro conductor y un servicio inexistente → el MISMO 404; no se analiza ni se guarda nada', async () => {
    const { subir, validador, almacen } = escenario();
    const ajeno = await fallo(subir({ actor: OTRO }));
    const inexistente = await fallo(subir({ servicioId: 'no-existe' }));
    expect(ajeno.getStatus()).toBe(404);
    expect(ajeno.getResponse()).toEqual(inexistente.getResponse());
    expect(validador.llamadas).toHaveLength(0);
    expect(almacen.objetos.size).toBe(0);
  });

  it('cliente y administrador → 403', async () => {
    const { subir } = escenario();
    expect((await fallo(subir({ actor: { rol: 'cliente', userId: 'u-cli' } }))).getStatus()).toBe(403);
    expect((await fallo(subir({ actor: { rol: 'admin', userId: 'u-admin' } }))).getStatus()).toBe(403);
  });

  it.each(['solicitado', 'conductor_asignado', 'en_camino_recogida', 'en_camino_lavadero', 'cancelado'])(
    'con el servicio en «%s» → 409 ESTADO_SERVICIO_INVALIDO',
    async (estado) => {
      const { subir, validador } = escenario({ estado });
      const e = await fallo(subir());
      expect([e.getStatus(), code(e)]).toEqual([409, 'ESTADO_SERVICIO_INVALIDO']);
      expect(validador.llamadas).toHaveLength(0);
    },
  );

  it('con la inspección cerrada → 409 INSPECCION_CERRADA', async () => {
    const { subir, repo } = escenario();
    const insp = await repo.abrirInspeccion('s1');
    const t = (await repo.registrarToma(entradaToma(insp.id, 'trasera', CLAVE_3))).toma;
    await repo.confirmarToma(t.id, 'u-cond', false);
    await repo.cerrarInspeccion(insp.id, 'u-cond', ['trasera'], 1);
    expect(code(await fallo(subir()))).toBe('INSPECCION_CERRADA');
  });
});

describe('SubirTomaUseCase · validación de la entrada', () => {
  it('un ángulo que no está en la plantilla → 400 ANGULO_NO_VALIDO (y no se analiza)', async () => {
    const { subir, validador } = escenario();
    for (const angulo of ['inventado', '', 'FRONTAL', 'toString', '__proto__']) {
      const e = await fallo(subir({ angulo }));
      expect([e.getStatus(), code(e)]).toEqual([400, 'ANGULO_NO_VALIDO']);
    }
    expect(validador.llamadas).toHaveLength(0);
  });

  it.each(['', 'no-es-uuid', '1111', '11111111-1111-4111-8111-11111111111', '11111111-1111-4111-8111-1111111111111', 'zzzzzzzz-1111-4111-8111-111111111111'])(
    'una claveToma no válida («%s») → 400 CLAVE_TOMA_INVALIDA',
    async (claveToma) => {
      const { subir } = escenario();
      const e = await fallo(subir({ claveToma }));
      expect([e.getStatus(), code(e)]).toEqual([400, 'CLAVE_TOMA_INVALIDA']);
    },
  );

  it('sin archivo o con un archivo vacío → 400 FALTA_ARCHIVO', async () => {
    const { subir } = escenario();
    expect(code(await fallo(subir({ archivo: undefined })))).toBe('FALTA_ARCHIVO');
    expect(code(await fallo(subir({ archivo: Buffer.alloc(0) })))).toBe('FALTA_ARCHIVO');
  });

  it('el acceso se comprueba ANTES que la entrada: un ajeno recibe 404 aunque mande un ángulo inválido', async () => {
    const { subir } = escenario();
    expect((await fallo(subir({ actor: OTRO, angulo: 'inventado' }))).getStatus()).toBe(404);
  });
});

describe('SubirTomaUseCase · fallas duras: no se guarda NADA', () => {
  it.each([
    ['FOTO_NO_ES_JPEG', 415],
    ['FOTO_MUY_GRANDE', 413],
    ['FOTO_ILEGIBLE', 422],
    ['FOTO_FUERA_DE_LIMITES', 422],
    ['FOTO_GIRADA', 422],
    ['FOTO_MUY_PEQUENA', 422],
  ] as const)('%s → HTTP %i, sin objeto en Storage, sin fila y sin abrir la inspección', async (codigo, estado) => {
    const { subir, validador, almacen, repo } = escenario();
    validador.resultado = { guardable: false, limpio: null, aceptable: false, problemas: [FALLAS_DURAS[codigo]], fallaDura: FALLAS_DURAS[codigo], metricas: null };
    const e = await fallo(subir());
    expect([e.getStatus(), code(e)]).toEqual([estado, codigo]);
    expect((e.getResponse() as { message: string }).message).toBe(FALLAS_DURAS[codigo].texto);
    expect(almacen.objetos.size).toBe(0);
    expect(repo.llamadas).not.toContain('registrarToma');
    expect(repo.llamadas).not.toContain('abrirInspeccion');
  });

  it('si el validador se cae (trabajador de calidad) → 503 NO_DISPONIBLE y no se guarda nada', async () => {
    const { subir, validador, almacen } = escenario();
    validador.resultado = () => {
      throw new Error('El trabajador de calidad falló');
    };
    const e = await fallo(subir());
    expect([e.getStatus(), code(e)]).toEqual([503, 'NO_DISPONIBLE']);
    expect(JSON.stringify(e.getResponse())).not.toMatch(/trabajador/);
    expect(almacen.objetos.size).toBe(0);
  });

  it('si Storage falla al subir → 503 ALMACENAMIENTO_NO_DISPONIBLE y no queda fila', async () => {
    const { subir, almacen, repo } = escenario();
    almacen.fallos.subir = true;
    const e = await fallo(subir());
    expect([e.getStatus(), code(e)]).toEqual([503, 'ALMACENAMIENTO_NO_DISPONIBLE']);
    expect(repo.llamadas).not.toContain('registrarToma');
  });
});

describe('SubirTomaUseCase · idempotencia por claveToma (RF-30, RF-56)', () => {
  it('el mismo envío dos veces no duplica: la 2.ª devuelve lo guardado, sin analizar ni subir de nuevo', async () => {
    const { subir, validador, almacen, repo } = escenario();
    const a = await subir();
    const b = await subir();
    expect(b.nueva).toBe(false);
    expect(b.foto).toEqual({ ...a.foto, repetida: true });
    expect(validador.llamadas).toHaveLength(1);
    expect(almacen.objetos.size).toBe(1);
    expect(await repo.listarTomas((await repo.obtenerInspeccion('s1'))!.id)).toHaveLength(1);
  });

  it('un reintento NO consume el cupo de subidas por minuto', async () => {
    const { subir } = escenario({ maxSubidas: 1 });
    await subir();
    for (let i = 0; i < 5; i += 1) expect((await subir()).nueva).toBe(false);
  });

  it('la misma clave con OTRO ángulo → 409 CLAVE_TOMA_NO_VALIDA', async () => {
    const { subir } = escenario();
    await subir({ angulo: 'frontal', claveToma: CLAVE_1 });
    const e = await fallo(subir({ angulo: 'trasera', claveToma: CLAVE_1 }));
    expect([e.getStatus(), code(e)]).toEqual([409, 'CLAVE_TOMA_NO_VALIDA']);
  });

  it('la misma clave usada en OTRO servicio → 409 CLAVE_TOMA_NO_VALIDA', async () => {
    const { subir } = escenario();
    await subir({ claveToma: CLAVE_1 });
    const e = await fallo(subir({ actor: OTRO, servicioId: 's2', claveToma: CLAVE_1 }));
    expect([e.getStatus(), code(e)]).toEqual([409, 'CLAVE_TOMA_NO_VALIDA']);
  });
});

describe('SubirTomaUseCase · límites', () => {
  it('tope de 8 tomas por ángulo: la 9.ª → 409 DEMASIADOS_INTENTOS antes de analizar', async () => {
    const { subir, validador, repo } = escenario();
    const insp = await repo.abrirInspeccion('s1');
    for (let i = 1; i <= 8; i += 1) await repo.registrarToma(entradaToma(insp.id, 'frontal', `${i}0000000-0000-4000-8000-000000000000`));
    const e = await fallo(subir({ claveToma: CLAVE_3 }));
    expect([e.getStatus(), code(e)]).toEqual([409, 'DEMASIADOS_INTENTOS']);
    expect(validador.llamadas).toHaveLength(0);
  });

  it('la 8.ª toma todavía se admite', async () => {
    const { subir, repo } = escenario();
    const insp = await repo.abrirInspeccion('s1');
    for (let i = 1; i <= 7; i += 1) await repo.registrarToma(entradaToma(insp.id, 'frontal', `${i}0000000-0000-4000-8000-000000000000`));
    expect((await subir({ claveToma: CLAVE_3 })).foto.intento).toBe(8);
  });

  it('el tope cuenta tomas de todos los estados (también las reemplazadas y descartadas) y es POR ángulo', async () => {
    const { subir, repo } = escenario();
    const insp = await repo.abrirInspeccion('s1');
    for (let i = 1; i <= 8; i += 1) await repo.registrarToma(entradaToma(insp.id, 'frontal', `${i}0000000-0000-4000-8000-000000000000`));
    expect((await subir({ angulo: 'trasera', claveToma: CLAVE_3 })).foto.intento).toBe(1);
  });

  it('20 subidas por minuto por conductor: la 21.ª → 429 DEMASIADAS_SUBIDAS con la espera, y NO se analiza', async () => {
    const { subir, validador } = escenario({ maxSubidas: 2 });
    await subir({ claveToma: CLAVE_1 });
    await subir({ claveToma: CLAVE_2 });
    const e = await fallo(subir({ claveToma: CLAVE_3 }));
    expect([e.getStatus(), code(e)]).toEqual([429, 'DEMASIADAS_SUBIDAS']);
    expect((e.getResponse() as { esperaSegundos: number }).esperaSegundos).toBeGreaterThan(0);
    expect(validador.llamadas).toHaveLength(2);
  });

  it('el cupo es por usuario: otro conductor no se ve afectado', async () => {
    const { subir } = escenario({ maxSubidas: 1 });
    await subir({ claveToma: CLAVE_1 });
    expect(code(await fallo(subir({ claveToma: CLAVE_2 })))).toBe('DEMASIADAS_SUBIDAS');
    expect((await subir({ actor: OTRO, servicioId: 's2', claveToma: CLAVE_3 })).nueva).toBe(true);
  });

  it('pasado el minuto se recupera el cupo', async () => {
    const { subir, avanzar } = escenario({ maxSubidas: 1 });
    await subir({ claveToma: CLAVE_1 });
    expect(code(await fallo(subir({ claveToma: CLAVE_2 })))).toBe('DEMASIADAS_SUBIDAS');
    avanzar(60_000);
    expect((await subir({ claveToma: CLAVE_2 })).nueva).toBe(true);
  });

  it('usa el tope de intentos del diseño (8) al llamar a la base', async () => {
    const { subir, repo } = escenario();
    const original = repo.registrarToma.bind(repo);
    let recibido = 0;
    repo.registrarToma = async (entrada) => {
      recibido = entrada.maxIntentos;
      return original(entrada);
    };
    await subir();
    expect(recibido).toBe(8);
  });
});
