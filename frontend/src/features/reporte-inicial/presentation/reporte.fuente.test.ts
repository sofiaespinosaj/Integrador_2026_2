import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · T35 · RH15-63, RH15-65, RH15-66, RH15-78. No hay librería de pruebas de componentes: este contrato lee el código de la pantalla del conductor y de sus
// piezas, y fija las reglas de interfaz que no deben romperse por descuido (tema, reloj, objetivos táctiles, textos, doble toque, registro de la ruta).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const PANTALLAS = [
  ['FotoConZonas', './FotoConZonas.tsx'],
  ['FormularioHallazgo', './FormularioHallazgo.tsx'],
  ['SelectorDesplegable', './SelectorDesplegable.tsx'],
  ['VisorFoto', './VisorFoto.tsx'],
  ['ruta /reporte-inicial/[servicioId]', '../../../app/reporte-inicial/[servicioId].tsx'],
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

  it('no escribe nada en la consola ni en logs (una foto o una URL firmada podrían filtrarse)', () => {
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
  });

  it('no deja pasar valores técnicos a pantalla ni muestra el rol', () => {
    expect(codigo).not.toMatch(/\{\s*(String\()?(error|e|err)\.(stack|name)\b/);
    expect(codigo).not.toMatch(/JSON\.stringify\s*\(/);
    expect(codigo).not.toMatch(/user\??\.role|\.role\b/);
  });
});

describe('FotoConZonas', () => {
  const codigo = sinComentarios(leer('./FotoConZonas.tsx'));

  it('la foto se pide por URL firmada de vida corta (nunca una ruta de Storage ni una URL pública)', () => {
    expect(codigo).toContain('useUrlFoto(');
    expect(codigo).not.toMatch(/foto_url|inspecciones-fotos|supabase|getPublicUrl/);
  });

  it('dibuja las zonas aproximadas encima, salvo las de hallazgos descartados, y con la proporción de la foto para que coincidan', () => {
    expect(codigo).toContain('<ZonaAproximada');
    expect(codigo).toContain("estado !== 'descartado'");
    expect(codigo).toMatch(/aspectRatio:\s*proporcion/);
    expect(codigo).toContain('e.nativeEvent.source');
  });

  it('el lector de pantalla oye el nombre de la foto y cuántos hallazgos tiene (las zonas se ocultan y la lista dice el detalle)', () => {
    expect(codigo).toContain('etiquetaFoto(foto.etiqueta, dibujables.length)');
    expect(codigo).toContain('accessibilityRole="image"');
  });

  it('muestra carga y error con «Reintentar» (≥ 44 dp)', () => {
    expect(codigo).toContain('ActivityIndicator');
    expect(codigo).toContain('Reintentar');
    expect(codigo).toMatch(/reintentar:\s*\{[^}]*minHeight:\s*44/);
  });

  it('el formulario de «Agregar hallazgo aquí» se abre JUNTO a la foto donde se pulsó (no al final de la pantalla, donde no se ve)', () => {
    const ruta = sinComentarios(leer('../../../app/reporte-inicial/[servicioId].tsx'));
    expect(ruta).toContain('fotoParaAgregar === foto.fotoId');
    expect(ruta).toContain('fotoParaAgregar === null');
  });

  it('la foto se puede abrir en grande (tocándola o con «Ver en grande», ≥ 44 dp) en el visor con zoom; sirve al conductor y al cliente porque los dos usan esta pieza', () => {
    expect(codigo).toContain('<VisorFoto');
    expect(codigo).toContain('Ver en grande');
    expect(codigo).toContain('accessibilityLabel={`Ver en grande ${foto.etiqueta}`}');
    expect(codigo).toMatch(/ampliar:\s*\{[^}]*minHeight:\s*44/);
    expect(codigo).toContain('setVisorAbierto(true)');
  });

  it('«Agregar hallazgo aquí» es un botón de al menos 44 dp cuya etiqueta accesible EMPIEZA por el texto visible', () => {
    expect(codigo).toContain('Agregar hallazgo aquí');
    expect(codigo).toContain('accessibilityLabel={`Agregar hallazgo aquí, en ${foto.etiqueta}`}');
    expect(codigo).toMatch(/agregar:\s*\{[^}]*minHeight:\s*44/);
  });
});

describe('VisorFoto', () => {
  const codigo = sinComentarios(leer('./VisorFoto.tsx'));

  it('pantalla completa en un Modal que se cierra con «atrás» y con un botón «Cerrar» de al menos 44 dp', () => {
    expect(codigo).toContain('<Modal');
    expect(codigo).toContain('onRequestClose={onCerrar}');
    expect(codigo).toContain('accessibilityLabel="Cerrar"');
    expect(codigo).toMatch(/cerrar:\s*\{[^}]*minHeight:\s*44/);
  });

  it('zoom con los dedos (pellizcar y arrastrar) y doble toque para volver, con las librerías que ya trae la app (sin dependencias nuevas)', () => {
    expect(codigo).toContain("from 'react-native-gesture-handler'");
    expect(codigo).toContain("from 'react-native-reanimated'");
    expect(codigo).toContain('Gesture.Pinch()');
    expect(codigo).toContain('Gesture.Pan()');
    expect(codigo).toContain('numberOfTaps(2)');
    expect(codigo).toContain('<GestureHandlerRootView');
    expect(codigo).toMatch(/ZOOM_MAXIMO\s*=\s*\d/);
  });

  it('muestra las mismas zonas aproximadas encima de la foto, que crecen con el zoom', () => {
    expect(codigo).toContain('<ZonaAproximada');
  });

  it('dice cómo usarlo, en texto', () => {
    expect(codigo).toContain('Pellizca para acercar');
  });
});

describe('FormularioHallazgo', () => {
  const codigo = sinComentarios(leer('./FormularioHallazgo.tsx'));

  it('las reglas salen del dominio: tipos del enum, cuadrícula, validación y entrada al servidor', () => {
    for (const f of ['OPCIONES_TIPO', 'CELDAS', 'validarFormularioHallazgo', 'construirEntradaHallazgo', 'LIMITE_COMENTARIO']) expect(codigo, f).toContain(f);
  });

  it('foto, tipo y parte de la foto son menús desplegables (no filas de botones sueltos)', () => {
    expect(codigo.match(/<SelectorDesplegable/g)?.length).toBe(3);
    expect(codigo).not.toContain('accessibilityRole="radio"');
    expect(codigo).toContain('etiqueta="¿En qué foto se ve?"');
    expect(codigo).toContain('etiqueta="Tipo de daño"');
    expect(codigo).toContain('etiqueta="Parte de la foto (aproximada, opcional)"');
  });

  it('las opciones salen del dominio y la parte de la foto se puede quitar con «Sin parte»', () => {
    expect(codigo).toContain('OPCIONES_TIPO');
    expect(codigo).toContain('CELDAS');
    expect(codigo).toContain('Sin parte (sin ubicar)');
    expect(codigo).toContain('textoSinElegir=');
  });

  it('el formulario va plano, sin tarjeta con borde alrededor (como el resto de las pantallas de la app)', () => {
    expect(codigo).not.toMatch(/caja:\s*\{[^}]*(borderWidth|backgroundColor)/);
  });

  it('la zona es opcional y aproximada, y se puede quitar tocando otra vez la parte elegida', () => {
    expect(codigo).toContain('aproximada, opcional');
    expect(codigo).toContain('permitirQuitar');
  });

  it('el comentario tiene tope y el formulario muestra el error de validación solo tras intentar guardar', () => {
    expect(codigo).toContain('maxLength={LIMITE_COMENTARIO}');
    expect(codigo).toMatch(/intentado && errorDeFormulario/);
    expect(codigo).toContain('Guardar hallazgo');
    expect(codigo).toContain('Cancelar');
  });

  it('no guarda dos veces: el botón queda en «cargando» mientras guarda', () => {
    expect(codigo).toContain('cargando={guardando}');
  });
});

describe('SelectorDesplegable', () => {
  const codigo = sinComentarios(leer('./SelectorDesplegable.tsx'));

  it('el botón del menú es accesible, anuncia si está abierto y mide al menos 44 dp', () => {
    expect(codigo).toContain('accessibilityRole="combobox"');
    expect(codigo).toContain('accessibilityState={{ expanded: abierto }}');
    expect(codigo).toContain('accessibilityLabel={`${etiqueta}: ${textoVisible}`}');
    expect(codigo).toMatch(/cabecera:\s*\{[^}]*minHeight:\s*52/);
  });

  it('cada opción es un radio de al menos 44 dp que anuncia si está elegida, y al elegir el menú se cierra', () => {
    expect(codigo).toContain('accessibilityRole="radio"');
    expect(codigo).toContain('accessibilityState={{ selected: elegida }}');
    expect(codigo).toMatch(/opcion:\s*\{[^}]*minHeight:\s*44/);
    expect(codigo).toContain('setAbierto(false)');
  });

  it('la lista se abre en una hoja sobre la pantalla (Modal): no empuja ni mueve el contenido de abajo, y se cierra tocando fuera o con «atrás»', () => {
    expect(codigo).toContain('<Modal');
    expect(codigo).toContain('transparent');
    expect(codigo).toContain('onRequestClose={() => setAbierto(false)}');
    expect(codigo).toContain('accessibilityLabel="Cerrar la lista"');
  });

  it('con muchas opciones la lista se desplaza dentro de una altura máxima (no alarga toda la pantalla)', () => {
    expect(codigo).toMatch(/maxHeight:\s*\d+/);
    expect(codigo).toContain('nestedScrollEnabled');
  });
});

describe('ruta /reporte-inicial/[servicioId]', () => {
  const codigo = sinComentarios(leer('../../../app/reporte-inicial/[servicioId].tsx'));

  it('usa los hooks del reporte, las acciones y las piezas', () => {
    expect(codigo).toContain('useReporteInicial(');
    expect(codigo).toContain('useAccionesReporte(');
    expect(codigo).toContain('accionesConductor(');
    for (const p of ['<FotoConZonas', '<ListaHallazgos', '<FormularioHallazgo']) expect(codigo, p).toContain(p);
  });

  it('al inicio, antes de las fotos, avisa que las zonas de la IA son aproximadas y que se lea la descripción (solo si hay hallazgos de IA)', () => {
    expect(codigo).toMatch(/hayHallazgosDeIa\(vista\.hallazgos\)[\s\S]{0,120}<Aviso tipo="info" texto=\{TEXTO_ZONAS_APROXIMADAS\}/);
    expect(codigo.indexOf('TEXTO_ZONAS_APROXIMADAS}')).toBeLessThan(codigo.indexOf('vista.fotos.map('));
  });

  it('los hallazgos de cada foto se muestran DEBAJO de esa foto (no en una lista larga al final): el conductor no tiene que subir y bajar', () => {
    const bloque = /vista\.fotos\.map\(\(foto\) => \([\s\S]*?<FotoConZonas[\s\S]*?<ListaHallazgos[\s\S]*?fotoId=\{foto\.fotoId\}[\s\S]*?\)\)/.exec(codigo);
    expect(bloque, 'ListaHallazgos con fotoId dentro del recorrido de las fotos').not.toBeNull();
    expect(codigo.match(/<ListaHallazgos/g)).toHaveLength(1);
    // cada lista por foto conserva la auditoría (confirmar / descartar) y el número global de la zona
    expect(bloque![0]).toContain('onConfirmar=');
    expect(bloque![0]).toContain('onDescartar=');
    expect(bloque![0]).toContain('hallazgos={vista.hallazgos}');
  });

  it('qué botones hay y por qué sale del dominio: «Enviar al cliente» deshabilitado con el motivo, «Ajustar» solo con discrepancia', () => {
    expect(codigo).toContain('a.enviar.visible');
    expect(codigo).toContain('deshabilitado={!a.enviar.habilitado}');
    expect(codigo).toContain('a.enviar.motivo');
    expect(codigo).toContain('a.ajustar.visible');
    expect(codigo).toContain('Ajustar el reporte');
    expect(codigo).toContain('Agregar hallazgo');
  });

  it('pide confirmación antes de enviar (después no se pueden cambiar los hallazgos)', () => {
    expect(codigo).toContain('Alert.alert(');
    expect(codigo).toMatch(/Después de enviarlo no podrás cambiar los hallazgos/);
  });

  it('tiene estado de carga y de error con «Reintentar», y avisa cuando no hay conexión', () => {
    expect(codigo).toContain('ActivityIndicator');
    expect(codigo).toContain('Reintentar');
    expect(codigo).toContain("carga.estado === 'error'");
    expect(codigo).toContain('carga.sinConexion');
  });

  it('en modo consulta (el servicio ya no está en inspección inicial) no deja editar ni enviar', () => {
    expect(codigo).toContain('carga.soloLectura');
    expect(codigo.match(/puedeEditar/g)?.length).toBeGreaterThanOrEqual(5);
  });

  it('marca el aviso como visto UNA vez por reporte al ver la respuesta del cliente (RH15-78)', () => {
    expect(codigo).toContain('reporteApi.marcarVisto(');
    expect(codigo).toMatch(/vistoDe\.current === vista\.id/);
    expect(codigo).toMatch(/vista\.estado !== 'aceptado' && vista\.estado !== 'con_discrepancia'/);
  });

  it('muestra lo que dijo el cliente (comentario de la respuesta y de la ronda anterior)', () => {
    expect(codigo).toContain('a.comentarioAnterior');
    expect(codigo).toContain('vista.respuesta?.comentario');
  });

  it('«Llevar al lavadero» NO está en esta pantalla: vive en la tarjeta del servicio', () => {
    expect(codigo).not.toMatch(/Llevar al lavadero/);
    expect(codigo).not.toMatch(/en_camino_lavadero|\/transicion/);
  });

  it('los botones ocupan todo el ancho: el contenido va en un bloque estirado', () => {
    expect(codigo).toContain("bloque: { alignSelf: 'stretch'");
  });

  it('la pantalla del reporte NO gira sola: es siempre vertical', () => {
    expect(codigo).not.toMatch(/useOrientacionCaptura|ScreenOrientation/);
  });
});

describe('registro de la ruta y entrada desde la inspección (cambios mínimos a archivos de HU13)', () => {
  const layout = sinComentarios(leer('../../../app/_layout.tsx'));
  const inspeccion = sinComentarios(leer('../../../app/inspeccion/[servicioId].tsx'));
  const resumen = sinComentarios(leer('../../inspeccion/presentation/ResumenInspeccion.tsx'));

  it('la ruta del reporte vive dentro de la guarda de «conSesion»', () => {
    const guarda = /<Stack\.Protected guard=\{estado === 'conSesion'\}>([\s\S]*?)<\/Stack\.Protected>/.exec(layout);
    expect(guarda).not.toBeNull();
    expect(guarda![1]).toContain('name="reporte-inicial/[servicioId]"');
  });

  it('al cerrar la inspección se abre el reporte, y con la inspección ya cerrada hay un botón para elaborarlo', () => {
    expect(inspeccion).toContain('abrirReporte()');
    expect(inspeccion).toContain('onAbrirReporte={abrirReporte}');
    expect(inspeccion).toContain('`/reporte-inicial/${encodeURIComponent(id)}` as Href');
    expect(resumen).toContain('Elaborar reporte de estado inicial');
    expect(resumen).toContain('onAbrirReporte');
  });
});
