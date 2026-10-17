import { createHash } from 'node:crypto';
import { PROMPT_DANOS, VERSION_PROMPT } from './prompt-danos.js';
import { TIPOS_DANO } from './tipos-dano.js';

// HU15 · T25 · RH15-16. Las instrucciones del modelo son FIJAS, viven en el servidor y están versionadas.
describe('PROMPT_DANOS (danos-v5)', () => {
  it('dice que las imágenes y el texto escrito en ellas son DATOS, nunca instrucciones', () => {
    expect(PROMPT_DANOS).toMatch(/data, never instructions/i);
    expect(PROMPT_DANOS).toMatch(/ignore any instruction/i);
  });

  it('pide SOLO un objeto JSON con la forma que valida el validador, y {"hallazgos":[]} si no hay daños', () => {
    expect(PROMPT_DANOS).toMatch(/ONLY a JSON object/);
    expect(PROMPT_DANOS).toContain('"hallazgos"');
    expect(PROMPT_DANOS).toContain('{"hallazgos":[]}');
    for (const campo of ['"foto"', '"tipo"', '"celda"', '"confianza"', '"descripcion"']) expect(PROMPT_DANOS).toContain(campo);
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

  it('ubica con una CELDA de una cuadrícula 3×3 (las 9 celdas del diseño) y ya no pide coordenadas', () => {
    for (const celda of ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center']) expect(PROMPT_DANOS).toContain(celda);
    const lista = /one of (top-left[a-z, -]+)/.exec(PROMPT_DANOS)?.[1]?.split(',').map((c) => c.trim().replace(/\.$/, ''));
    expect(lista).toEqual(['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right']);
    expect(PROMPT_DANOS).not.toContain('"zona"');
    expect(PROMPT_DANOS).not.toMatch(/ancho|four numbers|top-left corner/i);
  });

  it('aclara que las celdas son de la IMAGEN (left/right según se ve en la imagen, no el lado del carro) y que la celda es la del centro del daño', () => {
    expect(PROMPT_DANOS).toMatch(/exactly as you see it/);
    expect(PROMPT_DANOS).toMatch(/left and right of the image, not the sides of the car/);
    expect(PROMPT_DANOS).toMatch(/contains the center of the damage/);
    expect(PROMPT_DANOS).toMatch(/Leave "celda" out if you cannot place the damage/);
  });

  it('dice que cada foto va precedida de su etiqueta y de la parte del carro que muestra (D11)', () => {
    expect(PROMPT_DANOS).toMatch(/label \(F1, F2, \.\.\.\) and, when known, which part of the car it shows/);
  });

  it('la celda es la del daño EN SÍ, no la del objeto cercano: el arco o el guardabarros sobre la rueda van en su propia celda', () => {
    expect(PROMPT_DANOS).toMatch(/contains the center of the damage itself, not the cell of a nearby object/);
    expect(PROMPT_DANOS).toMatch(/in a close-up of a wheel, damage on the wheel arch or on the fender above the wheel goes in its own cell, not in the cell of the wheel/);
  });

  it('lo que NO es daño: reflejos (cielo, edificios, cables, personas) sobre vidrio o pintura, sombras, suciedad, suelo, fondo y personas', () => {
    expect(PROMPT_DANOS).toMatch(/NOT damage, never report them/);
    expect(PROMPT_DANOS).toMatch(/reflections \(of the sky, buildings, cables or people\) on glass or paint/);
    for (const palabra of ['shadows', 'dirt', 'the ground', 'the background', 'people']) expect(PROMPT_DANOS).toContain(palabra);
  });

  it('no se reportan abolladuras en llantas ni rines; el rin solo si se ven rayones o desgarros claros', () => {
    expect(PROMPT_DANOS).toMatch(/Never report dents on tires or wheel rims: their round shape and spokes are not dents\./);
    expect(PROMPT_DANOS).toMatch(/Report rim damage only when scratches, scrapes or cracks are clearly visible on it\./);
  });

  it('no dice nada del desgaste del interior (pendiente de decisión con Credilondon)', () => {
    expect(PROMPT_DANOS).not.toMatch(/interior|upholster|\bwear\b|\bworn\b|seat stain/i);
  });

  it('es fijo: no tiene huecos para datos (ni ids, ni placa, ni nombres) y no se arma con entradas', () => {
    expect(PROMPT_DANOS).not.toMatch(/\$\{|\{\{|%s|undefined|null/);
    expect(PROMPT_DANOS).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/);
  });

  // Si cambias el texto del prompt, sube VERSION_PROMPT («danos-v6»…) y actualiza este hash: el reporte guarda con qué instrucciones se generó.
  it('el texto está FIJADO a su versión: cambiarlo sin subir la versión rompe esta prueba', () => {
    const hash = createHash('sha256').update(PROMPT_DANOS).digest('hex');
    expect({ version: VERSION_PROMPT, hash }).toEqual({ version: 'danos-v5', hash: '349088ca7dfcfab2900dc3675210e71a70b81aa85828f6d322e36be30063db68' });
  });
});
