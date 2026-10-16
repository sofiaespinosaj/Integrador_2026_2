import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esRutaOpaca, objetosHuerfanos } from './huerfanos-hu13.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

describe('esRutaOpaca', () => {
  it('acepta uuid/uuid.jpg y rechaza todo lo demás', () => {
    expect(esRutaOpaca(`${A}/${B}.jpg`)).toBe(true);
    expect(esRutaOpaca(`${A.toUpperCase()}/${B}.JPG`)).toBe(true);
    for (const mala of ['', 'ABC123/foto.jpg', `${A}/${B}.png`, `${A}/${B}.jpg/x`, `../${A}/${B}.jpg`, `${A}//${B}.jpg`, null, undefined, 3]) {
      expect(esRutaOpaca(mala as never)).toBe(false);
    }
  });
});

describe('objetosHuerfanos', () => {
  it('un objeto sin fila es huérfano; uno con fila no', () => {
    const r = objetosHuerfanos([`${A}/${B}.jpg`, `${A}/${C}.jpg`], [`${A}/${B}.jpg`]);
    expect(r.huerfanos).toEqual([`${A}/${C}.jpg`]);
    expect(r.ignorados).toEqual([]);
  });

  it('sin objetos o con todas las filas presentes no hay huérfanos', () => {
    expect(objetosHuerfanos([], [`${A}/${B}.jpg`]).huerfanos).toEqual([]);
    expect(objetosHuerfanos([`${A}/${B}.jpg`], [`${A}/${B}.jpg`]).huerfanos).toEqual([]);
  });

  it('con ninguna fila, todo objeto de forma opaca es huérfano', () => {
    expect(objetosHuerfanos([`${A}/${B}.jpg`], []).huerfanos).toEqual([`${A}/${B}.jpg`]);
  });

  it('compara sin distinguir mayúsculas', () => {
    expect(objetosHuerfanos([`${A}/${B}.jpg`], [`${A.toUpperCase()}/${B}.jpg`]).huerfanos).toEqual([]);
  });

  it('lo que no tiene la forma opaca NUNCA es huérfano: se ignora (no se borra)', () => {
    const r = objetosHuerfanos(['otra-cosa.jpg', `${A}/frente.jpg`, `${A}/${B}.jpg`], []);
    expect(r.huerfanos).toEqual([`${A}/${B}.jpg`]);
    expect(r.ignorados).toEqual(['otra-cosa.jpg', `${A}/frente.jpg`]);
  });

  it('no modifica las listas de entrada', () => {
    const objetos = [`${A}/${B}.jpg`];
    const filas = [`${A}/${C}.jpg`];
    objetosHuerfanos(objetos, filas);
    expect(objetos).toEqual([`${A}/${B}.jpg`]);
    expect(filas).toEqual([`${A}/${C}.jpg`]);
  });
});

describe('el script limpiar-huerfanos-hu13.mjs (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'limpiar-huerfanos-hu13.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('por defecto solo LISTA; borra únicamente con --confirmo', () => {
    expect(sinComentarios).toContain("includes('--confirmo')");
    const iBorrar = sinComentarios.indexOf('.remove(');
    expect(iBorrar).toBeGreaterThan(-1);
    expect(sinComentarios.slice(0, iBorrar)).toMatch(/if \(!CONFIRMADO\)[\s\S]*process\.exit/);
  });

  it('solo borra lo que objetosHuerfanos() declaró huérfano, nunca el bucket entero', () => {
    expect(sinComentarios).toContain('objetosHuerfanos(');
    expect(sinComentarios).not.toMatch(/emptyBucket|deleteBucket|createBucket/);
    expect(sinComentarios).toMatch(/\.remove\(\s*lote\s*\)|\.remove\(\s*huerfanos/);
  });

  it('solo admite --confirmo como argumento y no imprime rutas ni claves', () => {
    expect(sinComentarios).toContain('Argumento no permitido');
    expect(sinComentarios).not.toMatch(/console\.log\([^)]*(SERVICE_ROLE|ruta\b|\$\{r\})/);
  });
});
