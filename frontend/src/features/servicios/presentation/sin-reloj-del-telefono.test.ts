import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Regla de la ampliación: ninguna pantalla de «Mis servicios» decide con el reloj del teléfono. Lo que se
// puede editar o cancelar lo dice `acciones`, que calcula el backend; las franjas salen de `ahoraUtc`.
// (Dar formato a una hora guardada, con `formatearFechaHora`, no usa el reloj.)
const ARCHIVOS = [
  '../../../app/(app)/servicios/index.tsx',
  '../../../app/(app)/servicios/[id]/index.tsx',
  '../../../app/(app)/servicios/[id]/editar.tsx',
  './TarjetaServicio.tsx',
  // HU29: la hoja de cancelación y sus textos usan el reloj del servidor.
  './HojaCancelacion.tsx',
  '../domain/cancelacion.ts',
  '../application/cotizacion-estado.ts',
  '../application/useCotizacionCancelacion.ts',
  '../domain/acciones-ui.ts',
  '../domain/tarjeta.ts',
  '../domain/edicion.ts',
  // HU09: la línea de tiempo y su indicador usan la hora del servidor.
  '../../trazabilidad/domain/lineaDeTiempo.ts',
  '../../trazabilidad/domain/aplicadorOrdenado.ts',
  '../../trazabilidad/presentation/LineaDeTiempo.tsx',
  '../../trazabilidad/presentation/IndicadorConexion.tsx',
  '../../trazabilidad/application/useTrazabilidad.ts',
  '../../trazabilidad/application/cargadorTrazabilidad.ts',
];

// Si un archivo falta (por ejemplo, porque se movió de carpeta), la prueba FALLA: antes se saltaba en silencio.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');

describe('pantallas de Mis servicios sin el reloj del teléfono', () => {
  it.each(ARCHIVOS)('%s no usa Date.now ni new Date', (archivo) => {
    const codigo = leer(archivo);
    const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(sinComentarios).not.toMatch(/Date\.now\s*\(/);
    expect(sinComentarios).not.toMatch(/new\s+Date\s*\(/);
    expect(sinComentarios).not.toMatch(/Date\.parse\s*\(/);
  });

  it('el detalle y la lista se leen de verdad (la prueba no pasa en vacío)', () => {
    expect(leer('../../../app/(app)/servicios/[id]/index.tsx')).toContain('botonesDetalle');
    expect(leer('../../../app/(app)/servicios/index.tsx')).toContain('listarServicios');
  });
});
