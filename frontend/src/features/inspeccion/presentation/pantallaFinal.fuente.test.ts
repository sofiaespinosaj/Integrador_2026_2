import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU18 · T32 · D6, D7, D10, D18. La pantalla de la inspección FINAL: flujo, sin conexión sin cola, solo la API de la final.
describe('pantalla de la inspección final', () => {
  const pantalla = leer('../../../app/inspeccion-final/[servicioId].tsx');
  const layout = leer('../../../app/_layout.tsx');

  it('está registrada en el layout, dentro de las rutas con sesión', () => {
    expect(layout).toMatch(/<Stack\.Screen name="inspeccion-final\/\[servicioId\]" \/>/);
  });

  it('usa la API y los hooks de la final; nunca la API de la inicial', () => {
    expect(pantalla).toMatch(/useInspeccionFinal\(/);
    expect(pantalla).toMatch(/useSubirToma\(id, inspeccionFinalApi\)/);
    expect(pantalla).toMatch(/api=\{inspeccionFinalApi\}/);
    expect(pantalla).not.toMatch(/inspeccionApi\b/);
    expect(pantalla).not.toMatch(/useInspeccion\(|ListaAngulos\b|ResumenInspeccion\b/);
  });

  it('cerrar y excepciones pasan por operar (marca sin conexión) y recargan; no hay cola ni almacenamiento local', () => {
    expect(pantalla).toMatch(/carga\.operar\(\(\) => inspeccionFinalApi\.cerrar\(id\)\)/);
    expect(pantalla).toMatch(/carga\.operar\(\(\) => inspeccionFinalApi\.registrarExcepcion/);
    expect(pantalla).toMatch(/carga\.operar\(\(\) => inspeccionFinalApi\.retirarExcepcion/);
    expect(pantalla).not.toMatch(/AsyncStorage|SecureStore|localStorage|NetInfo|cola/i);
  });

  it('sin conexión avisa, conserva la lista y ofrece reintentar', () => {
    expect(pantalla).toMatch(/carga\.sinConexion/);
    expect(pantalla).toMatch(/Mostramos lo último que cargó/);
    expect(pantalla).toMatch(/texto="Reintentar"/);
  });

  it('la excepción se ofrece solo si el dominio la permite, hay conexión y no es solo lectura', () => {
    expect(pantalla).toMatch(/puedeRegistrarExcepcion\(vista, angulo\)/);
    expect(pantalla).toMatch(/excepcion\.permitido && !carga\.sinConexion && !carga\.soloLectura/);
  });

  it('un solo envío a la vez y la guía solo se pide en la cámara', () => {
    expect(pantalla).toMatch(/enviando\.current/);
    expect(pantalla).toMatch(/useFotoInicialGuia\(id, anguloId, pantalla === 'captura'\)/);
  });

  it('terminología D10, tema sin hexadecimales, sin reloj ni consola', () => {
    expect(pantalla).not.toMatch(/evidencias? del lavado|veh[ií]culo terminado/i);
    expect(pantalla).not.toMatch(/#[0-9a-fA-F]{3,8}\b|fontSize\s*:|rgba?\(/);
    expect(pantalla).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(/);
    expect(pantalla).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
  });

  it('los objetivos táctiles propios son de al menos 44 dp', () => {
    for (const m of pantalla.matchAll(/min(?:Height|Width)\s*:\s*(\d+)/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(44);
  });
});
