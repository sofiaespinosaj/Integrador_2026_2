import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · T39, T40, T41 · RH15-28…32, RH15-36, RH15-47, RH15-48, RH15-64…68, RH15-72. No hay librería de pruebas de componentes: este contrato lee el código de la pantalla del
// cliente, de su banner y del botón «Llevar al lavadero», y fija las reglas de interfaz que no deben romperse por descuido.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) =>
  codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const PANTALLAS = [
  ['MarcaHallazgo', './MarcaHallazgo.tsx'],
  ['BannerReportePendiente', './BannerReportePendiente.tsx'],
  ['ruta del cliente /servicios/[id]/reporte', '../../../app/(app)/servicios/[id]/reporte.tsx'],
] as const;

describe.each(PANTALLAS)('%s: reglas de interfaz', (_n, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('colores y tipografía salen del tema: ningún hexadecimal ni fontSize escrito a mano', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).not.toMatch(/fontSize\s*:/);
    expect(codigo).not.toMatch(/rgba?\(/);
    expect(codigo).toContain("from '@/core/ui/tema'");
  });

  it('no usa el reloj del teléfono, no escribe en la consola, no muestra valores técnicos ni el rol', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
    expect(codigo).not.toMatch(/\{\s*(String\()?(error|e|err)\.(stack|name)\b/);
    expect(codigo).not.toMatch(/JSON\.stringify\s*\(/);
    expect(codigo).not.toMatch(/user\??\.role|\.role\b/);
  });
});

describe('MarcaHallazgo (la marca del cliente en un hallazgo)', () => {
  const codigo = sinComentarios(leer('./MarcaHallazgo.tsx'));

  it('«No coincide» es un interruptor accesible con estado, texto visible y al menos 44 dp', () => {
    expect(codigo).toContain('accessibilityRole="switch"');
    expect(codigo).toContain('accessibilityState={{ checked: marca.noCoincide }}');
    expect(codigo).toContain('No coincide');
    expect(codigo).toMatch(/interruptor:\s*\{[^}]*minHeight:\s*44/);
  });

  it('el comentario tiene tope (280) y su etiqueta accesible empieza por el texto visible', () => {
    expect(codigo).toContain('maxLength={LIMITE_COMENTARIO_HALLAZGO}');
    expect(codigo).toContain('Comentario');
  });

  it('en iOS con modo oscuro el texto y la ayuda del comentario se leen: colores fijados (texto, ayuda y teclado claro)', () => {
    expect(codigo).toContain('placeholderTextColor={colores.textoSuave}');
    expect(codigo).toContain('keyboardAppearance="light"');
    expect(codigo).toMatch(/comentario:\s*\{[^}]*color:\s*colores\.texto/);
  });
});

describe('pantalla del cliente', () => {
  const codigo = sinComentarios(leer('../../../app/(app)/servicios/[id]/reporte.tsx'));

  it('lee el reporte con el cliente y usa las piezas compartidas (fotos con zonas aproximadas y lista de hallazgos como alternativa en texto)', () => {
    expect(codigo).toContain('reporteApi.obtener(');
    for (const p of ['<FotoConZonas', '<ListaHallazgos', '<MarcaHallazgo', '<FormularioHallazgo']) expect(codigo, p).toContain(p);
  });

  it('sin el recuadro blanco que envolvía todo: la pantalla usa el fondo de la app (sinTarjeta), como la del conductor', () => {
    expect(codigo).toMatch(/<FondoLavado[^>]*sinTarjeta/);
  });

  it('los daños de cada foto van DEBAJO de esa foto (con su «No coincide»), no en una lista al final', () => {
    const bloque = /vista\.fotos\.map\(\(foto\) => \([\s\S]*?<FotoConZonas[\s\S]*?<ListaHallazgos[\s\S]*?fotoId=\{foto\.fotoId\}[\s\S]*?\)\)/.exec(codigo);
    expect(bloque, 'ListaHallazgos con fotoId dentro del recorrido de las fotos').not.toBeNull();
    expect(bloque![0]).toContain('paraCliente');
    expect(bloque![0]).toContain('<MarcaHallazgo');
    expect(codigo.match(/<ListaHallazgos/g)).toHaveLength(1);
  });

  it('más amable: pasos cortos para revisar, un resumen en palabras y textos sencillos', () => {
    expect(codigo).toContain('PASOS_REVISION_CLIENTE');
    expect(codigo).toContain('resumenParaCliente(vista.hallazgos)');
    expect(codigo).toContain('Agregar un daño que no aparece');
    expect(codigo).toContain('Tu respuesta');
  });

  it('el cliente NUNCA audita ni envía: la lista no es auditable y no usa las acciones del conductor', () => {
    expect(codigo).toContain('auditable={false}');
    expect(codigo).not.toMatch(/useAccionesReporte|\.auditarHallazgo\(|\.enviar\(|\.ajustar\(|\.crear\(/);
  });

  it('responde con el hook (valida y evita el doble toque) y pide confirmación antes de aceptar', () => {
    expect(codigo).toContain('useResponderReporte(');
    expect(codigo).toContain('Alert.alert(');
    expect(codigo).toContain('Aceptar el reporte');
    expect(codigo).toContain('No estoy de acuerdo');
  });

  it('los botones de responder solo existen con el reporte esperando su respuesta (enviado al cliente)', () => {
    expect(codigo).toContain("vista.estado === 'enviado_cliente'");
    expect(codigo).toContain('puedeResponder');
  });

  it('el texto del estado sale del dominio y no muestra nada técnico', () => {
    expect(codigo).toContain('textoEstadoParaCliente(');
    expect(codigo).not.toMatch(/banda|confianza|proveedor|modelo|tokens/i);
  });

  it('«Todavía no hay reporte» (no disponible) y los estados de carga, error con «Reintentar» y sin conexión', () => {
    expect(codigo).toContain('disponible');
    expect(codigo).toContain('ActivityIndicator');
    expect(codigo).toContain('Reintentar');
  });

  it('lo que agrega el cliente se queda en el borrador hasta responder (no hay endpoint de agregar suelto)', () => {
    expect(codigo).toContain('agregados');
    expect(codigo).not.toContain('agregarHallazgo(');
  });

  it('el comentario general tiene tope (500)', () => {
    expect(codigo).toContain('maxLength={LIMITE_COMENTARIO_GENERAL}');
  });

  it('los botones ocupan todo el ancho: el contenido va en un bloque estirado', () => {
    expect(codigo).toContain("bloque: { alignSelf: 'stretch'");
  });
});

describe('banner del reporte pendiente (T40)', () => {
  const banner = sinComentarios(leer('./BannerReportePendiente.tsx'));
  const detalle = sinComentarios(leer('../../../app/(app)/servicios/[id]/index.tsx'));
  const home = sinComentarios(leer('../../home/presentation/HomeCliente.tsx'));

  it('es un botón accesible de al menos 44 dp con etiqueta que EMPIEZA por el texto visible, y no pinta nada sin pendientes', () => {
    expect(banner).toContain('accessibilityRole="button"');
    expect(banner).toContain('accessibilityLabel={`${texto} Toca para revisarlo.`}');
    expect(banner).toMatch(/aviso:\s*\{[^}]*minHeight:\s*(44|48|56)/);
    expect(banner).toMatch(/if \(!pendiente\) return null/);
  });

  it('el detalle del servicio del CLIENTE muestra el banner de ese servicio y lo abre en la pantalla del reporte', () => {
    expect(detalle).toContain('<BannerReportePendiente');
    expect(detalle).toContain('usePendientesReporte(!esConductor)');
    expect(detalle).toContain('/servicios/${encodeURIComponent(');
    expect(detalle).toContain('/reporte`');
  });

  it('el inicio del cliente muestra el banner y activa el recordatorio de 10 minutos solo si hay pendientes', () => {
    expect(home).toContain('<BannerReportePendiente');
    expect(home).toContain('usePendientesReporte(true)');
    expect(home).toContain('useRecordatorioReporte(pendientes.length > 0');
  });
});

describe('botón «Llevar al lavadero» (T41)', () => {
  const tarjeta = sinComentarios(leer('../../conductor/presentation/ModuloServiciosAsignados.tsx'));
  const panel = sinComentarios(leer('../../conductor/presentation/PanelConductor.tsx'));
  const hook = sinComentarios(leer('../application/useLlevarAlLavadero.ts'));
  const api = sinComentarios(leer('../infrastructure/reporteApi.ts'));

  it('está VISIBLE siempre con la inspección cerrada y el reporte conocido, y deshabilitado con el motivo hasta que el reporte esté aceptado', () => {
    expect(tarjeta).toContain('motivoLlevarAlLavadero(');
    expect(tarjeta).toContain('Llevar al lavadero');
    expect(tarjeta).toContain('disabled={!paso.habilitado');
    expect(tarjeta).toContain('paso.motivo');
  });

  it('es un botón accesible de al menos 44 dp con etiqueta que EMPIEZA por el texto visible', () => {
    expect(tarjeta).toContain('accessibilityRole="button"');
    expect(tarjeta).toContain('accessibilityLabel={`Llevar al lavadero. ${paso.motivo ?? ');
    expect(tarjeta).toMatch(/botonLavadero:\s*\{[^}]*minHeight:\s*(44|48|56)/);
  });

  it('habilitado llama a la transición de la HU09 (en_camino_lavadero) y el 409 del servidor se muestra en español', () => {
    expect(api).toContain("estadoEsperado: 'inspeccion_inicial'");
    expect(api).toContain("estadoDestino: 'en_camino_lavadero'");
    expect(api).toContain('/transicion');
    expect(hook).toContain('llevarAlLavadero(');
    expect(hook).toContain('e instanceof ErrorReporteApp ? e.message : MENSAJE_GENERICO');
  });

  it('se protege del doble toque con una referencia', () => {
    expect(hook).toMatch(/enCurso\s*=\s*useRef\(false\)/);
    expect(hook).toMatch(/if \(enCurso\.current\) return/);
  });

  it('el panel lo conecta, y tras mover el servicio recarga el servicio activo', () => {
    expect(panel).toContain('useLlevarAlLavadero(');
    expect(panel).toContain('onPressLlevarAlLavadero');
    expect(panel).toContain('cargarServicioActivo');
  });
});
