import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU18 · T30 · D8. La captura, la revisión y la subida de la inicial se reutilizan en la final con parámetros OPCIONALES: sin ellos
// el comportamiento es el de HU13 (por defecto siguen usando inspeccionApi y no se muestra guía ni acción extra).
describe('parametrización mínima para la inspección final', () => {
  const captura = leer('./CapturaAngulo.tsx');
  const revision = leer('./RevisionToma.tsx');
  const subir = leer('../application/useSubirToma.ts');

  it('CapturaAngulo gana guia y accionSecundaria, ambos opcionales', () => {
    expect(captura).toMatch(/guia\?: ReactNode/);
    expect(captura).toMatch(/accionSecundaria\?: ReactNode/);
  });

  it('la guía y la acción secundaria no se muestran mientras hay un resultado en pantalla', () => {
    expect(captura).toMatch(/!mostrandoResultado && guia/);
    expect(captura).toMatch(/!mostrandoResultado && accionSecundaria/);
  });

  it('RevisionToma recibe api opcional (url y confirmar) y por defecto usa la de la inicial', () => {
    expect(revision).toMatch(/api\?: ApiRevision/);
    expect(revision).toMatch(/api\.url\(/);
    expect(revision).toMatch(/api\.confirmar\(/);
    // Sin `api` conserva EXACTAMENTE las llamadas de HU13 (sus pruebas leen ese texto).
    expect(revision).toMatch(/inspeccionApi\.url\(/);
    expect(revision).toMatch(/inspeccionApi\.confirmar\(/);
  });

  it('useSubirToma recibe api opcional (subir) y por defecto usa la de la inicial', () => {
    expect(subir).toMatch(/api: ApiSubida = inspeccionApi/);
    expect(subir).toMatch(/api\.subir\(/);
    expect(subir).not.toMatch(/inspeccionApi\.subir\(/);
  });

  it('ninguno de los tres menciona la inspección final: son genéricos', () => {
    for (const fuente of [captura, revision, subir]) expect(fuente).not.toMatch(/inspeccionFinalApi|inspeccion-final/);
  });
});
