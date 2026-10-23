import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LIMITES_EXCEPCIONES } from '../domain/excepciones.js';
import { ANGULOS_OBLIGATORIOS } from '../domain/plantilla-angulos.js';
import { entradaToma, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { CerrarInspeccionFinalUseCase } from './cerrar-inspeccion-final.use-case.js';
import type { ErrorInspeccion } from './errores-inspeccion.js';

// HU18 · T21 · RH18-31 a 37, RH18-44, RH18-49, CA-5, CA-10 a CA-12, CA-27, CA-32. Cerrar la inspección FINAL: cada ángulo exigido con una
// toma confirmada o una excepción, dentro del tope; la base vuelve a comprobar todo en una transacción. Sin IA y sin datos personales en logs.
const CONDUCTOR = { rol: 'conductor', userId: 'u-cond' };
const OTRO = { rol: 'conductor', userId: 'u-otro' };
const ADMIN = { rol: 'admin', userId: 'u-admin' };
const CLIENTE = { rol: 'cliente', userId: 'u-cli' };
const OBLIG = [...ANGULOS_OBLIGATORIOS];
const MAX = LIMITES_EXCEPCIONES.maxActivas;
let n = 0;
const clave = () => `${++n}0000000-0000-4000-8000-000000000000`;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as ErrorInspeccion).code;
  }
  return null;
};

async function escenario(estado = 'en_camino_regreso', abrir = true) {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: 's1', estado, conductorUserId: 'u-cond' });
  const fin = abrir ? await repo.abrirInspeccion('s1', 'final') : null;
  const log = vi.fn();
  const caso = new CerrarInspeccionFinalUseCase(repo, { log });
  const tomar = async (angulo: string) => repo.confirmarToma((await repo.registrarToma(entradaToma(fin!.id, angulo, clave()))).toma.id, 'u', false);
  const excepcion = (angulo: string) =>
    repo.registrarExcepcion({ inspeccionId: fin!.id, angulo, motivo: 'acceso_bloqueado', actorUserId: 'u', obligatorios: OBLIG, opcionales: [], maxActivas: MAX });
  return { repo, fin, caso, log, tomar, excepcion };
}

