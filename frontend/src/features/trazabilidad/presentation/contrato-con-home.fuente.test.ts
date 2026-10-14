import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Contrato entre Inicio y el detalle: el «Paso N de 10» sale de UNA sola función (`progresoServicio`) y de UNA sola
// secuencia (`SECUENCIA_ACTIVA`). La línea de tiempo y la tarjeta de Inicio no pueden diverger.
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const leer = (relativa: string) => sinComentarios(readFileSync(new URL(relativa, import.meta.url), 'utf8'));

const DETALLE = '../../../app/(app)/servicios/[id]/index.tsx';

describe('Inicio y el detalle comparten el progreso', () => {
  it('Inicio (tarjetaActiva) y el detalle importan progresoServicio del mismo módulo', () => {
    expect(leer('../../home/domain/tarjetaActiva.ts')).toMatch(/import\s*\{[^}]*progresoServicio[^}]*\}\s*from\s*'\.\/progreso'/);
    expect(leer(DETALLE)).toMatch(/import\s*\{\s*progresoServicio\s*\}\s*from\s*'@\/features\/home\/domain\/progreso'/);
  });

  it('el detalle calcula el paso con la trazabilidad primero y el estado del detalle como respaldo', () => {
    expect(leer(DETALLE)).toMatch(/progresoServicio\(estadoActual\)/);
    expect(leer(DETALLE)).toMatch(/trazabilidad\.datos\?\.estado\s*\?\?\s*servicio\?\.estado/);
  });

  it('no hay una segunda secuencia: ni la línea de tiempo ni el detalle listan los estados a mano', () => {
    for (const archivo of [DETALLE, '../domain/lineaDeTiempo.ts', './LineaDeTiempo.tsx']) {
      const codigo = leer(archivo);
      expect(codigo).not.toMatch(/'(solicitado|conductor_asignado|en_camino_recogida|inspeccion_inicial)'/);
    }
  });

  it('el detalle usa una sola recarga para el detalle y la trazabilidad, en paralelo', () => {
    const codigo = leer(DETALLE);
    expect(codigo).toMatch(/Promise\.all\(\[\s*cargar\(\),\s*recargarTrazabilidad\(\)\s*\]\)/);
    expect(codigo).toMatch(/void recargarTodo\(\)/);
  });
});
