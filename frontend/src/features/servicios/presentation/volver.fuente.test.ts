import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Flecha de volver en «Mis servicios»: detalle → lista → inicio. Un `replace('/servicios')` desde el detalle apila una segunda copia de la
// lista y la flecha de la lista parece no hacer nada; por eso el detalle usa `dismissTo` y la lista va al inicio con una ruta explícita.
const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('volver en Mis servicios', () => {
  const lista = sinComentarios(leer('../../../app/(app)/servicios/index.tsx'));
  const detalle = sinComentarios(leer('../../../app/(app)/servicios/[id]/index.tsx'));
  const editar = sinComentarios(leer('../../../app/(app)/servicios/[id]/editar.tsx'));

  it('el detalle regresa a la lista sin apilar otra copia', () => {
    expect(detalle).toContain("router.dismissTo('/servicios'");
    expect(detalle).not.toContain("router.replace('/servicios'");
  });

  it('editar tampoco apila otra copia al ir a la lista', () => {
    expect(editar).toContain("router.dismissTo('/servicios'");
    expect(editar).not.toContain("router.replace('/servicios'");
  });

  it('la lista vuelve siempre al inicio, sin depender de la pila', () => {
    expect(lista).toContain("router.navigate('/'");
    expect(lista).not.toContain('router.back()');
  });
});
