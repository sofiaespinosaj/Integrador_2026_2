import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU19 · T38 · RH19-28. Contrato de fuente de la pantalla del conductor: usa el tema, los botones son táctiles (≥ 44 dp), el texto accesible empieza por el visible y
// nada técnico ni del teléfono llega a la vista. No hay librería de pruebas de componentes: se lee el código.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const ARCHIVOS = [
  ['FotoDelPar', './FotoDelPar.tsx'],
  ['FilaDiferencia', './FilaDiferencia.tsx'],
  ['FormularioDiferencia', './FormularioDiferencia.tsx'],
  ['TarjetaAngulo', './TarjetaAngulo.tsx'],
  ['pantalla', '../../../app/reporte-comparativo/[servicioId].tsx'],
] as const;

describe.each(ARCHIVOS)('%s', (_nombre, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('usa el tema: sin colores ni tamaños de letra sueltos', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b|fontSize\s*:|rgba?\(/);
  });

  it('no usa el reloj del teléfono, la consola ni guarda nada en el teléfono', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|console\.(log|warn|error|info)\s*\(|AsyncStorage|SecureStore|localStorage/);
  });

  it('no muestra valores técnicos', () => {
    expect(codigo).not.toMatch(/JSON\.stringify|\.stack\b|\.confianza\b/);
  });

  it('no dice «fotos finales» fuera de la inspección final (CA-25)', () => {
    expect(codigo).not.toMatch(/fotos finales/i);
  });
});

describe('FilaDiferencia', () => {
  const codigo = sinComentarios(leer('./FilaDiferencia.tsx'));
  it('botones de al menos 44 dp con etiqueta accesible, y la etiqueta del bloque de texto viene del dominio', () => {
    expect(codigo).toMatch(/boton:\s*\{[^}]*minHeight:\s*44/);
    expect(codigo).toContain('accessibilityRole="button"');
    expect(codigo).toContain('etiquetaAccesibleDiferencia(');
  });
  it('la banda baja se distingue con ícono y texto, y solo se pinta la banda (nunca la confianza)', () => {
    expect(codigo).toContain('alert-circle-outline');
    expect(codigo).toContain('d.textoBanda');
  });
});

describe('el «ocupado» es por objetivo (no un solo estado para toda la pantalla)', () => {
  const pantalla = sinComentarios(leer('../../../app/reporte-comparativo/[servicioId].tsx'));
  const tarjeta = sinComentarios(leer('./TarjetaAngulo.tsx'));
  const fila = sinComentarios(leer('./FilaDiferencia.tsx'));

  it('la pantalla pasa a cada tarjeta SOLO el estado de su ángulo y de sus diferencias, nunca el booleano global', () => {
    expect(pantalla).toContain('ocupadoAngulo={acciones.estaOcupado(claveAngulo(ang.angulo))}');
    expect(pantalla).toContain('ocupadoDiferencia={(diferenciaId) => acciones.estaOcupado(claveDiferencia(diferenciaId))}');
    expect(pantalla).not.toMatch(/ocupado=\{acciones\.ocupado\}/);
    expect(pantalla).toContain('guardando={acciones.estaOcupado(claveAngulo(ang.angulo))}');
  });

  it('las acciones masivas se bloquean con cualquier acción en curso y solo la tocada muestra el indicador', () => {
    expect(pantalla).toContain('deshabilitado={acciones.ocupado}');
    expect(pantalla).toContain('acciones.enCurso(CLAVE_MASIVA_SIN_DIFERENCIAS)');
    expect(pantalla).toContain('acciones.enCurso(CLAVE_MASIVA_CONFIRMAR)');
  });

  it('en la tarjeta, la marca desactiva solo su ángulo y el indicador va solo en el botón de marca tocado', () => {
    expect(tarjeta).toContain('ocupadoDiferencia(d.id)');
    expect(tarjeta).toContain('cargando={ocupadoAngulo && marcando}');
    expect(tarjeta).not.toMatch(/ocupado[^A-Za-z]/);
  });

  it('los botones de marca llevan su propia key y salen de botonDeMarca (el botón no puede desaparecer al alternar)', () => {
    expect(tarjeta).toContain('botonDeMarca(angulo)');
    expect(tarjeta).toContain('key="quitar-marca"');
    expect(tarjeta).toContain('key="poner-marca"');
  });

  it('en la fila, solo el botón tocado se anuncia «ocupado» y los táctiles siguen siendo de 44 dp', () => {
    expect(fila).toContain('busy: enCurso');
    expect(fila).toContain('enCurso={cargando(');
    expect(fila).toContain('ActivityIndicator');
    expect(fila).toMatch(/boton:\s*\{[^}]*minHeight:\s*44/);
  });
});

describe('FotoDelPar', () => {
  const codigo = sinComentarios(leer('./FotoDelPar.tsx'));
  it('pide la URL firmada por id y ofrece verla en grande', () => {
    expect(codigo).toContain('useUrlFotoComparativo(');
    expect(codigo).toContain('VisorFoto');
    expect(codigo).toMatch(/accessibilityLabel=\{`Ver en grande/);
  });
});

describe('pantalla del conductor', () => {
  const codigo = sinComentarios(leer('../../../app/reporte-comparativo/[servicioId].tsx'));
  it('decide los botones con el dominio y confirma antes de lo irreversible', () => {
    expect(codigo).toContain('accionesComparativo(vista)');
    expect(codigo).toMatch(/Alert\.alert\('Confirmar el reporte'/);
    expect(codigo).toContain('textoPorcentaje(');
  });
  it('el aviso de la IA solo sale cuando el modo es IA', () => {
    expect(codigo).toMatch(/vista\.modo === 'ia'[^]{0,80}AVISO_IA_CONDUCTOR/);
  });
});

describe('T39: entrada desde el panel del conductor', () => {
  const panel = sinComentarios(leer('../../conductor/presentation/PanelConductor.tsx'));
  const tarjeta = sinComentarios(leer('../../conductor/presentation/ModuloServiciosAsignados.tsx'));
  const layout = sinComentarios(leer('../../../app/_layout.tsx'));

  it('ya no queda el modal «Próximamente… (HU19)»; el botón abre el reporte solo con la inspección final cerrada', () => {
    expect(panel).not.toMatch(/\(HU19\)/);
    expect(panel).toContain('/reporte-comparativo/${encodeURIComponent(servicioActivo.id)}');
    expect(panel).toMatch(/en_camino_regreso' && avanceFinal\.avance\?\.cerrada === true/);
  });

  it('la tarjeta lleva al reporte comparativo con su propio destino, y la ruta está registrada', () => {
    expect(tarjeta).toContain("accion.destino === 'reporte_comparativo'");
    expect(tarjeta).toContain('onPressReporteComparativo');
    expect(layout).toContain('reporte-comparativo/[servicioId]');
  });
});
