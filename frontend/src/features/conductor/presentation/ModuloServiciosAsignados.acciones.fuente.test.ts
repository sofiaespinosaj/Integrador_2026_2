import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// HU13 · T53. No hay librería de pruebas de componentes: este contrato lee el código y fija las reglas de interfaz de los botones de
// la tarjeta del servicio asignado (que no se disparen dos acciones con un toque, área táctil, accesibilidad, textos honestos).
const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) =>
  codigo
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/.*$/gm, '');

describe('Tarjeta del servicio asignado: botones por estado (T53)', () => {
  const tarjeta = sinComentarios(leer('./ModuloServiciosAsignados.tsx'));
  const panel = sinComentarios(leer('./PanelConductor.tsx'));
  const hook = sinComentarios(
    leer('../../inspeccion/application/useAvanceInspeccion.ts'),
  );

  // El bloque de cada estilo va desde su nombre hasta el siguiente estilo (el de los botones trae un `shadowOffset: { … }` dentro).
  const bloque = (nombre: string, siguiente: string) => {
    const desde = tarjeta.indexOf(`${nombre}: {`);
    const hasta = tarjeta.indexOf(`${siguiente}: {`, desde);
    expect(desde, nombre).toBeGreaterThan(-1);
    expect(hasta, siguiente).toBeGreaterThan(desde);
    return tarjeta.slice(desde, hasta);
  };

  it('ya no promete «Gestionar viaje y ruta»: el texto de cada botón sale de accionesDeTarjeta', () => {
    expect(tarjeta).not.toContain('Gestionar viaje y ruta');
    expect(tarjeta).toContain('accionesDeTarjeta(');
    expect(tarjeta).toContain('acciones.principal.texto');
    expect(tarjeta).toContain('acciones.secundaria.texto');
  });

  it('los botones son HERMANOS de la zona pulsable de la tarjeta, no hijos: un toque no dispara también el de la tarjeta', () => {
    const inicio = tarjeta.indexOf('onPress={onPressServicio}');
    const cierreTarjeta = tarjeta.indexOf('</TouchableOpacity>', inicio);
    expect(inicio).toBeGreaterThan(-1);
    expect(cierreTarjeta).toBeGreaterThan(inicio);
    const dentro = tarjeta.slice(inicio, cierreTarjeta);
    expect(dentro).not.toContain('botonAccionPrincipal');
    expect(dentro).not.toContain('botonAccionSecundaria');
    expect(dentro).not.toContain('pulsar(');
    expect(tarjeta.indexOf('styles.zonaAcciones')).toBeGreaterThan(
      cierreTarjeta,
    );
  });

  it('la zona pulsable de la tarjeta no pone una accessibilityLabel que oculte su contenido: se lee el contenido (con una pista)', () => {
    const inicio = tarjeta.indexOf('onPress={onPressServicio}');
    const dentro = tarjeta.slice(
      inicio,
      tarjeta.indexOf('</TouchableOpacity>', inicio),
    );
    expect(dentro).toContain('accessibilityRole="button"');
    expect(dentro).toContain('accessibilityHint=');
    expect(dentro).not.toContain('accessibilityLabel');
  });

  it('el texto de los botones no desborda con fuente grande: numberOfLines y flexShrink', () => {
    expect(tarjeta).toMatch(
      /<Text style=\{styles\.textoBotonAccion\} numberOfLines=\{2\}>/,
    );
    expect(tarjeta).toMatch(
      /<Text style=\{styles\.textoBotonSecundario\} numberOfLines=\{2\}>/,
    );
    expect(bloque('textoBotonAccion', 'cuerpoConAcciones')).toMatch(
      /flexShrink:\s*1/,
    );
    expect(bloque('textoBotonSecundario', 'ayudaAccion')).toMatch(
      /flexShrink:\s*1/,
    );
  });

  it('cada botón tiene accessibilityRole="button", etiqueta de accesibilidad y al menos 44 de alto táctil', () => {
    expect(
      tarjeta.match(/accessibilityRole="button"/g)?.length,
    ).toBeGreaterThanOrEqual(3);
    expect(tarjeta).toContain(
      'accessibilityLabel={acciones.principal.etiqueta}',
    );
    expect(tarjeta).toContain(
      'accessibilityLabel={acciones.secundaria.etiqueta}',
    );
    expect(bloque('botonAccionPrincipal', 'textoBotonAccion')).toMatch(
      /minHeight:\s*44/,
    );
    expect(bloque('botonAccionSecundaria', 'textoBotonSecundario')).toMatch(
      /minHeight:\s*44/,
    );
    expect(bloque('selloCompleto', 'textoSelloCompleto')).toMatch(
      /minHeight:\s*44/,
    );
  });

  it('«Inspección completa» es una etiqueta (View), no un botón', () => {
    expect(tarjeta).toMatch(/<View style=\{styles\.selloCompleto\}/);
    expect(tarjeta).not.toMatch(/<TouchableOpacity[^>]*selloCompleto/);
  });

  it('el panel abre la inspección con la misma navegación que «Nueva Inspección» y le pasa el avance a la tarjeta', () => {
    expect(panel).toContain('useAvanceInspeccion(');
    expect(panel).toContain('const abrirInspeccion');
    expect(panel.match(/onPressInspeccion=\{abrirInspeccion\}/g)?.length).toBe(
      2,
    );
    expect(panel).toContain('avanceInspeccion={avanceInspeccion}');
    expect(panel).toContain('destinoDeInspeccion(servicioActivo)');
  });

  it('abrirInspeccion se protege contra el doble toque con un bloqueo breve (referencia + temporizador, sin dependencias)', () => {
    expect(panel).toContain('abriendoInspeccion = React.useRef(false)');
    expect(panel).toMatch(/if \(abriendoInspeccion\.current\) return;/);
    expect(panel).toContain('abriendoInspeccion.current = true;');
    expect(panel).toMatch(
      /setTimeout\(\(\) => \{\s*abriendoInspeccion\.current = false;\s*\}, BLOQUEO_DOBLE_TOQUE_MS\)/,
    );
    expect(panel).toMatch(/BLOQUEO_DOBLE_TOQUE_MS = \d+/);
  });

  it('el avance usa solo la LECTURA de la inspección, solo en inspeccion_inicial, y se refresca al recuperar el foco', () => {
    expect(hook).toContain('inspeccionApi');
    expect(hook).toContain('.obtener(');
    expect(hook).not.toMatch(
      /\.(abrir|iniciar|subir|confirmar|descartar|cerrar)\(/,
    );
    expect(hook).toContain("'inspeccion_inicial'");
    expect(hook).toContain('useFocusEffect');
  });

  it('el avance se limpia si la lectura falla y al perder el foco (no muestra la cuenta anterior mientras llega la nueva)', () => {
    expect(hook).toMatch(
      /\.catch\(\(\) => \{\s*if \(vivo\) setGuardado\(null\);\s*\}\)/,
    );
    expect(hook).toMatch(
      /return \(\) => \{\s*vivo = false;\s*setGuardado\(null\);\s*\}/,
    );
    expect(hook).toContain(
      'setGuardado(avance ? { servicioId, avance } : null)',
    );
  });
});
