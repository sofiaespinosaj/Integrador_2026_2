import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { ROTULO_DEMOSTRACION, aResumen, fechaDelPie, rotuloDe, textoPie } from './domain/resumen';
import { obtenerConductorAsignado } from './infrastructure/fotoPerfilApi';

vi.mock('@/core/api/client', () => ({ api: { get: vi.fn(), put: vi.fn(), delete: vi.fn() }, mensajeDeError: () => 'x' }));
const mocked = (f: unknown) => f as ReturnType<typeof vi.fn>;
beforeEach(() => vi.clearAllMocks());

// HU44 · T-23 y T-24 · RF-08, RF-09. La app pinta lo que llega del servidor: no tiene los textos del resumen. Estos datos de prueba son
// DISTINTOS a propósito de los de la implementación simulada.
const RESUMEN = {
  items: [
    { fuente: 'runt', etiqueta: 'Etiqueta A', valor: 'Valor A' },
    { fuente: 'simit', etiqueta: 'Etiqueta B', valor: 'Valor B' },
  ],
  pie: 'Pie de prueba',
  verificadoAl: null,
  simulado: false,
};

describe('aResumen (validación de lo que llega del servidor)', () => {
  it('acepta un resumen bien formado y lo copia tal cual', () => {
    expect(aResumen(RESUMEN)).toEqual(RESUMEN);
  });
  it('simulado es true SOLO si el servidor manda exactamente true', () => {
    expect(aResumen({ ...RESUMEN, simulado: true })?.simulado).toBe(true);
    for (const v of ['true', 1, null, undefined, 'sí']) expect(aResumen({ ...RESUMEN, simulado: v })?.simulado).toBe(false);
  });
  it.each([
    ['null', null],
    ['indefinido', undefined],
    ['texto', 'resumen'],
    ['sin items', { pie: 'x' }],
    ['items vacíos', { items: [], pie: 'x' }],
    ['items que no son lista', { items: 'a', pie: 'x' }],
    ['sin pie', { items: RESUMEN.items }],
    ['pie que no es texto', { items: RESUMEN.items, pie: 4 }],
    ['ítem sin etiqueta', { items: [{ valor: 'v' }], pie: 'x' }],
    ['ítem sin valor', { items: [{ etiqueta: 'e' }], pie: 'x' }],
    ['ítem con etiqueta vacía', { items: [{ etiqueta: '', valor: 'v' }], pie: 'x' }],
    ['ítem que no es objeto', { items: ['a'], pie: 'x' }],
  ])('si llega mal formado (%s) → null: nunca se pinta algo a medias', (_n, datos) => {
    expect(aResumen(datos)).toBeNull();
  });
  it('un ítem malo invalida todo el resumen (no se muestra una parte)', () => {
    expect(aResumen({ items: [...RESUMEN.items, { etiqueta: 'sin valor' }], pie: 'x' })).toBeNull();
  });
});

describe('pie y fecha de aprobación (RF-08.3)', () => {
  it('sin fecha: solo el pie que manda el servidor', () => {
    expect(textoPie({ pie: 'Pie de prueba', verificadoAl: null })).toBe('Pie de prueba');
  });
  it('con fecha: «pie · d mes año», sin depender de la zona horaria del teléfono', () => {
    expect(textoPie({ pie: 'Pie de prueba', verificadoAl: '2026-10-12T03:30:00.000Z' })).toBe('Pie de prueba · 12 oct 2026');
    expect(fechaDelPie('2026-01-05T23:59:59-05:00')).toBe('5 ene 2026');
    expect(fechaDelPie('2026-12-31')).toBe('31 dic 2026');
  });
  it.each([[null], [undefined], [''], ['no es fecha'], ['2026-13-01'], ['2026-00-10'], ['2026-05-32'], ['12/10/2026']])('una fecha no válida (%s) → sin fecha', (v) => {
    expect(fechaDelPie(v as string | null)).toBe('');
    expect(textoPie({ pie: 'P', verificadoAl: v as string | null })).toBe('P');
  });
});

