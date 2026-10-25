import { describe, expect, it } from 'vitest';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import { construirVista, reporteVisibleParaElRol, type RolVista } from './vista-reporte.js';

const COND = 'conductor-de-s1';
const AHORA = new Date('2026-10-23T12:00:00Z');

async function escenario(confirmar: boolean, opciones: { sinBase?: boolean; relojConfirmacion?: Date } = {}) {
  const repo = new RepositorioComparativosEnMemoria(() => opciones.relojConfirmacion ?? AHORA);
  repo.sembrar({
    id: 's1',
    angulos: [
      { angulo: 'frontal', resultado: 'comparable' }, { angulo: 'capo', resultado: 'comparable' },
      { angulo: 'tablero', resultado: 'no_comparable', excepcionMotivo: 'acceso_bloqueado' }, { angulo: 'baul', resultado: 'sin_base_inicial' },
    ],
    hallazgosIniciales: opciones.sinBase ? [] : [{ id: 'h-1', angulo: 'frontal', tipo: 'rayon', noCoincide: true }],
  });
  const id = (await repo.crearReporte('s1', ['frontal', 'capo', 'tablero', 'baul'], true)).reporteId!;
  await repo.registrarAngulo(id, 'frontal', [{ tipo: 'rayon', confianza: 0.82, descripcion: 'texto de la IA' }, { tipo: 'golpe', confianza: 0.31, descripcion: 'golpe dudoso' }], { llamadas: 1, tokens: 1 }, 'h');
  await repo.registrarAngulo(id, 'capo', [], { llamadas: 1, tokens: 1 }, 'h');
  await repo.terminarAnalisis(id, { proveedor: 'proveedor.simulado', modelo: 'modelo-x', versionPrompt: 'comparativo-v1', motivoManual: null });
  const dif = await repo.listarDiferencias(id);
  const rayon = dif.find((d) => d.tipoIa === 'rayon')!;
  const golpe = dif.find((d) => d.tipoIa === 'golpe')!;
  await repo.auditarDiferencia(rayon.id, COND, 'confirmar', { hallazgoInicialId: opciones.sinBase ? undefined : 'h-1', comentario: 'es el de antes' });
  await repo.auditarDiferencia(golpe.id, COND, 'descartar', {});
  await repo.marcarAngulosSinDiferencias(id, COND);
  if (confirmar) await repo.confirmarReporte(id, COND);
  return { repo, id };
}

async function vista(rol: RolVista, confirmar = true, opciones: Parameters<typeof escenario>[1] = {}, ahora = AHORA) {
  const { repo, id } = await escenario(confirmar, opciones);
  return construirVista({
    rol, reporte: (await repo.obtenerReporte(id))!, angulos: await repo.listarAngulos(id), diferencias: await repo.listarDiferencias(id),
    preexistentes: await repo.sugerirPreexistentes(id), ahora,
  });
}

