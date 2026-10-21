import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU18 · T34 · D10, D18, RH18-91, CA-22, CA-26. Reglas transversales de TODO el código nuevo de la app para la inspección final.
const NUEVOS = {
  tiposFinal: '../domain/tiposFinal.ts',
  inspeccionFinal: '../domain/inspeccionFinal.ts',
  estadoFinal: '../domain/estadoFinal.ts',
  casosFinal: '../application/casosFinal.ts',
  useInspeccionFinal: '../application/useInspeccionFinal.ts',
  useAvanceInspeccionFinal: '../application/useAvanceInspeccionFinal.ts',
  useFotoInicialGuia: '../application/useFotoInicialGuia.ts',
  inspeccionFinalApi: '../infrastructure/inspeccionFinalApi.ts',
  GuiaFotoInicial: './GuiaFotoInicial.tsx',
  SelectorExcepcion: './SelectorExcepcion.tsx',
  ListaAngulosFinal: './ListaAngulosFinal.tsx',
  ResumenInspeccionFinal: './ResumenInspeccionFinal.tsx',
  pantalla: '../../../app/inspeccion-final/[servicioId].tsx',
} as const;
const fuentes = Object.fromEntries(Object.entries(NUEVOS).map(([n, ruta]) => [n, leer(ruta)])) as Record<keyof typeof NUEVOS, string>;
const todos = Object.entries(fuentes);

describe.each(todos)('%s', (_nombre, codigo) => {
  it('no usa el reloj del teléfono: las fechas las pone el servidor', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
  });

  it('no escribe en la consola ni guarda datos en el teléfono', () => {
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
    expect(codigo).not.toMatch(/AsyncStorage|SecureStore|localStorage|sessionStorage|MMKV/);
  });

  it('terminología D10: nada de «evidencias del lavado» ni «vehículo terminado»', () => {
    expect(codigo).not.toMatch(/evidencias? del lavado|veh[ií]culo terminado/i);
  });

  it('no usa NetInfo ni detecta la red por su cuenta (la falta de conexión sale de la propia petición)', () => {
    expect(codigo).not.toMatch(/NetInfo|netinfo|navigator\.onLine/);
  });
});

describe('interfaz de la final', () => {
  const interfaz = [fuentes.GuiaFotoInicial, fuentes.SelectorExcepcion, fuentes.ListaAngulosFinal, fuentes.ResumenInspeccionFinal, fuentes.pantalla];

  it('colores y tipografía salen del tema: ningún hexadecimal, fontSize ni rgba escrito a mano', () => {
    for (const c of interfaz) expect(c).not.toMatch(/#[0-9a-fA-F]{3,8}\b|fontSize\s*:|rgba?\(/);
  });

  it('las excepciones no tienen campo de texto (D6: lista cerrada)', () => {
    for (const c of interfaz) expect(c).not.toMatch(/TextInput|onChangeText/);
  });

  it('los objetivos táctiles propios son de al menos 44 dp', () => {
    for (const c of interfaz) for (const m of c.matchAll(/min(?:Height|Width)\s*:\s*(\d+)/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(44);
  });

  it('ningún texto en pantalla puede salir como NaN, undefined o null', () => {
    for (const c of interfaz) expect(c).not.toMatch(/>\s*(NaN|undefined|null)\s*</);
  });

  it('los botones y filas tocables tienen etiqueta accesible', () => {
    for (const c of [fuentes.SelectorExcepcion, fuentes.ListaAngulosFinal]) {
      const pressables = c.match(/<Pressable\b/g)?.length ?? 0;
      const etiquetas = c.match(/accessibilityLabel=/g)?.length ?? 0;
      expect(etiquetas).toBeGreaterThanOrEqual(pressables);
    }
  });
});

describe('sin dependencias nuevas', () => {
  const paquete = leer('../../../../package.json');
  it('no se agregó NetInfo ni almacenamiento para la final', () => {
    expect(paquete).not.toMatch(/netinfo|async-storage|mmkv/i);
  });
});

describe('la inspección inicial de HU13 no depende de la final', () => {
  it.each(['../application/useInspeccion.ts', '../application/useAvanceInspeccion.ts', './ListaAngulos.tsx', './ResumenInspeccion.tsx', '../../../app/inspeccion/[servicioId].tsx'])(
    '%s no importa módulos de la final',
    (ruta) => {
      expect(leer(ruta)).not.toMatch(/inspeccionFinal|InspeccionFinal|AngulosFinal|FotoInicialGuia/);
    },
  );
});
