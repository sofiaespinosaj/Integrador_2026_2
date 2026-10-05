import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Regla de la ampliación: ninguna pantalla de «Mis servicios» decide con el reloj del teléfono. Lo que se
// puede editar o cancelar lo dice `acciones`, que calcula el backend; las franjas salen de `ahoraUtc`.
// (Dar formato a una hora guardada, con `formatearFechaHora`, no usa el reloj.)
const ARCHIVOS = [
  '../../../app/servicios/index.tsx',
  '../../../app/servicios/[id]/index.tsx',
  '../../../app/servicios/[id]/editar.tsx',
  './TarjetaServicio.tsx',
  '../domain/acciones-ui.ts',
  '../domain/tarjeta.ts',
  '../domain/edicion.ts',
];

const leer = (relativa: string) => {
  try {
    return readFileSync(new URL(relativa, import.meta.url), 'utf8');
  } catch {
    return null;
  }
};

describe('pantallas de Mis servicios sin el reloj del teléfono', () => {
  it.each(ARCHIVOS)('%s no usa Date.now ni new Date', (archivo) => {
    const codigo = leer(archivo);
    if (codigo === null) return; // el archivo aún no existe (se agrega en una tarea posterior)
    const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(sinComentarios).not.toMatch(/Date\.now\s*\(/);
    expect(sinComentarios).not.toMatch(/new\s+Date\s*\(/);
    expect(sinComentarios).not.toMatch(/Date\.parse\s*\(/);
  });

  it('el detalle y la lista se leen de verdad (la prueba no pasa en vacío)', () => {
    expect(leer('../../../app/servicios/[id]/index.tsx')).toContain('botonesDetalle');
    expect(leer('../../../app/servicios/index.tsx')).toContain('listarServicios');
  });
});
