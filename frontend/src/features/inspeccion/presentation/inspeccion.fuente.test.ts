import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SILUETAS } from '../domain/tipos';
import { dibujoDe } from './siluetas-trazos';

// HU13 · T44–T49 · RF-44…RF-48. No hay librería de pruebas de componentes: este contrato lee el código de las pantallas de la
// inspección y fija las reglas de interfaz que no deben romperse por descuido (tema, tipografía, reloj, objetivos táctiles,
// textos, doble toque, cámara).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const PANTALLAS = [
  ['SiluetaAngulo', './SiluetaAngulo.tsx'],
  ['ListaAngulos', './ListaAngulos.tsx'],
  ['CapturaAngulo', './CapturaAngulo.tsx'],
  ['RevisionToma', './RevisionToma.tsx'],
  ['ResumenInspeccion', './ResumenInspeccion.tsx'],
  ['ruta /inspeccion/[servicioId]', '../../../app/inspeccion/[servicioId].tsx'],
] as const;

describe.each(PANTALLAS)('%s: reglas de interfaz', (_nombre, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('colores y tipografía salen del tema: ningún hexadecimal ni fontSize escrito a mano', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).not.toMatch(/fontSize\s*:/);
    expect(codigo).not.toMatch(/rgba?\(/);
  });

  it('no usa el reloj del teléfono: las horas las pone el servidor', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
  });

  it('no escribe nada en la consola ni en logs (una foto o una ruta podrían filtrarse)', () => {
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
  });

  it('no deja pasar valores técnicos a pantalla', () => {
    expect(codigo).not.toMatch(/\{\s*(String\()?(error|e|err)\.(stack|name)\b/);
    expect(codigo).not.toMatch(/JSON\.stringify\s*\(/);
  });

  it('no muestra el rol de la persona', () => {
    expect(codigo).not.toMatch(/user\??\.role|\.role\b/);
  });
});

describe('SiluetaAngulo', () => {
  const codigo = sinComentarios(leer('./SiluetaAngulo.tsx'));

  it('dibuja cada una de las 8 siluetas de la plantilla con react-native-svg a partir de los trazos', () => {
    const trazos = sinComentarios(leer('./siluetas-trazos.ts'));
    for (const s of SILUETAS) expect(trazos, s).toContain(`case '${s}'`);
    expect(codigo).toContain("from 'react-native-svg'");
    expect(codigo).toContain("from '@/core/ui/tema'");
    expect(codigo).toContain('colores.');
    expect(trazos).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  });

  it('cada silueta tiene lienzo y trazos propios', () => {
    for (const s of SILUETAS) {
      const d = dibujoDe(s);
      expect(d.ancho, s).toBeGreaterThan(0);
      expect(d.alto, s).toBeGreaterThan(0);
      expect(d.trazos.length, s).toBeGreaterThan(3);
    }
  });

  it('es solo una guía: no recibe eventos táctiles', () => {
    expect(codigo).toContain('pointerEvents="none"');
  });
});

describe('ListaAngulos', () => {
  const codigo = sinComentarios(leer('./ListaAngulos.tsx'));

  it('los textos salen del dominio (avance, título e intento), sin cifras escritas a mano', () => {
    expect(codigo).toContain('etiquetaAvance');
    expect(codigo).toContain('tituloAngulo');
    expect(codigo).toContain('resumenDeAvance');
    expect(codigo).toContain('textoAdvertencias');
  });

  it('cada fila es un botón accesible de al menos 44 dp', () => {
    expect(codigo).toMatch(/minHeight:\s*(44|48|56|64)/);
    expect(codigo).toContain('accessibilityRole="button"');
    expect(codigo).toContain('accessibilityLabel');
  });

  it('una foto confirmada se pinta de azul (el tema) con texto claro', () => {
    expect(codigo).toMatch(/filaHecha:\s*\{[^}]*backgroundColor:\s*colores\.azul\b/);
  });

  it('una foto ya confirmada se ve «hecha» y no es tocable: repetirla es un botón aparte', () => {
    expect(codigo).toContain('estaHecha');
    expect(codigo).toContain('Repetir');
    expect(codigo).toContain('onRepetir');
    expect(codigo).toMatch(/if \(hecha\) \{[\s\S]*?<View key=\{angulo\.id\}/);
  });

  it('usa tipografia del tema y marca los obligatorios', () => {
    expect(codigo).toContain('tipografia.');
    expect(codigo).toContain('obligatorio');
  });
});

describe('CapturaAngulo', () => {
  const codigo = sinComentarios(leer('./CapturaAngulo.tsx'));

  it('usa expo-camera y captura con las opciones del módulo (skipProcessing:false, sin EXIF)', () => {
    expect(codigo).toContain("from 'expo-camera'");
    expect(codigo).toContain('OPCIONES_CAPTURA');
    expect(codigo).not.toMatch(/skipProcessing:\s*true/);
  });

  it('pide permiso de cámara y explica qué pasa si se niega', () => {
    expect(codigo).toContain('useCameraPermissions');
    expect(codigo).toContain('Permitir cámara');
  });

  it('protege contra el doble toque con una referencia y deshabilita el obturador mientras sube', () => {
    expect(codigo).toMatch(/capturando\s*=\s*useRef/);
    expect(codigo).toMatch(/if\s*\(capturando\.current\)\s*return/);
  });

  it('muestra preparando, subiendo con el número de intento, error con «Reintentar» y «Tomar otra»', () => {
    expect(codigo).toContain('ActivityIndicator');
    expect(codigo).toContain('Reintentar');
    expect(codigo).toContain('Tomar otra');
    expect(codigo).toContain("fase === 'subiendo'");
    expect(codigo).toContain("fase === 'error'");
  });

  it('muestra la silueta y la instrucción del ángulo', () => {
    expect(codigo).toContain('<SiluetaAngulo');
    expect(codigo).toContain('angulo.instruccion');
  });

  it('con el celular de lado pone la instrucción y el obturador en un panel a la derecha (no fuerza el giro)', () => {
    expect(codigo).toContain('useWindowDimensions');
    expect(codigo).toContain('PANEL_LATERAL');
    expect(codigo).toContain('anchoPanel');
    expect(codigo).not.toContain('useOrientacionCaptura');
  });

  it('respeta el área segura', () => {
    expect(codigo).toContain('useSafeAreaInsets');
  });

  it('ofrece una linterna (enableTorch de expo-camera, sin dependencias nuevas) apagada al inicio y apagada mientras se prepara o sube la foto', () => {
    expect(codigo).toMatch(/const \[linterna, setLinterna\] = useState\(false\)/);
    expect(codigo).toMatch(/enableTorch=\{linterna && !mostrandoResultado\}/);
  });

  it('el botón de la linterna es un interruptor accesible con estado, texto visible y al menos 44 dp', () => {
    expect(codigo).toContain('accessibilityRole="switch"');
    expect(codigo).toContain('accessibilityState={{ checked: linterna }}');
    expect(codigo).toContain('accessibilityLabel="Linterna"');
    expect(codigo).toMatch(/linterna:\s*\{[^}]*minHeight:\s*44/);
    expect(codigo).toMatch(/linterna:\s*\{[^}]*minWidth:\s*44/);
    expect(codigo).toContain('flashlight');
  });

  it('la linterna está disponible con el celular vertical y horizontal', () => {
    expect(codigo.match(/\{botonLinterna\}/g)?.length).toBe(2);
  });

  it('avisa que hay que girar el celular y activar el giro de la pantalla, con el texto del dominio y según la plataforma', () => {
    expect(codigo).toContain('textoRotacion(angulo.orientacion, Platform.OS)');
    expect(codigo).not.toContain('Sostén el celular en horizontal');
  });

  it('el aviso de giro solo se muestra con el celular en vertical (en horizontal ya no hace falta)', () => {
    const horizontal = codigo.slice(codigo.indexOf('{horizontal ? ('), codigo.indexOf(') : ('));
    expect(horizontal).not.toContain('avisoGiro');
    expect(codigo).toMatch(/avisoGiro\s*&&/);
  });
});

describe('RevisionToma', () => {
  const codigo = sinComentarios(leer('./RevisionToma.tsx'));

  it('confirmar con avisos exige la aceptación explícita y la manda como true', () => {
    expect(codigo).toContain('textoAdvertencias');
    expect(codigo).toContain('Usar de todas formas');
    expect(codigo).toMatch(/inspeccionApi\.confirmar\(\s*servicioId,\s*toma\.id,\s*(aceptar|conAdvertencias|true)/);
  });

  it('usa el encabezado azul de la app (FondoLavado) y vuelve con la flecha', () => {
    expect(codigo).toContain('<FondoLavado');
    expect(codigo).toContain('onVolver=');
  });

  it('ofrece «Se ve clara» y «Repetir foto», y «Repetir» es lo primero que alcanza el lector de pantalla', () => {
    expect(codigo).toContain('Se ve clara');
    expect(codigo).toContain('Repetir foto');
    expect(codigo.indexOf('Repetir foto')).toBeLessThan(codigo.indexOf('Se ve clara'));
  });

  it('muestra la foto local o, si se retoma, la URL firmada (nunca una ruta de Storage)', () => {
    expect(codigo).toContain('inspeccionApi.url(');
    expect(codigo).not.toMatch(/foto_url|inspecciones-fotos/);
  });

  it('protege contra el doble toque', () => {
    expect(codigo).toMatch(/enviando\s*=\s*useRef/);
    expect(codigo).toMatch(/if\s*\(enviando\.current\)\s*return/);
  });
});

describe('ResumenInspeccion', () => {
  const codigo = sinComentarios(leer('./ResumenInspeccion.tsx'));

  it('cierra con inspeccionApi.cerrar y no repite la lista de ángulos que faltan (la lista ya los marca)', () => {
    expect(codigo).toContain('inspeccionApi.cerrar(');
    expect(codigo).not.toContain('Faltan por confirmar');
    expect(codigo).not.toContain('faltan');
  });

  it('el botón de cerrar solo está activo con puedeCerrar y no se puede pulsar dos veces', () => {
    expect(codigo).toContain('puedeCerrar');
    expect(codigo).toMatch(/enviando\s*=\s*useRef/);
  });

  it('avisa con honestidad que cerrar no equivale a que el cliente acepte el reporte', () => {
    expect(codigo).toMatch(/cliente/i);
  });
});

describe('ruta /inspeccion/[servicioId]', () => {
  const codigo = sinComentarios(leer('../../../app/inspeccion/[servicioId].tsx'));

  it('usa los hooks de la inspección y las pantallas', () => {
    expect(codigo).toContain('useInspeccion(');
    expect(codigo).toContain('useSubirToma(');
    for (const p of ['<ListaAngulos', '<CapturaAngulo', '<RevisionToma', '<ResumenInspeccion']) expect(codigo, p).toContain(p);
  });

  it('ofrece «Iniciar inspección» (transición de HU09) solo si el servicio está en en_camino_recogida', () => {
    expect(codigo).toContain('Iniciar inspección');
    expect(codigo).toContain("'en_camino_recogida'");
    expect(codigo).toContain('inspeccionApi.iniciar(');
  });

  it('tiene estado de carga y de error con «Reintentar»', () => {
    expect(codigo).toContain('ActivityIndicator');
    expect(codigo).toContain('Reintentar');
    expect(codigo).toContain("estado === 'error'");
  });

  it('los botones ocupan todo el ancho (no se encogen al texto): el contenido centrado va en un bloque estirado', () => {
    expect(codigo).toContain("bloque: { alignSelf: 'stretch'");
    expect(codigo.match(/<View style=\{styles\.bloque\}>/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('la pantalla gira sola con el celular solo al capturar o revisar; la lista es siempre vertical y al salir vuelve a vertical', () => {
    expect(codigo).toContain("useOrientacionCaptura(pantalla !== 'lista')");
    const hook = sinComentarios(leer('../application/useOrientacionCaptura.ts'));
    expect(hook).toContain('OrientationLock.DEFAULT');
    expect(hook).not.toContain('OrientationLock.LANDSCAPE');
    expect(hook).toMatch(/\(\) => \(\) => \{[\s\S]*OrientationLock\.PORTRAIT_UP/);
  });

  it('el botón de atrás del sistema vuelve a la lista antes de salir de la inspección', () => {
    expect(codigo).toContain('BackHandler');
  });
});

describe('registro de la ruta (cambio mínimo a _layout.tsx)', () => {
  const layout = sinComentarios(leer('../../../app/_layout.tsx'));

  it('la ruta de la inspección vive dentro de la guarda de «conSesion»', () => {
    const guarda = /<Stack\.Protected guard=\{estado === 'conSesion'\}>([\s\S]*?)<\/Stack\.Protected>/.exec(layout);
    expect(guarda).not.toBeNull();
    expect(guarda![1]).toContain('name="inspeccion/[servicioId]"');
  });
});
