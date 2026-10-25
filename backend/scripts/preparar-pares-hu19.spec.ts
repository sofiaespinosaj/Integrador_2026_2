import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ErrorPreparacion, manifiestoBorrador, nombreDeCaso, nombresDePar, paresComparables, prepararPares, validarEntrada } from './preparar-pares-hu19.mjs';
import { leerCasos } from './comparar-pares-hu19.mjs';

// HU19 · T16. Todo con un cliente de Supabase SIMULADO: ni red, ni base, ni Storage, ni fotos reales.
const SERVICIO = '12345678-aaaa-4bbb-8ccc-1234567890ab';
const INI = 'ini-0000';
const FIN = 'fin-0000';

function adminSimulado(opciones: { inspecciones?: unknown[]; filas?: unknown[]; confirmadas?: unknown[]; errorDescarga?: boolean } = {}) {
  const descargas: string[] = [];
  const rutas = new Map<string, string>([
    ['f-i-frontal', 'ruta-secreta-1.jpg'], ['f-f-frontal', 'ruta-secreta-2.jpg'], ['f-i-capo', 'ruta-secreta-3.jpg'], ['f-f-capo', 'ruta-secreta-4.jpg'],
  ]);
  const consulta = (resultado: unknown) => {
    // Como el constructor de consultas real: se puede encadenar (eq, in) y se espera con await.
    const q = Promise.resolve(resultado) as Promise<unknown> & { eq: () => unknown; in: () => unknown };
    q.eq = () => q;
    q.in = () => q;
    return q;
  };
  return {
    descargas,
    from: (tabla: string) => ({
      select: (columnas: string) => {
        if (tabla === 'inspecciones') return consulta({ data: opciones.inspecciones ?? [{ id: INI, tipo: 'inicial', estado: 'cerrada' }, { id: FIN, tipo: 'final', estado: 'cerrada' }], error: null });
        if (columnas === 'angulo') return consulta({ data: opciones.confirmadas ?? [{ angulo: 'frontal' }, { angulo: 'capo' }, { angulo: 'frontal' }], error: null });
        return consulta({ data: [...rutas].map(([id, foto_url]) => ({ id, foto_url })), error: null });
      },
    }),
    rpc: async () => ({
      data: opciones.filas ?? [
        { angulo: 'frontal', resultado: 'comparable', foto_inicial_id: 'f-i-frontal', foto_final_id: 'f-f-frontal' },
        { angulo: 'capo', resultado: 'comparable', foto_inicial_id: 'f-i-capo', foto_final_id: 'f-f-capo' },
        { angulo: 'baul', resultado: 'sin_base_inicial', foto_inicial_id: null, foto_final_id: null },
        { angulo: 'asientos', resultado: 'no_comparable', foto_inicial_id: 'x', foto_final_id: null },
      ],
      error: null,
    }),
    storage: {
      from: () => ({
        download: async (ruta: string) => {
          descargas.push(ruta);
          return opciones.errorDescarga ? { data: null, error: { message: 'x' } } : { data: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])]), error: null };
        },
      }),
    },
  };
}

describe('entrada', () => {
  it('pide el id del servicio (UUID) y la carpeta', () => {
    expect(validarEntrada([SERVICIO.toUpperCase(), '/fuera'])).toEqual({ id: SERVICIO, carpeta: '/fuera' });
    for (const malo of [[], [SERVICIO], ['no-uuid', '/x'], [SERVICIO, '/x', 'sobra']]) expect(() => validarEntrada(malo)).toThrow(ErrorPreparacion);
  });

  it('el nombre del caso sale de los 8 primeros del id y los archivos del ángulo (lista cerrada)', () => {
    expect(nombreDeCaso(SERVICIO)).toBe('servicio-12345678');
    expect(nombresDePar('capo')).toEqual({ inicial: 'capo_A.jpg', final: 'capo_B.jpg' });
    for (const malo of ['../x', 'Capo', '', 5, null]) expect(() => nombresDePar(malo)).toThrow(ErrorPreparacion);
  });

  it('solo bajan los ángulos comparables con las dos fotos', () => {
    expect(paresComparables([
      { angulo: 'a', resultado: 'comparable', foto_inicial_id: 'i', foto_final_id: 'f' },
      { angulo: 'b', resultado: 'comparable', foto_inicial_id: 'i', foto_final_id: null },
      { angulo: 'c', resultado: 'no_comparable', foto_inicial_id: 'i', foto_final_id: null },
      { angulo: 'd', resultado: 'sin_base_inicial', foto_inicial_id: null, foto_final_id: null },
    ]).map((f) => f.angulo)).toEqual(['a']);
    expect(paresComparables(null)).toEqual([]);
  });

  it('el verdad.json borrador lista todos los pares sin diferencias ni etiquetas', () => {
    expect(manifiestoBorrador(['frontal'])).toEqual({ pares: [{ angulo: 'frontal', inicial: 'frontal_A.jpg', final: 'frontal_B.jpg', diferencias: [], etiquetas: [] }] });
  });
});

