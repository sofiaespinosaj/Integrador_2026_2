import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

// HU18 · T31 · D6, D7, D10, D15, RH18-31, RH18-40. Los componentes nuevos de la inspección final: guía, selector de excepción, lista y resumen.
const ARCHIVOS = ['GuiaFotoInicial', 'SelectorExcepcion', 'ListaAngulosFinal', 'ResumenInspeccionFinal'] as const;
const fuentes = Object.fromEntries(ARCHIVOS.map((n) => [n, leer(`./${n}.tsx`)])) as Record<(typeof ARCHIVOS)[number], string>;

describe('todos los componentes de la final', () => {
  it.each(ARCHIVOS)('%s: tema sin hexadecimales ni fontSize, sin reloj, sin consola, sin «NaN/undefined/null» a la vista', (n) => {
    const c = fuentes[n];
    expect(c).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(c).not.toMatch(/fontSize\s*:|rgba?\(/);
    expect(c).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
    expect(c).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
    expect(c).not.toMatch(/>\s*(NaN|undefined|null)\s*</);
  });

  it.each(ARCHIVOS)('%s: terminología D10 (nada de «evidencias del lavado» ni «vehículo terminado»)', (n) => {
    expect(fuentes[n]).not.toMatch(/evidencias? del lavado|veh[ií]culo terminado/i);
  });

  it.each(ARCHIVOS)('%s: los objetivos táctiles son de al menos 44 dp', (n) => {
    for (const m of fuentes[n].matchAll(/min(?:Height|Width)\s*:\s*(\d+)/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(44);
  });
});

describe('GuiaFotoInicial (D7: miniatura ampliable; sin foto inicial se dice, sin error)', () => {
  const c = fuentes.GuiaFotoInicial;
  it('la miniatura es un botón accesible que se amplía con un toque en un Modal con «Cerrar»', () => {
    expect(c).toMatch(/<Modal/);
    expect(c).toMatch(/accessibilityLabel=\{`Ampliar la foto inicial de/);
    expect(c).toMatch(/accessibilityLabel=\{`Foto inicial de/);
    expect(c).toMatch(/accessibilityLabel="Cerrar la foto ampliada"/);
    expect(c).toMatch(/onRequestClose/);
  });
  it('sin foto inicial muestra el texto del diseño; si no se pudo saber, otro texto (nunca «sin foto»)', () => {
    expect(c).toMatch(/TEXTO_SIN_FOTO_INICIAL/);
    expect(c).toMatch(/TEXTO_GUIA_NO_DISPONIBLE/);
    expect(c).toMatch(/guia\.tipo === 'sin_foto'/);
    expect(c).toMatch(/guia\.tipo === 'error'/);
  });
  it('mientras carga no muestra nada', () => {
    expect(c).toMatch(/guia\.tipo === 'cargando'/);
  });
});

describe('SelectorExcepcion (D6: lista cerrada, sin texto libre)', () => {
  const c = fuentes.SelectorExcepcion;
  it('no tiene campo de texto', () => {
    expect(c).not.toMatch(/TextInput|multiline|onChangeText/);
  });
  it('los motivos salen de la lista del servidor, uno por botón accesible', () => {
    expect(c).toMatch(/motivos\.map\(/);
    expect(c).toMatch(/accessibilityRole="button"/);
    expect(c).toMatch(/onElegir\(m\.codigo\)/);
  });
  it('no repite el catálogo de motivos en la app', () => {
    for (const codigo of ['espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras', 'iluminacion_insuficiente', 'falla_del_dispositivo']) {
      expect(c).not.toContain(codigo);
    }
  });
  it('permite cancelar y bloquea los toques mientras envía', () => {
    expect(c).toMatch(/onCancelar/);
    expect(c).toMatch(/disabled=\{enviando\}/);
  });
});

describe('ListaAngulosFinal', () => {
  const c = fuentes.ListaAngulosFinal;
  it('usa el dominio de la final para el resumen, el contador y el motivo', () => {
    expect(c).toMatch(/resumenFinal\(/);
    expect(c).toMatch(/textoContadorExcepciones\(/);
    expect(c).toMatch(/textoMotivo\(/);
    expect(c).toMatch(/conteoExigidos\(/);
  });
  it('los ángulos que no se exigen no se pueden abrir y se rotulan', () => {
    expect(c).toMatch(/No se exige/);
    expect(c).toMatch(/exigido/);
  });
  it('retirar una excepción es una acción deliberada, deshabilitada sin conexión o en solo lectura', () => {
    expect(c).toMatch(/Retirar excepción/);
    expect(c).toMatch(/bloqueado/);
    expect(c).toMatch(/soloLectura/);
  });
  it('muestra el aviso de calidad de las fotos igual que la lista inicial', () => {
    expect(c).toMatch(/textoAdvertencias\(/);
  });
});

describe('ResumenInspeccionFinal', () => {
  const c = fuentes.ResumenInspeccionFinal;
  it('el cierre lo hace el padre (onCerrar), con una sola petición a la vez', () => {
    expect(c).toMatch(/onCerrar: \(\) => Promise<unknown>/);
    expect(c).toMatch(/enviando\.current/);
    expect(c).not.toMatch(/inspeccionApi|inspeccionFinalApi/);
  });
  it('cerrar solo se habilita con puedeCerrar y con conexión', () => {
    expect(c).toMatch(/!vista\.puedeCerrar/);
    expect(c).toMatch(/sinConexion/);
  });
  it('dice cuántos ángulos faltan y que sin conexión no se puede cerrar', () => {
    expect(c).toMatch(/conteoExigidos\(/);
    expect(c).toMatch(/Sin conexión/);
  });
  it('cerrada: título propio de la final', () => {
    expect(c).toMatch(/Inspección final cerrada/);
  });
});

describe('ResumenInspeccionFinal cerrada: contador claro', () => {
  const c = fuentes.ResumenInspeccionFinal;
  it('con la final cerrada usa textoExcepcionesCerrada («Sin excepciones» si no hubo) y no el contador «0 de 3»', () => {
    expect(c).toMatch(/textoExcepcionesCerrada\(vista\)/);
  });
});
