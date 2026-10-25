import { beforeEach, describe, expect, it } from 'vitest';
import { ErrorComparativo } from '../application/errores-comparativo.js';
import { ANGULOS_COMPARATIVO } from '../domain/angulos.js';
import { RepositorioComparativosEnMemoria, type SemillaServicio } from './repositorio-en-memoria.js';

// El repositorio en memoria es el doble que usan las pruebas de los casos de uso: aquí se comprueba que replica las reglas de las funciones hu19_*.
const SERV = 'serv-1';
const COND = 'conductor-de-serv-1';
const OTRO = 'otro-conductor';
const ANGULOS = [...ANGULOS_COMPARATIVO];

const semilla = (extra: Partial<SemillaServicio> = {}): SemillaServicio => ({
  id: SERV,
  angulos: [
    { angulo: ANGULOS[0]!, resultado: 'comparable' },
    { angulo: ANGULOS[1]!, resultado: 'comparable' },
    { angulo: ANGULOS[2]!, resultado: 'no_comparable', excepcionMotivo: 'acceso_bloqueado' },
    { angulo: ANGULOS[3]!, resultado: 'sin_base_inicial' },
  ],
  hallazgosIniciales: [{ id: 'h-1', angulo: ANGULOS[0]!, tipo: 'rayon' }],
  ...extra,
});

let repo: RepositorioComparativosEnMemoria;
const codigo = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return 'OK';
  } catch (e) {
    return e instanceof ErrorComparativo ? e.code : 'otro';
  }
};

beforeEach(() => {
  repo = new RepositorioComparativosEnMemoria(() => new Date('2026-10-23T10:00:00Z'));
  repo.sembrar(semilla());
});

async function crearManual() {
  const r = await repo.crearReporte(SERV, ANGULOS, false);
  return r.reporteId!;
}