describe('CerrarInspeccionFinalUseCase', () => {
  it('cierra con todas las fotos confirmadas y registra el cierre con 0 excepciones', async () => {
    const { caso, tomar, repo, fin, log } = await escenario();
    for (const a of OBLIG) await tomar(a);
    const r = await caso.execute(CONDUCTOR, 's1');
    expect(r).toEqual({ cerrada: true, repetida: false, excepciones: 0 });
    expect((await repo.obtenerInspeccion('s1', 'final'))?.estado).toBe('cerrada');
    expect(log).toHaveBeenCalledWith(`INSPECCION_FINAL_CERRADA inspeccion=${fin!.id} excepciones=0`);
  });

  it('cierra con excepciones dentro del tope, sin aprobación de nadie, y el log trae solo el conteo (CA-11)', async () => {
    const { caso, tomar, excepcion, log } = await escenario();
    for (const a of OBLIG.slice(MAX)) await tomar(a);
    for (const a of OBLIG.slice(0, MAX)) await excepcion(a);
    const r = await caso.execute(CONDUCTOR, 's1');
    expect(r).toMatchObject({ cerrada: true, excepciones: MAX });
    const mensaje = String(log.mock.calls[0][0]);
    expect(mensaje).toMatch(new RegExp(`excepciones=${MAX}$`));
    expect(mensaje).not.toMatch(/u-cond|acceso_bloqueado|ruta|path|\.jpg|http/i);
  });

  it('falta un ángulo exigido → FALTAN_ANGULOS con la lista en el orden de la plantilla; no cierra ni registra nada', async () => {
    const { caso, tomar, repo, log } = await escenario();
    for (const a of OBLIG.slice(0, 8)) await tomar(a);
    const e = await caso.execute(CONDUCTOR, 's1').catch((x) => x);
    expect(e.code).toBe('FALTAN_ANGULOS');
    expect(e.getResponse()).toMatchObject({ faltan: OBLIG.slice(8) });
    expect((await repo.obtenerInspeccion('s1', 'final'))?.estado).toBe('en_curso');
    expect(log).not.toHaveBeenCalled();
    expect(repo.llamadas).not.toContain('cerrarInspeccionFinal'); // respuesta temprana: no llegó a la base
  });

  it('no puede cerrar con todo en excepciones: el tope lo impide y pide el resto (CA-32)', async () => {
    const { caso, excepcion } = await escenario();
    for (const a of OBLIG.slice(0, MAX)) await excepcion(a);
    const e = await caso.execute(CONDUCTOR, 's1').catch((x) => x);
    expect(e.code).toBe('FALTAN_ANGULOS');
    expect((e.getResponse() as { faltan: string[] }).faltan.length).toBe(OBLIG.length - MAX);
  });

  it('una excepción sustituida por una toma confirmada no cuenta: cierra con 0 excepciones', async () => {
    const { caso, tomar, excepcion } = await escenario();
    await excepcion(OBLIG[0]);
    for (const a of OBLIG) await tomar(a);
    expect(await caso.execute(CONDUCTOR, 's1')).toMatchObject({ cerrada: true, excepciones: 0 });
  });

  it('es idempotente: cerrar lo ya cerrado responde 200 (repetida) aunque el servicio haya avanzado, sin volver a registrar', async () => {
    const { caso, tomar, repo, log } = await escenario();
    for (const a of OBLIG) await tomar(a);
    await caso.execute(CONDUCTOR, 's1');
    repo.cambiarEstadoServicio('s1', 'vehiculo_entregado');
    expect(await caso.execute(CONDUCTOR, 's1')).toMatchObject({ cerrada: true, repetida: true });
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('servicio fuera de en_camino_regreso → ESTADO_SERVICIO_INVALIDO_FINAL; final sin abrir → FALTAN_ANGULOS con las obligatorias', async () => {
    expect(await code((await escenario('lavado_terminado')).caso.execute(CONDUCTOR, 's1'))).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
    const sin = await escenario('en_camino_regreso', false);
    const e = await sin.caso.execute(CONDUCTOR, 's1').catch((x) => x);
    expect(e.code).toBe('FALTAN_ANGULOS');
    expect(e.getResponse()).toMatchObject({ faltan: OBLIG });
  });

  it('acceso: ajeno o inexistente → 404; cliente y admin → 403', async () => {
    const { caso } = await escenario();
    expect(await code(caso.execute(OTRO, 's1'))).toBe('NO_ENCONTRADO');
    expect(await code(caso.execute(CONDUCTOR, 'no-existe'))).toBe('NO_ENCONTRADO');
    expect(await code(caso.execute(CLIENTE, 's1'))).toBe('PROHIBIDO');
    expect(await code(caso.execute(ADMIN, 's1'))).toBe('PROHIBIDO');
  });

  it('si la base responde que faltan (carrera), también es FALTAN_ANGULOS', async () => {
    const { caso, tomar, repo } = await escenario();
    for (const a of OBLIG) await tomar(a);
    vi.spyOn(repo, 'cerrarInspeccionFinal').mockResolvedValue({ cerrada: false, faltan: [OBLIG[0]], repetida: false, excepciones: 0 });
    const e = await caso.execute(CONDUCTOR, 's1').catch((x) => x);
    expect(e.code).toBe('FALTAN_ANGULOS');
    expect(e.getResponse()).toMatchObject({ faltan: [OBLIG[0]] });
  });

  it('llama a la base con el actor del token, el tope y las listas de la plantilla (la base las vuelve a validar)', async () => {
    const { caso, tomar, repo } = await escenario();
    for (const a of OBLIG) await tomar(a);
    const espia = vi.spyOn(repo, 'cerrarInspeccionFinal');
    await caso.execute(CONDUCTOR, 's1');
    expect(espia).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: 'u-cond', obligatorios: OBLIG, maxActivas: MAX, version: 1 }));
  });
});

describe('sin IA ni datos personales (CA-5, CA-27)', () => {
  const fuente = readFileSync(resolve(__dirname, 'cerrar-inspeccion-final.use-case.ts'), 'utf8');

  it('el caso de uso no importa nada de IA, visión ni reportes', () => {
    expect(fuente).not.toMatch(/reportes-inicial|detector|vision|openai|DANOS_IA/i);
  });

  it('su log no menciona rutas, archivos ni URLs', () => {
    for (const m of fuente.matchAll(/(logger|console)\.\w+\(([^)]*)\)/g)) expect(m[2]).not.toMatch(/ruta|path|filename|buffer|\.jpg|url/i);
  });
});