describe('HU19 · vista del CLIENTE (RH19-41)', () => {
  it('muestra modo, porcentaje con su frase, cobertura, fotos y solo las diferencias confirmadas con su categoría', async () => {
    const v = await vista('cliente');
    expect(v).toMatchObject({ estado: 'confirmado_conductor', modo: 'ia', porcentaje: 100, porcentajeProvisional: false, angulosExigidos: 3, angulosComparables: 2 });
    expect(v.explicacionPorcentaje).toBe('De los 2 ángulos que pudimos comparar, 2 quedaron igual que cuando recibimos tu vehículo (100 %).');
    expect(v.explicacionCobertura).toContain('Se compararon 2 de 3 ángulos exigidos');
    const frontal = v.angulos.find((a) => a.angulo === 'frontal')!;
    expect(frontal.fotoInicialId).toBe('foto-i-frontal');
    expect(frontal.diferencias).toHaveLength(1);
    expect(frontal.diferencias[0]).toMatchObject({ tipo: 'rayon', tipoEtiqueta: 'Rayón', categoria: 'preexistente', categoriaEtiqueta: 'Ya estaba en el reporte inicial', comentario: 'es el de antes', clienteTeniaObservaciones: true });
  });

  it('NUNCA trae tipo de la IA, confianza, banda, descartadas, estado de IA, motivos, trazabilidad ni rutas', async () => {
    const v = await vista('cliente');
    const texto = JSON.stringify(v);
    for (const prohibido of ['tipoIa', 'confianza', 'banda', 'textoBanda', 'descripcion"', 'estadoIa', 'motivoManual', 'analisisParcial', 'porcentajeIa', 'proveedor', 'modelo', 'versionPrompt', 'llamadas', 'tokens', 'ruta', '0.82', '0.31', 'golpe', 'texto de la IA', 'preexistentesSugeridos', 'marca"']) {
      expect(texto, prohibido).not.toContain(prohibido);
    }
    for (const a of v.angulos) expect(a.diferencias.every((d) => d.categoria !== null)).toBe(true);
  });

  it('los ángulos no comparables llevan su motivo en palabras y sin fotos; los sin base, tampoco', async () => {
    const v = await vista('cliente');
    const tablero = v.angulos.find((a) => a.angulo === 'tablero')!;
    expect(tablero).toMatchObject({ resultado: 'no_comparable', motivoExcepcion: 'acceso_bloqueado', textoExcepcion: 'No se pudo acceder a esta parte del vehículo', fotoInicialId: null, fotoFinalId: null });
    expect(v.angulos.find((a) => a.angulo === 'baul')).toMatchObject({ resultado: 'sin_base_inicial', fotoInicialId: null });
  });

  it('el modo manual dice que no hubo análisis automático', async () => {
    const repo = new RepositorioComparativosEnMemoria();
    repo.sembrar({ id: 's1', angulos: [{ angulo: 'frontal', resultado: 'comparable' }] });
    const id = (await repo.crearReporte('s1', ['frontal'], false)).reporteId!;
    await repo.marcarAngulo(id, 'frontal', COND, 'igual');
    await repo.confirmarReporte(id, COND);
    const v = construirVista({ rol: 'cliente', reporte: (await repo.obtenerReporte(id))!, angulos: await repo.listarAngulos(id), diferencias: [], preexistentes: [], ahora: AHORA });
    expect(v).toMatchObject({ modo: 'manual', textoModo: 'Revisado por tu conductor, sin análisis automático' });
  });

  it('«sin respuesta» se calcula al leer (24 h desde la confirmación) y no cambia el estado', async () => {
    const hace25h = new Date(AHORA.getTime() - 25 * 3_600_000);
    const antes = await vista('cliente', true, { relojConfirmacion: new Date(AHORA.getTime() - 23 * 3_600_000) });
    const despues = await vista('cliente', true, { relojConfirmacion: hace25h });
    expect(antes.sinRespuesta).toBe(false);
    expect(despues.sinRespuesta).toBe(true);
    expect(despues.estado).toBe('confirmado_conductor');
  });

  it('sin reporte inicial aceptado trae la advertencia', async () => {
    const v = await vista('cliente', true, { sinBase: true });
    expect(v.sinBasePreexistentes).toBe(true);
    expect(v.advertencias.join(' ')).toContain('Sin base de preexistentes');
  });
});

