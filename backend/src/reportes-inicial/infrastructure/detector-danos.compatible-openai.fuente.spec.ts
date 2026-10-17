import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// HU15 · T25 · RH15-55 — Contrato de fuente del adaptador: solo códigos en los logs, sin SDK, sin llave ni URL escritas en el código.
describe('detector-danos.compatible-openai.ts (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'detector-danos.compatible-openai.ts'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('todo lo que registra es un código DETECTOR_* (literal o con http=<número>), nunca una variable, un error ni la respuesta', () => {
    const llamadas = [...sinComentarios.matchAll(/this\.logger\.(\w+)\(([^;]*)\);/g)];
    expect(llamadas.length).toBeGreaterThan(0);
    for (const [, nivel, argumento] of llamadas) {
      expect(nivel).toBe('warn');
      expect(argumento).toMatch(/^(?:'DETECTOR_[A-Z_]+(?: [a-z]+=[a-z]+)?'|`DETECTOR_[A-Z_]+ http=\$\{respuesta\.status\}`)$/);
    }
    expect(sinComentarios).not.toMatch(/console\./);
  });

  it('no usa ningún SDK: solo fetch', () => {
    expect(sinComentarios).not.toMatch(/from '(openai|@anthropic-ai|ai|axios|node-fetch)/);
    expect(sinComentarios).toContain('fetch(url, init)');
  });

  it('no trae llaves, URLs ni nombres de modelo escritos en el código', () => {
    expect(sinComentarios).not.toMatch(/sk-[A-Za-z0-9]{8,}/);
    expect(sinComentarios).not.toMatch(/https?:\/\//);
    expect(sinComentarios).not.toMatch(/deepseek|kavanti|gpt-|claude/i);
  });

  it('el cuerpo que se envía no incluye ids: solo alias, el nombre de la toma que sale de la tabla fija y las fotos', () => {
    expect(sinComentarios).not.toMatch(/fotoId|servicioId|inspeccionId/);
    expect(sinComentarios).toContain('textoDeFoto(foto.alias, foto.angulo)');
    expect(sinComentarios).not.toMatch(/\$\{foto\.angulo\}/);
  });
});
