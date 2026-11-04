import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) =>
  codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('PantallaDetalleServicioConductor y migración de UI (HU16)', () => {
  const codigoPantalla = sinComentarios(leer('./PantallaDetalleServicioConductor.tsx'));
  const codigoPanel = sinComentarios(leer('./PanelConductor.tsx'));
  const codigoModal = sinComentarios(leer('./ModalDetalleServicioConductor.tsx'));

  it('PanelConductor ya no abre ModalDetalleServicioConductor sino que navega con router.push a /servicios/:id', () => {
    expect(codigoPanel).not.toContain('<ModalDetalleServicioConductor');
    expect(codigoPanel).toContain('router.push(`/(app)/servicios/${servicioActivo.id}');
  });

  it('ModalDetalleServicioConductor tiene eliminada toda lógica operativa de cámara, subida y transiciones', () => {
    expect(codigoModal).not.toContain('capturarFotoEvidencia');
    expect(codigoModal).not.toContain('subirEvidenciaLavadero');
    expect(codigoModal).not.toContain('useTransicionServicio');
    expect(codigoModal).not.toContain('iniciarLavadoServicio');
  });

  it('PantallaDetalleServicioConductor implementa el registro de llegada al lavadero en estado en_camino_lavadero', () => {
    expect(codigoPantalla).toContain("servicio.estado === 'en_camino_lavadero'");
    expect(codigoPantalla).toContain('Llegada al Lavadero Aliado');
    expect(codigoPantalla).toContain('Registrar llegada al lavadero');
    expect(codigoPantalla).toContain('handleRegistrarLlegadaLavadero');
  });

  it('PantallaDetalleServicioConductor implementa la captura inicial e inicio de lavado en estado en_lavadero', () => {
    expect(codigoPantalla).toContain("servicio.estado === 'en_lavadero'");
    expect(codigoPantalla).toContain('Evidencia Inicial del Lavado');
    expect(codigoPantalla).toContain('handleAbrirCamaraIniciarLavado');
    expect(codigoPantalla).toContain('handleAbrirGaleriaIniciarLavado');
  });

  it('PantallaDetalleServicioConductor implementa evidencias continuas (Max 8 fotos, Meta 2 videos) en lavado_en_proceso', () => {
    expect(codigoPantalla).toContain("servicio.estado === 'lavado_en_proceso'");
    expect(codigoPantalla).toContain('MAX_FOTOS = 8');
    expect(codigoPantalla).toContain('META_VIDEOS = 2');
    expect(codigoPantalla).toContain('Fotos: {totalFotos}/{MAX_FOTOS}');
    expect(codigoPantalla).toContain('Videos: {totalVideos}/{META_VIDEOS}');
    expect(codigoPantalla).toContain('handleTomarFotoAdicional');
    expect(codigoPantalla).toContain('handleGrabarVideoAdicional');
  });

  it('PantallaDetalleServicioConductor implementa el botón principal e independiente "Finalizar Lavado"', () => {
    expect(codigoPantalla).toContain('handlePulsarFinalizarLavado');
    expect(codigoPantalla).toContain('Finalizar Lavado (Foto Entrega)');
    expect(codigoPantalla).toContain('finalizarLavadoServicio');
  });

  it('elimina el botón suelto residual en estado en_camino_lavadero manteniendo solo el de la tarjeta', () => {
    expect(codigoPantalla).toContain("accionSiguiente && servicio.estado !== 'en_camino_lavadero'");
  });

  it('muestra el badge con la hora de ingreso confirmado en la tarjeta del lavadero aliado', () => {
    expect(codigoPantalla).toContain('✓ Ingreso confirmado:');
    expect(codigoPantalla).toContain('mostrarIngresoLavadero');
    expect(codigoPantalla).toContain('horaIngresoTexto');
  });

  it('pasa la prop tipo a ModalPreviewEvidencia para condicionar la vista entre foto y video', () => {
    expect(codigoPantalla).toContain('tipo={tipoEvidenciaPendiente}');
  });

  it('integra el ModalVisorEvidencias con miniaturas touchables y botón permanente Ver evidencias cargadas', () => {
    expect(codigoPantalla).toContain('<ModalVisorEvidencias');
    expect(codigoPantalla).toContain('handleAbrirVisorEvidencias');
    expect(codigoPantalla).toContain('Ver evidencias cargadas');
  });

  it('No contiene anidamientos ilegales de TouchableOpacity dentro de otros TouchableOpacity', () => {
    // Busca patrones ilegales de anidamiento de TouchableOpacity
    const touchablesAnidados = /<TouchableOpacity[\s\S]*?<TouchableOpacity/g.test(
      codigoPantalla.replace(/<TouchableOpacity[\s\S]*?<\/TouchableOpacity>/g, ''),
    );
    expect(touchablesAnidados).toBe(false);
  });

  it('PantallaDetalleServicioConductor implementa la sección de notas o recomendaciones especiales del cliente (HUM4)', () => {
    expect(codigoPantalla).toContain('Recomendaciones del cliente');
    expect(codigoPantalla).toContain('Sin instrucciones especiales');
  });
});
