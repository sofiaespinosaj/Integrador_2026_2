import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU18 · T35 · D10. «Fotografías finales» pasa a ser el nombre de la inspección final de HU18; el aviso de HU17 al llegar a
// lavado_terminado habla de la evidencia del lavado. Solo cambia la frase, no la lógica.
const NUEVA = 'Revisa la evidencia del lavado.';
const ANTIGUA = /Revisa las fotograf[ií]as finales del resultado/;

describe('aviso del cliente al llegar a lavado_terminado', () => {
  const dominio = leer('./notificacionesLavado.ts');
  const contexto = leer('../application/NotificacionesLavadoContext.tsx');

  it('usa la frase nueva en sus 3 sitios (2 en el dominio, 1 en el contexto)', () => {
    expect(dominio.split(NUEVA).length - 1).toBe(2);
    expect(contexto.split(NUEVA).length - 1).toBe(1);
  });

  it('ya no usa la frase antigua en ninguno', () => {
    expect(dominio).not.toMatch(ANTIGUA);
    expect(contexto).not.toMatch(ANTIGUA);
  });

  it('el texto completo sigue empezando por «El lavado de tu vehículo ha finalizado.»', () => {
    expect(dominio).toContain(`El lavado de tu vehículo ha finalizado. ${NUEVA}`);
    expect(contexto).toContain(`El lavado de tu vehículo ha finalizado. ${NUEVA}`);
  });
});