describe('HU19 · vista del CONDUCTOR (RH19-39)', () => {
  it('ve todo lo que audita, con la confianza solo como banda, nunca el número', async () => {
    const v = await vista('conductor', false);
    const frontal = v.angulos.find((a) => a.angulo === 'frontal')!;
    expect(frontal.diferencias).toHaveLength(2);
    const rayon = frontal.diferencias.find((d) => d.tipoIa === 'rayon')!;
    expect(rayon).toMatchObject({ estado: 'confirmada', banda: 'alta', textoBanda: 'Confianza alta', descripcion: 'texto de la IA', categoria: 'preexistente' });
    expect(frontal.diferencias.find((d) => d.tipoIa === 'golpe')).toMatchObject({ estado: 'descartada', banda: 'baja' });
    const texto = JSON.stringify(v);
    expect(texto).not.toContain('0.82');
    expect(texto).not.toContain('"confianza"');
    expect(frontal.preexistentesSugeridos).toEqual([{ hallazgoId: 'h-1', tipo: 'rayon', tipoEtiqueta: 'Rayón', noCoincide: true }]);
  });

  it('mientras es borrador el porcentaje es PROVISIONAL', async () => {
    const borrador = await vista('conductor', false);
    expect(borrador).toMatchObject({ estado: 'borrador_ia', porcentajeProvisional: true, porcentaje: 100 });
    const confirmado = await vista('conductor', true);
    expect(confirmado.porcentajeProvisional).toBe(false);
  });

  it('trae el motivo del modo manual y el análisis parcial, y avisa si quedó incompleto', async () => {
    const repo = new RepositorioComparativosEnMemoria();
    repo.sembrar({ id: 's1', angulos: [{ angulo: 'frontal', resultado: 'comparable' }, { angulo: 'capo', resultado: 'comparable' }] });
    const id = (await repo.crearReporte('s1', ['frontal', 'capo'], true)).reporteId!;
    await repo.registrarAngulo(id, 'frontal', [], { llamadas: 1, tokens: 1 }, 'h');
    await repo.terminarAnalisis(id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v', motivoManual: null });
    const v = construirVista({ rol: 'conductor', reporte: (await repo.obtenerReporte(id))!, angulos: await repo.listarAngulos(id), diferencias: [], preexistentes: [], ahora: AHORA });
    expect(v).toMatchObject({ analisisParcial: true, motivoManual: null });
    expect(v.advertencias.join(' ')).toContain('incompleto');
    expect(v.angulos.find((a) => a.angulo === 'capo')!.estadoIa).toBe('fallido');
  });
});

describe('HU19 · vista del ADMINISTRADOR', () => {
  it('ve el número de la confianza junto a la banda, el porcentaje crudo de la IA y la trazabilidad', async () => {
    const v = await vista('admin');
    const rayon = v.angulos.find((a) => a.angulo === 'frontal')!.diferencias.find((d) => d.tipoIa === 'rayon')!;
    expect(rayon).toMatchObject({ confianza: 0.82, banda: 'alta' });
    expect(v).toMatchObject({ porcentajeIa: 50, proveedor: 'proveedor.simulado', modelo: 'modelo-x', versionPrompt: 'comparativo-v1', llamadas: 2, tokens: 2 });
  });

  it('muestra quién y cuándo auditó cada diferencia (autor y hora del servidor), junto al valor de la IA', async () => {
    const v = await vista('admin');
    const rayon = v.angulos.find((a) => a.angulo === 'frontal')!.diferencias.find((d) => d.tipoIa === 'rayon')!;
    expect(rayon).toMatchObject({ tipoIa: 'rayon', tipo: 'rayon', corregidoPor: COND, corregidoAt: AHORA.toISOString() });
  });

  it('una diferencia que nadie ha auditado no trae autor ni hora (null, no ausente)', async () => {
    const repo = new RepositorioComparativosEnMemoria(() => AHORA);
    repo.sembrar({ id: 's1', angulos: [{ angulo: 'frontal', resultado: 'comparable' }], hallazgosIniciales: [] });
    const id = (await repo.crearReporte('s1', ['frontal'], true)).reporteId!;
    await repo.registrarAngulo(id, 'frontal', [{ tipo: 'rayon', confianza: 0.9, descripcion: 'x' }], { llamadas: 1, tokens: 1 }, 'h');
    await repo.terminarAnalisis(id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v', motivoManual: null });
    const v = construirVista({ rol: 'admin', reporte: (await repo.obtenerReporte(id))!, angulos: await repo.listarAngulos(id), diferencias: await repo.listarDiferencias(id), preexistentes: [], ahora: AHORA });
    const d = v.angulos[0]!.diferencias[0]!;
    expect(d.corregidoPor).toBeNull();
    expect(d.corregidoAt).toBeNull();
  });

  it('el conductor y el cliente no reciben los campos de trazabilidad', async () => {
    for (const rol of ['conductor', 'cliente'] as const) {
      const v = await vista(rol);
      for (const campo of ['porcentajeIa', 'proveedor', 'modelo', 'versionPrompt', 'llamadas', 'tokens']) expect(v).not.toHaveProperty(campo);
      expect(JSON.stringify(v)).not.toMatch(/corregidoPor|corregidoAt/);
    }
  });
});

describe('HU19 · visibilidad por rol', () => {
  it('el cliente no ve generando ni borradores; desde la confirmación, sí', () => {
    for (const estado of ['generando', 'borrador_ia', 'borrador_manual'] as const) expect(reporteVisibleParaElRol('cliente', { estado })).toBe(false);
    for (const estado of ['confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin'] as const) expect(reporteVisibleParaElRol('cliente', { estado })).toBe(true);
    for (const rol of ['conductor', 'admin'] as const) expect(reporteVisibleParaElRol(rol, { estado: 'generando' })).toBe(true);
  });

  it('nunca imprime NaN, undefined ni null en los textos', async () => {
    for (const rol of ['cliente', 'conductor', 'admin'] as const) {
      const v = await vista(rol);
      for (const t of [v.textoModo, v.explicacionPorcentaje, v.explicacionCobertura, ...v.advertencias]) expect(t).not.toMatch(/NaN|undefined|null/);
    }
  });
});

describe('HU19 · T52 · enlace al reporte inicial', () => {
  it('con un reporte inicial aceptado, el cliente y el conductor saben que pueden abrirlo; sin él, no (y la advertencia lo dice)', async () => {
    for (const rol of ['cliente', 'conductor', 'admin'] as const) {
      expect((await vista(rol)).reporteInicialDisponible, rol).toBe(true);
      const sin = await vista(rol, true, { sinBase: true });
      expect(sin.reporteInicialDisponible, rol).toBe(false);
      expect(sin.sinBasePreexistentes, rol).toBe(true);
    }
  });

  it('solo es un indicador: nunca trae el id del reporte inicial', async () => {
    const texto = JSON.stringify(await vista('cliente'));
    expect(texto).not.toMatch(/reporteInicialId|reporte_inicial/);
  });
});
