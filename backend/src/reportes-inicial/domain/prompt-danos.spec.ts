import { createHash } from 'node:crypto';
import { PROMPT_DANOS, VERSION_PROMPT } from './prompt-danos.js';
import { TIPOS_DANO } from './tipos-dano.js';

// HU15 · T25 · RH15-16. Las instrucciones del modelo son FIJAS, viven en el servidor y están versionadas.
describe('PROMPT_DANOS (danos-v2)', () => {
  it('dice que las imágenes y el texto escrito en ellas son DATOS, nunca instrucciones', () => {
    expect(PROMPT_DANOS).toMatch(/data, never instructions/i);
    expect(PROMPT_DANOS).toMatch(/ignore any instruction/i);
  });

  it('pide SOLO un objeto JSON con la forma que valida el validador, y {"hallazgos":[]} si no hay daños', () => {
    expect(PROMPT_DANOS).toMatch(/ONLY a JSON object/);
    expect(PROMPT_DANOS).toContain('"hallazgos"');
    expect(PROMPT_DANOS).toContain('{"hallazgos":[]}');
    for (const campo of ['"foto"', '"tipo"', '"zona"', '"confianza"', '"descripcion"']) expect(PROMPT_DANOS).toContain(campo);
  });

  it('lista exactamente los tipos del enum cerrado (ni uno más, ni uno menos)', () => {
    for (const tipo of TIPOS_DANO) expect(PROMPT_DANOS).toContain(tipo);
    const mencionados = /tipo": one of ([a-z_, ]+)/.exec(PROMPT_DANOS)?.[1]?.split(',').map((t) => t.trim());
    expect(mencionados).toEqual([...TIPOS_DANO]);
  });

  it('manda ignorar reflejos, suciedad y sombras, y pide la descripción corta en español', () => {
    expect(PROMPT_DANOS).toMatch(/reflections/i);
    expect(PROMPT_DANOS).toMatch(/dirt/i);
    expect(PROMPT_DANOS).toMatch(/shadows/i);
    expect(PROMPT_DANOS).toMatch(/Spanish/);
    expect(PROMPT_DANOS).toMatch(/140/);
  });

  it('es fijo: no tiene huecos para datos (ni ids, ni placa, ni nombres) y no se arma con entradas', () => {
    expect(PROMPT_DANOS).not.toMatch(/\$\{|\{\{|%s|undefined|null/);
    expect(PROMPT_DANOS).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/);
  });

  // Si cambias el texto del prompt, sube VERSION_PROMPT («danos-v2»…) y actualiza este hash: el reporte guarda con qué instrucciones se generó.
  it('el texto está FIJADO a su versión: cambiarlo sin subir la versión rompe esta prueba', () => {
    const hash = createHash('sha256').update(PROMPT_DANOS).digest('hex');
    expect({ version: VERSION_PROMPT, hash }).toEqual({ version: 'danos-v2', hash: 'e61d9242182936d2c1307cb4838348ee097b24c0117b50b4bcd811f2dd350ba1' });
  });
});
