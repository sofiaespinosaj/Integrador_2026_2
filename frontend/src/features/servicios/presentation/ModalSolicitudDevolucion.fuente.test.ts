import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MSG_DEVOLUCION_RADICADA, formatearPesos } from '../domain/devolucion';

const leer = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8');

describe('HU42 · Solicitud de Devolución por Cancelación (Frontend)', () => {
  it('el mensaje de confirmación coincide exactamente con el criterio de aceptación de HU42', () => {
    expect(MSG_DEVOLUCION_RADICADA).toBe(
      'Su solicitud de reembolso ha sido enviada. El dinero será devuelto a su cuenta en aproximadamente 15 días hábiles.',
    );
  });

  it('formatearPesos da formato en moneda colombiana COP sin decimales', () => {
    const formateado = formatearPesos(50000);
    expect(formateado).toContain('50.000');
  });

  it('ModalSolicitudDevolucion mantiene los campos de identidad como no editables (editable={false})', () => {
    const modalSrc = leer('presentation/ModalSolicitudDevolucion.tsx');

    // Valida que el titular no sea editable
    expect(modalSrc).toMatch(/etiqueta="Titular de la Cuenta"[\s\S]*?editable=\{false\}/);
    // Valida que tipo de documento y número de documento no sean editables
    expect(modalSrc).toMatch(/etiqueta="Tipo Doc\."[\s\S]*?editable=\{false\}/);
    expect(modalSrc).toMatch(/etiqueta="Número de Documento"[\s\S]*?editable=\{false\}/);
    // Valida que correo para comprobantes no sea editable
    expect(modalSrc).toMatch(/etiqueta="Correo para Comprobantes"[\s\S]*?editable=\{false\}/);
  });

  it('ModalSolicitudDevolucion reutiliza la lista de bancos y tipos de cuenta de datosBancarios', () => {
    const modalSrc = leer('presentation/ModalSolicitudDevolucion.tsx');
    expect(modalSrc).toContain('BANCOS_COLOMBIA');
    expect(modalSrc).toContain('TIPOS_CUENTA');
  });

  it('ModalSolicitudDevolucion despliega el radicado, el aviso oficial y botón "Volver al servicio"', () => {
    const modalSrc = leer('presentation/ModalSolicitudDevolucion.tsx');
    expect(modalSrc).toContain('MSG_DEVOLUCION_RADICADA');
    expect(modalSrc).toContain('Copiar radicado');
    expect(modalSrc).toContain('Volver al servicio');
    // Campo titular multilínea para nombres largos sin truncar
    expect(modalSrc).toContain('lineas={2}');
  });

  it('HojaCancelacion ofrece el modal de devolución si el servicio está pagado y advierte penalización', () => {
    const hojaSrc = leer('presentation/HojaCancelacion.tsx');
    expect(hojaSrc).toContain('ModalSolicitudDevolucion');
    expect(hojaSrc).toContain("estadoPago === 'pagado'");
    expect(hojaSrc).toContain('cotizarDevolucion');
    // Advertencias anticipadas según tiempo
    expect(hojaSrc).toContain('Cancelación tardía (≤ 2 horas antes): Se aplicará una penalización del 15%');
    expect(hojaSrc).toContain('Cancelación a tiempo (> 2 horas antes): Tienes derecho a la devolución del 100%');
  });

  it('servicios.api expone cotizarDevolucion, radicarDevolucion, consultarDevolucion y getMisDevoluciones', () => {
    const apiSrc = leer('infrastructure/servicios.api.ts');
    expect(apiSrc).toContain('export const cotizarDevolucion');
    expect(apiSrc).toContain('export const radicarDevolucion');
    expect(apiSrc).toContain('export const consultarDevolucion');
    expect(apiSrc).toContain('export const getMisDevoluciones');
  });

  it('TarjetaMisDevoluciones lista devoluciones del cliente y perfil.tsx la incluye', () => {
    const tarjetaSrc = leer('presentation/TarjetaMisDevoluciones.tsx');
    expect(tarjetaSrc).toContain('getMisDevoluciones');
    expect(tarjetaSrc).toContain('Mis Solicitudes de Reembolso');
    expect(tarjetaSrc).toContain('Copiar radicado');

    const perfilSrc = readFileSync(resolve(__dirname, '../../../app/(app)/perfil.tsx'), 'utf8');
    expect(perfilSrc).toContain('<TarjetaMisDevoluciones />');
  });
});