describe('preparar los pares', () => {
  it('descarga los pares comparables, escribe solo dentro de la carpeta del caso y deja un manifiesto que el guion de calibración acepta', async () => {
    const escritos = new Map<string, Buffer | string>();
    const admin = adminSimulado();
    const r = await prepararPares({ admin, servicioId: SERVICIO, destino: '/salida', escribir: (ruta, datos) => escritos.set(ruta.replace(/\\/g, '/'), datos), existe: () => false, crear: vi.fn() });
    expect(r.pares).toBe(2);
    expect([...escritos.keys()].sort()).toEqual([
      '/salida/servicio-12345678/capo_A.jpg', '/salida/servicio-12345678/capo_B.jpg',
      '/salida/servicio-12345678/frontal_A.jpg', '/salida/servicio-12345678/frontal_B.jpg',
      '/salida/servicio-12345678/verdad.json',
    ]);
    expect(admin.descargas).toHaveLength(4);
    for (const nombre of escritos.keys()) expect(nombre).not.toContain('ruta-secreta');
  });

  it('el resultado en disco es una carpeta que comparar-pares-hu19 lee sin errores', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const destino = mkdtempSync(join(tmpdir(), 'hu19-prep-'));
    try {
      await prepararPares({ admin: adminSimulado(), servicioId: SERVICIO, destino });
      const casos = leerCasos(destino);
      expect(casos).toHaveLength(1);
      expect(casos[0]!.pares.map((p) => p.angulo)).toEqual(['frontal', 'capo']);
    } finally {
      rmSync(destino, { recursive: true, force: true });
    }
  });

  it('exige las dos inspecciones cerradas', async () => {
    for (const inspecciones of [[], [{ id: INI, tipo: 'inicial', estado: 'cerrada' }], [{ id: FIN, tipo: 'final', estado: 'cerrada' }]]) {
      await expect(prepararPares({ admin: adminSimulado({ inspecciones }), servicioId: SERVICIO, destino: '/s', escribir: vi.fn(), existe: () => false, crear: vi.fn() })).rejects.toThrow(/CERRADAS/);
    }
  });

  it('sin ángulos comparables no escribe nada', async () => {
    const escribir = vi.fn();
    const filas = [{ angulo: 'baul', resultado: 'sin_base_inicial', foto_inicial_id: null, foto_final_id: null }];
    await expect(prepararPares({ admin: adminSimulado({ filas }), servicioId: SERVICIO, destino: '/s', escribir, existe: () => false, crear: vi.fn() })).rejects.toThrow(/comparables/);
    expect(escribir).not.toHaveBeenCalled();
  });

  it('se niega a sobrescribir y los errores no filtran detalles ni rutas', async () => {
    const escribir = vi.fn();
    await expect(prepararPares({ admin: adminSimulado(), servicioId: SERVICIO, destino: '/s', escribir, existe: () => true, crear: vi.fn() })).rejects.toThrow(/no se sobrescribe/);
    expect(escribir).not.toHaveBeenCalled();
    const error = await prepararPares({ admin: adminSimulado({ errorDescarga: true }), servicioId: SERVICIO, destino: '/s', escribir: vi.fn(), existe: () => false, crear: vi.fn() }).catch((e: Error) => e);
    expect((error as Error).message).not.toContain('ruta-secreta');
  });
});

describe('el guion solo lee', () => {
  const codigo = readFileSync(resolve(import.meta.dirname, 'preparar-pares-hu19.mjs'), 'utf8').replace(/\/\/.*$/gm, '');

  it('no escribe en la base ni en Storage', () => {
    expect(codigo).not.toMatch(/\.(insert|update|upsert|delete)\s*\(|\.upload\s*\(|\.remove\s*\(/);
  });

  it('no imprime rutas de Storage ni la llave', () => {
    const impresiones = codigo.split('\n').filter((l) => /console\.(log|error)/.test(l)).join('\n');
    expect(impresiones).not.toMatch(/SERVICE_ROLE|foto_url|ruta\b/);
  });
});