describe('rótulo «Información de demostración» (Q-07, RF-08.6)', () => {
  it('solo aparece cuando el servidor dice simulado: true', () => {
    expect(rotuloDe({ simulado: true })).toBe(ROTULO_DEMOSTRACION);
    expect(rotuloDe({ simulado: false })).toBeNull();
    expect(ROTULO_DEMOSTRACION).toBe('Información de demostración');
  });
});

describe('obtenerConductorAsignado trae el resumen del servidor', () => {
  const base = { conductor: { nombre: 'A', apellido: 'B', nombreCompleto: 'A B', fotoUrl: null } };
  it('con resumen válido lo entrega; sin él (null o ausente) entrega null', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: { ...base, resumenRegulatorio: RESUMEN } });
    expect((await obtenerConductorAsignado('s'))?.resumen).toEqual(RESUMEN);
    mocked(api.get).mockResolvedValueOnce({ data: { ...base, resumenRegulatorio: null } });
    expect((await obtenerConductorAsignado('s'))?.resumen).toBeNull();
    mocked(api.get).mockResolvedValueOnce({ data: base });
    expect((await obtenerConductorAsignado('s'))?.resumen).toBeNull();
  });
  it('un resumen mal formado no tumba al conductor: se muestra sin resumen', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: { ...base, resumenRegulatorio: { items: 'x' } } });
    const r = await obtenerConductorAsignado('s');
    expect(r?.nombreCompleto).toBe('A B');
    expect(r?.resumen).toBeNull();
  });
  it('un 404 sigue siendo null', async () => {
    const e = new AxiosError('x');
    e.response = { status: 404, data: {}, headers: {}, statusText: '', config: {} as never };
    mocked(api.get).mockRejectedValueOnce(e);
    expect(await obtenerConductorAsignado('s')).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------- contratos de fuente (T-23, T-24)
const SRC = resolve(__dirname, '..', '..');
function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}
const produccion = archivos(SRC).filter((f) => /[.]tsx?$/.test(f) && !/[.](test|spec)[.]tsx?$/.test(f));
const sinComentarios = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('contratos de fuente: la app NO contiene los textos del resumen (RF-09.2)', () => {
  it('ningún archivo de la app (fuera de las pruebas) trae los textos del resumen simulado', () => {
    expect(produccion.length).toBeGreaterThan(100);
    for (const f of produccion) {
      expect(sinComentarios(readFileSync(f, 'utf8')), f).not.toMatch(/Antecedentes judiciales|Licencia vigente|0 multas|Verificado al aprobar/);
    }
  });

  it('el rótulo de demostración vive en un solo archivo de la app y se pinta solo desde rotuloDe()', () => {
    const conRotulo = produccion.filter((f) => sinComentarios(readFileSync(f, 'utf8')).includes('Información de demostración'));
    expect(conRotulo.map((f) => f.replace(/\\/g, '/').split('/src/')[1])).toEqual(['features/perfil-foto/domain/resumen.ts']);
    const componente = sinComentarios(readFileSync(join(SRC, 'features', 'perfil-foto', 'presentation', 'ResumenRegulatorio.tsx'), 'utf8'));
    expect(componente).toContain('rotuloDe(resumen)');
    expect(componente).toMatch(/rotulo \? \(/);
  });

  it('el componente del resumen pinta items y pie tal como llegan y usa tokens de tema (sin colores sueltos)', () => {
    const c = sinComentarios(readFileSync(join(SRC, 'features', 'perfil-foto', 'presentation', 'ResumenRegulatorio.tsx'), 'utf8'));
    expect(c).toContain('resumen.items.map');
    expect(c).toContain('textoPie(resumen)');
    expect(c).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('la ventana del conductor muestra el resumen solo si llega (sin hueco ni texto cuando no)', () => {
    const m = sinComentarios(readFileSync(join(SRC, 'features', 'perfil-foto', 'presentation', 'ModalConductor.tsx'), 'utf8'));
    expect(m).toMatch(/\{resumen \? <ResumenRegulatorio resumen=\{resumen\} \/> : null\}/);
    const mapa = readFileSync(join(SRC, 'features', 'servicios', 'presentation', 'MapaSeguimientoCliente.tsx'), 'utf8');
    expect(mapa).toContain('resumen={conductorAsignado.datos?.resumen ?? null}');
  });
});

