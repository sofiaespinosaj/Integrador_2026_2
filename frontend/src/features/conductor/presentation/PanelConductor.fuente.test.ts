import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) =>
  codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('PanelConductor y submódulos (HU25)', () => {
  const codigoPanel = sinComentarios(leer('./PanelConductor.tsx'));
  const codigoBarra = sinComentarios(leer('./BarraDisponibilidad.tsx'));
  const codigoMetricas = sinComentarios(leer('./TarjetasMetricas.tsx'));
  const codigoServicios = sinComentarios(leer('./ModuloServiciosAsignados.tsx'));
  const codigoEncabezado = sinComentarios(leer('./EncabezadoConductor.tsx'));

  it('NO incluye módulo de rating ni calificaciones según directriz explícita del usuario', () => {
    expect(codigoPanel).not.toMatch(/rating/i);
    expect(codigoMetricas).not.toMatch(/rating/i);
    expect(codigoMetricas).not.toContain('star');
  });

  it('BarraDisponibilidad muestra "Ponerme en línea" cuando está inactivo y "EN LÍNEA" cuando está activo', () => {
    expect(codigoBarra).toContain('Ponerme en línea');
    expect(codigoBarra).toContain('EN LÍNEA');
    expect(codigoBarra).toContain('No disponible para recibir servicios');
    expect(codigoBarra).toContain('Listo para recibir viajes cercanos');
  });

  it('BarraDisponibilidad muestra el estado de GPS como Inactivo (Próximamente)', () => {
    expect(codigoBarra).toContain('GPS:');
    expect(codigoBarra).toContain('Inactivo');
  });

  it('ModuloServiciosAsignados replica fielmente la vista sin servicios en cola', () => {
    expect(codigoServicios).toContain('Servicios Asignados');
    expect(codigoServicios).toContain('0 pendientes');
    expect(codigoServicios).toContain('Filtros auto');
    expect(codigoServicios).toContain('Sin servicios en cola');
    expect(codigoServicios).toContain(
      'Mantén el volumen activado. Al asignarse un vehículo verás la ruta, tipo de lavado y valor garantizado.',
    );
  });

  it('EncabezadoConductor muestra el estado dinámico de la licencia, campana y saludo', () => {
    expect(codigoEncabezado).toContain('infoLicencia.etiqueta');
    expect(codigoEncabezado).toContain('infoLicencia.colorFondo');
    expect(codigoEncabezado).toMatch(/LavaCarTi/i);
    expect(codigoEncabezado).toContain('Conductor');
    expect(codigoEncabezado).toContain('bell-outline');
    expect(codigoEncabezado).toContain('¡Hola,');
  });

  it('TarjetasMetricas muestra Sin retirar, Pagado y Servicios completados con desglose', () => {
    expect(codigoMetricas).toContain('Sin retirar');
    expect(codigoMetricas).toContain('Pagado');
    expect(codigoMetricas).toContain('Servicios');
    expect(codigoMetricas).toContain('car-wash');
    expect(codigoMetricas).toContain('Ver desglose detallado de ganancias');
  });

  it('PanelConductor integra los módulos de inspección y reportes de IA', () => {
    expect(codigoPanel).toContain('<ModuloInspeccionIA');
    expect(codigoPanel).toContain('<ModalProximamente');
    expect(codigoPanel).toContain('Próximamente se implementará');
  });

  it('HU13: «Nueva Inspección» abre la inspección guiada y ya no promete IA ni 6 ángulos', () => {
    expect(codigoPanel).toContain('destinoDeInspeccion(servicioActivo)');
    expect(codigoPanel).toContain('router.push(destino)');
    expect(codigoPanel).not.toContain('verificación de IA (HU18)');
    expect(codigoPanel).not.toContain('6 ángulos');
  });

  it('HU11: BarraDisponibilidad y PanelConductor controlan el GPS y bloquean disponibilidad en servicio activo', () => {
    expect(codigoBarra).toContain('gpsActivo');
    expect(codigoBarra).toContain('servicioEnCurso');
    expect(codigoBarra).toContain('Activo (Transmitiendo)');
    expect(codigoPanel).toContain('servicioEnCurso');
    expect(codigoPanel).toContain('gpsActivo');
    expect(codigoPanel).toContain('Servicio en curso');
  });
});
