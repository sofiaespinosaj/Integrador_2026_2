import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · T34 · RH15-65, RH15-66, RH15-68. No hay librería de pruebas de componentes: este contrato lee el código de los componentes de los hallazgos y fija
// las reglas de interfaz que no deben romperse por descuido (tema, tipografía, reloj, objetivos táctiles, etiquetas accesibles, zona aproximada).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const PANTALLAS = [
  ['ZonaAproximada', './ZonaAproximada.tsx'],
  ['FilaHallazgo', './FilaHallazgo.tsx'],
  ['ListaHallazgos', './ListaHallazgos.tsx'],
] as const;

describe.each(PANTALLAS)('%s: reglas de interfaz', (_nombre, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('colores y tipografía salen del tema: ningún hexadecimal ni fontSize escrito a mano', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).not.toMatch(/fontSize\s*:/);
    expect(codigo).not.toMatch(/rgba?\(/);
    expect(codigo).toContain("from '@/core/ui/tema'");
  });

  it('no usa el reloj del teléfono: las horas las pone el servidor', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
  });

  it('no escribe nada en la consola ni en logs', () => {
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
  });

  it('no deja pasar valores técnicos a pantalla ni muestra el rol', () => {
    expect(codigo).not.toMatch(/\{\s*(String\()?(error|e|err)\.(stack|name)\b/);
    expect(codigo).not.toMatch(/JSON\.stringify\s*\(/);
    expect(codigo).not.toMatch(/user\??\.role|\.role\b/);
  });

  it('no baja el contraste del texto con opacidad (RH15-66: ≥ 4,5:1)', () => {
    // La opacidad solo se admite en estados inactivos o presionados de un botón.
    const lineas = codigo.split('\n').filter((l) => /opacity\s*:/.test(l));
    for (const l of lineas) expect(l, l).toMatch(/botonInactivo|presionado/);
  });
});

describe('ZonaAproximada', () => {
  const codigo = sinComentarios(leer('./ZonaAproximada.tsx'));

  it('dibuja la zona con react-native-svg: esquinas redondeadas, relleno suave y trazo PUNTEADO (nunca un recuadro que parezca exacto)', () => {
    expect(codigo).toContain("from 'react-native-svg'");
    expect(codigo).toContain('strokeDasharray');
    expect(codigo).toContain('fillOpacity');
    expect(codigo).toMatch(/rx=\{/);
  });

  it('lleva el número del hallazgo en un círculo (el mismo de su fila en la lista), sin textos largos encima de la foto', () => {
    expect(codigo).toContain('numero');
    expect(codigo).toContain('insignia');
    expect(codigo).not.toContain('Zona aproximada');
    expect(codigo).not.toContain('Confianza baja');
  });

  it('la confianza baja se distingue SIN depender solo del color: otro punteado y un «?» junto al número', () => {
    expect(codigo).toContain('PUNTEADO_BAJA');
    expect(codigo).toMatch(/baja \? `\$\{numero\}\?`/);
  });

  it('es solo una marca: no recibe toques y no se anuncia al lector de pantalla (la lista dice lo mismo)', () => {
    expect(codigo).toContain('pointerEvents="none"');
    expect(codigo).toContain('accessibilityElementsHidden');
    expect(codigo).toContain('importantForAccessibility="no-hide-descendants"');
  });

  it('usa la geometría del dominio (una zona inválida no se dibuja) y lleva un contorno oscuro para leerse sobre cualquier foto', () => {
    expect(codigo).toContain('rectanguloVisible');
    expect(codigo).toContain('posicionInsignia');
    expect(codigo).toContain('colores.azulProfundo');
    expect(codigo).toContain('colores.blanco');
  });
});

describe('FilaHallazgo', () => {
  const codigo = sinComentarios(leer('./FilaHallazgo.tsx'));

  it('los textos salen del dominio (título, zona, estado y etiqueta accesible), sin cifras ni estados escritos a mano', () => {
    for (const f of ['tituloHallazgo', 'ubicacionDeHallazgo', 'etiquetaEstadoHallazgo', 'etiquetaAccesibleHallazgo', 'textoBanda']) expect(codigo, f).toContain(f);
  });

  it('la banda de confianza sale como TEXTO («Confianza baja»), nunca un número', () => {
    expect(codigo).toContain('textoBanda(hallazgo.banda)');
    expect(codigo).not.toMatch(/confianza\s*\*\s*100|toFixed|%\s*de\s*confianza/i);
  });

  it('la confianza baja se distingue con ícono, texto y borde, no solo con el color', () => {
    expect(codigo).toContain('esBajaConfianza');
    expect(codigo).toContain('alert-circle-outline');
    expect(codigo).toMatch(/filaBaja:\s*\{[^}]*borderWidth:\s*2/);
  });

  it('«Confirmar» y «Descartar» son botones accesibles de al menos 44 dp con etiqueta que EMPIEZA por el texto visible', () => {
    expect(codigo.match(/accessibilityRole="button"/g)?.length).toBe(3);
    expect(codigo).toMatch(/boton:\s*\{[^}]*minHeight:\s*44/);
    expect(codigo).toMatch(/boton:\s*\{[^}]*minWidth:\s*44/);
    expect(codigo).toContain('accessibilityLabel={`Confirmar hallazgo ${numero}`}');
    expect(codigo).toContain('accessibilityLabel={`Descartar hallazgo ${numero}`}');
    expect(codigo).toContain('>Confirmar</Text>');
    expect(codigo).toContain('>Descartar</Text>');
  });

  it('los botones anuncian su estado (seleccionado, deshabilitado) y solo existen en auditoría', () => {
    expect(codigo).toContain('accessibilityState={{ disabled: bloqueado, selected: confirmado }}');
    expect(codigo).toContain('accessibilityState={{ disabled: bloqueado, selected: descartado }}');
    expect(codigo).toMatch(/\{auditable && \(/);
  });

  it('el texto de la fila es un solo bloque accesible y los botones quedan fuera de él (si no, el lector de pantalla no los alcanzaría)', () => {
    expect(codigo).toMatch(/<View style=\{styles\.textos\} accessible accessibilityLabel=\{etiquetaAccesibleHallazgo\(hallazgo, numero, fotoEtiqueta\)\}>/);
  });

  it('un hallazgo ya contestado (confirmado o descartado) se ve APAGADO: fondo gris claro, borde punteado y «Revisado» con ícono, sin bajar el contraste del texto', () => {
    expect(codigo).toContain('estaRevisado(hallazgo)');
    expect(codigo).toMatch(/filaRevisada:\s*\{[^}]*backgroundColor:\s*colores\.fondo/);
    expect(codigo).toMatch(/filaRevisada:\s*\{[^}]*borderStyle:\s*'dashed'/);
    expect(codigo).toContain('>Revisado</Text>');
    expect(codigo).toContain('check-decagram');
    // el borde rojo de «confianza baja» ya no se pone sobre un hallazgo contestado (deja de reclamar atención)
    expect(codigo).toMatch(/baja && !revisado && styles\.filaBaja/);
  });

  it('un hallazgo ya contestado deja Confirmar y Descartar DESHABILITADOS; «Cambiar respuesta» (≥ 44 dp) los vuelve a habilitar por si se equivocó', () => {
    expect(codigo).toContain('const bloqueado = ocupado || (revisado && !cambiando)');
    expect(codigo.match(/disabled={bloqueado}/g)).toHaveLength(2);
    expect(codigo).toContain('>Cambiar respuesta</Text>');
    expect(codigo).toContain('accessibilityLabel={`Cambiar respuesta del hallazgo ${numero}`}');
    expect(codigo).toContain('{revisado && !cambiando && (');
    // al contestar otra vez, vuelve a quedar bloqueado
    expect(codigo).toContain('setCambiando(false)');
  });

  it('un hallazgo descartado se ve tachado', () => {
    expect(codigo).toContain("textDecorationLine: 'line-through'");
  });
});

describe('ListaHallazgos', () => {
  const codigo = sinComentarios(leer('./ListaHallazgos.tsx'));

  it('numera con el dominio (el mismo número que la zona sobre la foto) y filtra por foto sin cambiar el número', () => {
    expect(codigo).toContain('numerarHallazgos(');
    expect(codigo).toContain('hallazgosDeFoto(');
  });

  it('cada fila dice en qué foto está el hallazgo (frente, trasera…) con el nombre de la foto', () => {
    expect(codigo).toContain('fotos?: readonly FotoVista[]');
    expect(codigo).toContain('etiquetaDeFoto(fotos, hallazgo.fotoId)');
    expect(codigo).toContain('fotoEtiqueta=');
  });

  it('debajo de una foto (con fotoId) el encabezado y el vacío hablan de ESA foto, no del reporte entero', () => {
    expect(codigo).toContain('TEXTO_SIN_HALLAZGOS_FOTO');
    expect(codigo).toContain('Hallazgos de esta foto');
    expect(codigo).toContain('fotoId === undefined ? TEXTO_SIN_HALLAZGOS : paraCliente ? TEXTO_SIN_DANOS_FOTO_CLIENTE : TEXTO_SIN_HALLAZGOS_FOTO');
  });

  it('para el cliente, debajo de cada foto habla en su idioma: «Daños en esta foto» y, si no hay, que el conductor no encontró daños ahí', () => {
    expect(codigo).toContain('paraCliente?: boolean');
    expect(codigo).toContain('Daños en esta foto');
    expect(codigo).toContain('TEXTO_SIN_DANOS_FOTO_CLIENTE');
  });

  it('tiene encabezado accesible y estado vacío con el texto del dominio', () => {
    expect(codigo).toContain('accessibilityRole="header"');
    expect(codigo).toContain('TEXTO_SIN_HALLAZGOS');
  });

  it('cada fila recibe sus acciones por id y deshabilita solo la que está ocupada', () => {
    expect(codigo).toContain('ocupado={ocupadoId === hallazgo.id}');
    expect(codigo).toContain('onConfirmar?.(hallazgo.id)');
    expect(codigo).toContain('onDescartar?.(hallazgo.id)');
  });
});
