import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ErrorDescarga, manifiestoBorrador, nombresDeArchivo, validarEntrada } from './descargar-fotos-inspeccion-hu15.mjs';

// HU15 · T29/T30. Reglas del script que baja las fotos de UNA inspección a una carpeta fuera del repo. Sin red ni base: solo las funciones puras y el
// contrato de la fuente (de solo lectura, sin imprimir rutas ni llaves).
const ID = '44444444-4444-4444-8444-444444444444';

describe('validarEntrada', () => {
  it('un UUID y una carpeta → pasa (el id se pone en minúsculas)', () => {
    expect(validarEntrada([ID.toUpperCase(), 'C:\\Carros IA\\app-01'])).toEqual({ id: ID, carpeta: 'C:\\Carros IA\\app-01' });
  });

  it.each([[[]], [[ID]], [[ID, 'a', 'b']], [['no-es-uuid', 'carpeta']], [['', 'carpeta']], [[`${ID}x`, 'carpeta']]])('argumentos inválidos %j → ErrorDescarga', (argv) => {
    expect(() => validarEntrada(argv as string[])).toThrow(ErrorDescarga);
  });
});

describe('nombresDeArchivo: salen del ángulo, nunca de la ruta del objeto', () => {
  it('un ángulo válido da <angulo>.jpg y los repetidos llevan sufijo', () => {
    expect(nombresDeArchivo(['frontal', 'capo', 'frontal', 'frontal'])).toEqual(['frontal.jpg', 'capo.jpg', 'frontal-2.jpg', 'frontal-3.jpg']);
  });

  it('un ángulo raro (rutas, mayúsculas, vacío, no texto) cae en «foto» y nunca escapa de la carpeta', () => {
    const r = nombresDeArchivo(['../../etc/passwd', 'A B', '', null, 5, 'frontal']);
    expect(r).toEqual(['foto.jpg', 'foto-2.jpg', 'foto-3.jpg', 'foto-4.jpg', 'foto-5.jpg', 'frontal.jpg']);
    for (const n of r) expect(n).toMatch(/^[a-z_]+(-\d+)?\.jpg$/);
  });
});

describe('manifiestoBorrador', () => {
  it('es un borrador SIN daños (dano: false) con una entrada por foto, que hay que corregir a mano', () => {
    const m = manifiestoBorrador(['capo', 'raro/ruta'], ['capo.jpg', 'foto.jpg']);
    expect(m).toEqual({
      dano: false,
      fotos: [
        { archivo: 'capo.jpg', angulo: 'capo', danos: [] },
        { archivo: 'foto.jpg', angulo: 'frontal', danos: [] },
      ],
    });
  });
});

describe('el script respeta las reglas (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'descargar-fotos-inspeccion-hu15.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('solo LEE de la base y de Storage: ningún insert, update, delete, upload ni rpc', () => {
    expect(sinComentarios).not.toMatch(/\.(insert|update|delete|upsert|upload|remove|rpc)\(/);
    expect(sinComentarios).toContain('.download(');
  });

  it('se niega a escribir dentro del repo ANTES de tocar la red', () => {
    expect(sinComentarios.indexOf('rechazarCarpetaDelRepo(')).toBeGreaterThan(-1);
    expect(sinComentarios.indexOf('rechazarCarpetaDelRepo(')).toBeLessThan(sinComentarios.indexOf('createClient('));
  });

  it('no sobrescribe archivos y no imprime rutas de Storage, la llave ni respuestas', () => {
    expect(sinComentarios).toContain('no se sobrescribe nada');
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*(foto_url|SERVICE_ROLE|\.url\b|process\.env)/);
  });

  it('solo baja fotos CONFIRMADAS', () => {
    expect(sinComentarios).toContain(".eq('estado', 'confirmada')");
  });
});