describe('creación', () => {
  it('crea una instantánea por ángulo, es idempotente y enlaza el reporte inicial aceptado', async () => {
    const a = await repo.crearReporte(SERV, ANGULOS, true);
    const b = await repo.crearReporte(SERV, ANGULOS, true);
    expect(a).toMatchObject({ creado: true, sinComparacion: false });
    expect(b).toEqual({ reporteId: a.reporteId, creado: false, sinComparacion: false });
    const angulos = await repo.listarAngulos(a.reporteId!);
    expect(angulos).toHaveLength(4);
    expect(angulos.filter((x) => x.estadoIa === 'pendiente')).toHaveLength(2);
    expect(angulos.find((x) => x.resultado === 'no_comparable')).toMatchObject({ excepcionMotivo: 'acceso_bloqueado', fotoFinalId: null, estadoIa: 'no_aplica' });
    expect(angulos.find((x) => x.resultado === 'sin_base_inicial')).toMatchObject({ fotoInicialId: null });
    expect(await repo.obtenerReporte(a.reporteId!)).toMatchObject({ estado: 'generando', generadoPor: 'ia', sinBasePreexistentes: false });
  });

  it('con la IA apagada nace borrador_manual / ia_apagada', async () => {
    const id = await crearManual();
    expect(await repo.obtenerReporte(id)).toMatchObject({ estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'ia_apagada' });
  });

  it('sin reporte inicial aceptado queda con la advertencia', async () => {
    repo.sembrar(semilla({ id: 'sin-base', hallazgosIniciales: [], reporteInicialAceptado: false }));
    const r = await repo.crearReporte('sin-base', ANGULOS, false);
    expect(await repo.obtenerReporte(r.reporteId!)).toMatchObject({ sinBasePreexistentes: true, reporteInicialId: null });
  });

  it('sin final cerrada, o sin ángulos, es «sin comparación» y no crea nada', async () => {
    repo.sembrar(semilla({ id: 'sin-final', finalCerrada: false }));
    repo.sembrar(semilla({ id: 'sin-angulos', angulos: [] }));
    for (const id of ['sin-final', 'sin-angulos']) {
      expect(await repo.crearReporte(id, ANGULOS, true)).toEqual({ reporteId: null, creado: false, sinComparacion: true });
      expect(await repo.obtenerReporteDeServicio(id)).toBeNull();
    }
  });

  it('fuera de en_camino_regreso o con un servicio inexistente falla como la base', async () => {
    repo.sembrar(semilla({ id: 'lavado', estado: 'lavado_terminado' }));
    expect(await codigo(() => repo.crearReporte('lavado', ANGULOS, true))).toBe('ESTADO_SERVICIO_INVALIDO');
    expect(await codigo(() => repo.crearReporte('no-existe', ANGULOS, true))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('lista los servicios pendientes (en camino de regreso, final cerrada, sin reporte)', async () => {
    repo.sembrar(semilla({ id: 'otro' }));
    expect(await repo.pendientesDeCreacion(10)).toHaveLength(2);
    await repo.crearReporte(SERV, ANGULOS, false);
    expect((await repo.pendientesDeCreacion(10)).map((p) => p.servicioId)).toEqual(['otro']);
    expect(await repo.pendientesDeCreacion(0)).toEqual([]);
  });
});

describe('análisis', () => {
  it('reclama una vez, respeta el vencimiento y pasa a manual al agotar los intentos', async () => {
    const id = (await repo.crearReporte(SERV, ANGULOS, true)).reporteId!;
    expect(await repo.reclamarReporte(id, 2, 300)).toEqual({ reclamado: true, intentos: 1 });
    expect(await repo.reclamarReporte(id, 2, 300)).toEqual({ reclamado: false, estado: 'generando' });
    await repo.liberarReclamo(id);
    expect(await repo.reclamarReporte(id, 2, 300)).toEqual({ reclamado: true, intentos: 2 });
    await repo.liberarReclamo(id);
    expect(await repo.reclamarReporte(id, 2, 300)).toEqual({ reclamado: false, estado: 'borrador_manual' });
    expect(await repo.obtenerReporte(id)).toMatchObject({ generadoPor: 'manual', motivoManual: 'fallo_proveedor' });
  });

  it('registra un ángulo (idempotente), rechaza los no comparables y suma el consumo', async () => {
    const id = (await repo.crearReporte(SERV, ANGULOS, true)).reporteId!;
    const dif = [{ tipo: 'rayon' as const, confianza: 0.8, descripcion: 'x' }];
    expect(await repo.registrarAngulo(id, ANGULOS[0]!, dif, { llamadas: 1, tokens: 100 }, 'h')).toEqual({ repetido: false });
    expect(await repo.registrarAngulo(id, ANGULOS[0]!, dif, { llamadas: 1, tokens: 100 }, 'h')).toEqual({ repetido: true });
    expect(await repo.listarDiferencias(id)).toHaveLength(1);
    expect(await codigo(() => repo.registrarAngulo(id, ANGULOS[2]!, [], { llamadas: 1, tokens: 1 }, 'h'))).toBe('ANGULO_NO_CORRESPONDE');
    expect(await codigo(() => repo.registrarAngulo(id, ANGULOS[3]!, [], { llamadas: 1, tokens: 1 }, 'h'))).toBe('ANGULO_NO_CORRESPONDE');
    await repo.sumarConsumo(id, { llamadas: 1, tokens: 50 });
    expect(await repo.obtenerReporte(id)).toMatchObject({ llamadas: 2, tokens: 150 });
  });

  it('termina parcial (un ángulo fallido) con el porcentaje crudo, y es idempotente', async () => {
    const id = (await repo.crearReporte(SERV, ANGULOS, true)).reporteId!;
    await repo.registrarAngulo(id, ANGULOS[0]!, [{ tipo: 'golpe', confianza: 0.5, descripcion: null }], { llamadas: 1, tokens: 1 }, 'h');
    await repo.fallarAngulo(id, ANGULOS[1]!, { llamadas: 1, tokens: 1 });
    const r = await repo.terminarAnalisis(id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v', motivoManual: null });
    expect(r).toEqual({ estado: 'borrador_ia', repetida: false });
    expect(await repo.obtenerReporte(id)).toMatchObject({ analisisParcial: true, porcentajeIa: 50, proveedor: 'p' });
    expect(await repo.terminarAnalisis(id, { proveedor: 'otro', modelo: 'm', versionPrompt: 'v', motivoManual: null })).toEqual({ estado: 'borrador_ia', repetida: true });
    expect(await codigo(() => repo.sumarConsumo(id, { llamadas: 1, tokens: 1 }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('sin ningún ángulo analizado termina en manual', async () => {
    const id = (await repo.crearReporte(SERV, ANGULOS, true)).reporteId!;
    expect(await repo.terminarAnalisis(id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v', motivoManual: null })).toEqual({ estado: 'borrador_manual', repetida: false });
    expect(await repo.obtenerReporte(id)).toMatchObject({ motivoManual: 'fallo_proveedor', generadoPor: 'manual' });
  });
});

describe('auditoría y confirmación', () => {
  async function conIa() {
    const id = (await repo.crearReporte(SERV, ANGULOS, true)).reporteId!;
    await repo.registrarAngulo(id, ANGULOS[0]!, [{ tipo: 'rayon', confianza: 0.8, descripcion: 'x' }, { tipo: 'golpe', confianza: 0.3, descripcion: 'y' }], { llamadas: 1, tokens: 1 }, 'h');
    await repo.registrarAngulo(id, ANGULOS[1]!, [], { llamadas: 1, tokens: 1 }, 'h');
    await repo.terminarAnalisis(id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v', motivoManual: null });
    const d = await repo.listarDiferencias(id);
    return { id, rayon: d.find((x) => x.tipoIa === 'rayon')!, golpe: d.find((x) => x.tipoIa === 'golpe')! };
  }

  it('confirma enlazando un preexistente y conserva lo que dijo la IA', async () => {
    const { rayon } = await conIa();
    expect(await repo.auditarDiferencia(rayon.id, COND, 'confirmar', { hallazgoInicialId: 'h-1' })).toEqual({ estado: 'confirmada', categoria: 'preexistente', marca: 'con_diferencias' });
    const d = (await repo.listarDiferencias(rayon.reporteId)).find((x) => x.id === rayon.id)!;
    expect(d).toMatchObject({ tipoIa: 'rayon', confianza: 0.8, tipoFinal: 'rayon', hallazgoInicialId: 'h-1' });
  });

  it('corrige el tipo, descarta y reabre', async () => {
    const { golpe } = await conIa();
    expect(await repo.auditarDiferencia(golpe.id, COND, 'corregir', { tipoFinal: 'alteracion_pintura' })).toMatchObject({ estado: 'corregida', categoria: 'alteracion_pintura' });
    expect(await repo.auditarDiferencia(golpe.id, COND, 'descartar', {})).toMatchObject({ estado: 'descartada', categoria: null, marca: 'pendiente' });
    expect(await repo.auditarDiferencia(golpe.id, COND, 'reabrir', {})).toMatchObject({ estado: 'propuesta', categoria: null });
  });

  it('un enlace a un hallazgo de otro ángulo, inexistente o sin reporte aceptado se rechaza', async () => {
    const { golpe, id } = await conIa();
    expect(await codigo(() => repo.auditarDiferencia(golpe.id, COND, 'confirmar', { hallazgoInicialId: 'no-existe' }))).toBe('ANGULO_NO_CORRESPONDE');
    expect(await codigo(() => repo.agregarDiferencia(id, ANGULOS[1]!, COND, { tipo: 'rayon', hallazgoInicialId: 'h-1' }))).toBe('ANGULO_NO_CORRESPONDE');
  });

  it('un usuario ajeno, nulo o el cliente se tratan como «no existe»', async () => {
    const { golpe, id } = await conIa();
    for (const u of [OTRO, 'usuario-cliente-de-serv-1']) {
      expect(await codigo(() => repo.auditarDiferencia(golpe.id, u, 'descartar', {}))).toBe('REPORTE_NO_ENCONTRADO');
      expect(await codigo(() => repo.marcarAngulo(id, ANGULOS[1]!, u, 'igual'))).toBe('REPORTE_NO_ENCONTRADO');
      expect(await codigo(() => repo.confirmarReporte(id, u))).toBe('REPORTE_NO_ENCONTRADO');
    }
    expect(await codigo(() => repo.auditarDiferencia('no-existe', COND, 'descartar', {}))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('agrega a mano solo en ángulos comparables y marca el ángulo «con diferencias»', async () => {
    const { id } = await conIa();
    const r = await repo.agregarDiferencia(id, ANGULOS[1]!, COND, { tipo: 'abolladura', comentario: ' nuevo ' });
    expect(r.categoria).toBe('dano_nuevo');
    expect((await repo.listarAngulos(id)).find((a) => a.angulo === ANGULOS[1])!.marca).toBe('con_diferencias');
    expect((await repo.listarDiferencias(id)).find((d) => d.id === r.id)).toMatchObject({ origen: 'conductor', estado: 'agregada_a_mano', comentarioConductor: 'nuevo' });
    expect(await codigo(() => repo.agregarDiferencia(id, ANGULOS[2]!, COND, { tipo: 'rayon' }))).toBe('ANGULO_NO_CORRESPONDE');
  });

  it('marca «igual» solo sin diferencias, y no se quita «con diferencias» a mano', async () => {
    const { id, rayon } = await conIa();
    expect(await codigo(() => repo.marcarAngulo(id, ANGULOS[0]!, COND, 'igual'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await repo.marcarAngulo(id, ANGULOS[1]!, COND, 'igual')).toEqual({ marca: 'igual', repetida: false });
    expect(await repo.marcarAngulo(id, ANGULOS[1]!, COND, 'igual')).toEqual({ marca: 'igual', repetida: true });
    await repo.auditarDiferencia(rayon.id, COND, 'confirmar', {});
    expect(await codigo(() => repo.marcarAngulo(id, ANGULOS[0]!, COND, 'pendiente'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('no confirma con pendientes (lista qué falta) y, resuelto todo, calcula el porcentaje', async () => {
    const { id, rayon, golpe } = await conIa();
    try {
      await repo.confirmarReporte(id, COND);
      expect.fail('debía fallar');
    } catch (e) {
      expect((e as ErrorComparativo).getResponse()).toMatchObject({ code: 'QUEDAN_SIN_AUDITAR', propuestas: 2, angulosSinMarca: [ANGULOS[0], ANGULOS[1]].sort() });
    }
    await repo.auditarDiferencia(rayon.id, COND, 'confirmar', { hallazgoInicialId: 'h-1' });
    await repo.auditarDiferencia(golpe.id, COND, 'descartar', {});
    expect(await repo.marcarAngulosSinDiferencias(id, COND)).toEqual({ marcados: 1 });
    const r = await repo.confirmarReporte(id, COND);
    // El único cambio vigente es preexistente: no resta. 2 comparables, 0 con cambios.
    expect(r).toEqual({ repetida: false, porcentaje: 100, exigidos: 3, comparables: 2, conCambios: 0 });
    expect(await repo.confirmarReporte(id, COND)).toEqual({ repetida: true, porcentaje: 100 });
    expect(await repo.obtenerReporte(id)).toMatchObject({ estado: 'confirmado_conductor', angulosExigidos: 3, porcentajeFinal: 100 });
  });

  it('confirmado ya no admite auditoría, altas ni marcas', async () => {
    const { id, rayon, golpe } = await conIa();
    await repo.auditarDiferencia(rayon.id, COND, 'descartar', {});
    await repo.auditarDiferencia(golpe.id, COND, 'descartar', {});
    await repo.marcarAngulosSinDiferencias(id, COND);
    await repo.confirmarReporte(id, COND);
    expect(await codigo(() => repo.auditarDiferencia(rayon.id, COND, 'reabrir', {}))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigo(() => repo.agregarDiferencia(id, ANGULOS[0]!, COND, { tipo: 'rayon' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigo(() => repo.marcarAngulo(id, ANGULOS[0]!, COND, 'pendiente'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('el modo manual completo: marcar igual, agregar una diferencia y confirmar', async () => {
    const id = await crearManual();
    await repo.agregarDiferencia(id, ANGULOS[0]!, COND, { tipo: 'rayon' });
    await repo.marcarAngulo(id, ANGULOS[1]!, COND, 'igual');
    expect(await repo.confirmarReporte(id, COND)).toMatchObject({ porcentaje: 50, comparables: 2, conCambios: 1 });
  });
});

describe('lecturas', () => {
  it('sugiere los preexistentes de los ángulos comparables y entrega pares y rutas solo de lo que es del reporte', async () => {
    const id = await crearManual();
    expect(await repo.sugerirPreexistentes(id)).toEqual([{ angulo: ANGULOS[0], hallazgoId: 'h-1', tipo: 'rayon', noCoincide: false }]);
    expect(await repo.paresDelReporte(id)).toHaveLength(2);
    expect(await repo.rutaDeFotoDelReporte(id, `foto-i-${ANGULOS[0]}`)).toBe(`ruta/foto-i-${ANGULOS[0]}.jpg`);
    expect(await repo.rutaDeFotoDelReporte(id, 'foto-ajena')).toBeNull();
  });
});
