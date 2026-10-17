import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { estaDentroDe, esperadoPorNombre, reducirRGBA, resumirNitidez } from './calibrar-hu13.mjs';

const raiz = resolve('/repo/proyecto');

describe('estaDentroDe', () => {
  it('detecta la propia raíz y lo que cuelga de ella', () => {
    expect(estaDentroDe(raiz, raiz)).toBe(true);
    expect(estaDentroDe(join(raiz, 'backend', 'fotos'), raiz)).toBe(true);
  });
  it('lo que está fuera, o solo comparte prefijo, no cuenta como dentro', () => {
    expect(estaDentroDe(resolve('/repo/otro'), raiz)).toBe(false);
    expect(estaDentroDe(resolve('/repo/proyecto-fotos'), raiz)).toBe(false);
    expect(estaDentroDe(resolve('/repo'), raiz)).toBe(false);
  });
});

describe('esperadoPorNombre', () => {
  it('lee el prefijo buena/mala sin distinguir mayúsculas', () => {
    expect(esperadoPorNombre('buena_frente.jpg')).toBe('buena');
    expect(esperadoPorNombre('MALA-borrosa.JPG')).toBe('mala');
    expect(esperadoPorNombre('IMG_0001.jpg')).toBeNull();
    expect(esperadoPorNombre(undefined)).toBeNull();
  });
});

describe('reducirRGBA', () => {
  const imagen = (w: number, h: number, v: number) => new Uint8Array(w * h * 4).fill(v);
  it('no toca una imagen que ya cabe', () => {
    const datos = imagen(100, 50, 7);
    const r = reducirRGBA(datos, 100, 50, 200);
    expect(r.datos).toBe(datos);
    expect([r.ancho, r.alto]).toEqual([100, 50]);
  });
  it('reduce conservando la proporción y promedia los bloques', () => {
    const w = 400, h = 200;
    const datos = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { datos[i * 4] = i % 2 ? 0 : 200; datos[i * 4 + 3] = 255; }
    const r = reducirRGBA(datos, w, h, 100);
    expect([r.ancho, r.alto]).toEqual([100, 50]);
    expect(Math.abs((r.datos[0] as number) - 100)).toBeLessThanOrEqual(1);
    expect(r.datos[3]).toBe(255);
  });
});

describe('resumirNitidez', () => {
  it('propone la media geométrica solo si las buenas quedan por encima de las malas', () => {
    const r = resumirNitidez([
      { esperado: 'buena', nitidez: 120 },
      { esperado: 'buena', nitidez: 90 },
      { esperado: 'mala', nitidez: 30 },
      { esperado: 'mala', nitidez: 50 },
      { esperado: null, nitidez: 5 },
    ]);
    expect(r).toMatchObject({ buenas: 2, malas: 2, minBuenas: 90, maxMalas: 50, separables: true, sugerido: 67 });
  });
  it('si se traslapan o faltan grupos no sugiere nada', () => {
    expect(resumirNitidez([{ esperado: 'buena', nitidez: 40 }, { esperado: 'mala', nitidez: 60 }]).separables).toBe(false);
    expect(resumirNitidez([{ esperado: 'buena', nitidez: 40 }]).sugerido).toBeNull();
  });
});

describe('calibrar-calidad-hu13.mjs (contrato del script)', () => {
  const codigo = readFileSync(join(__dirname, 'calibrar-calidad-hu13.mjs'), 'utf8');
  it('solo lee: no escribe archivos, no usa red ni la base', () => {
    expect(codigo).not.toMatch(/writeFile|appendFile|copyFile|rename|unlink|rm\(|mkdir|createWriteStream/);
    expect(codigo).not.toMatch(/fetch\(|supabase|process\.env|axios/i);
  });
  it('se niega a leer una carpeta dentro del repositorio', () => {
    expect(codigo).toContain('estaDentroDe');
  });
});
