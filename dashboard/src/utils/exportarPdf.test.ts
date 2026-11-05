import { describe, it, expect, vi, beforeEach } from 'vitest';
import { exportarTablaAPdf } from './exportarPdf';

describe('exportarTablaAPdf (motor PDF 1.4 nativo cero dependencias)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof URL !== 'undefined') {
      URL.createObjectURL = vi.fn(() => 'blob:mock-pdf-url');
      URL.revokeObjectURL = vi.fn();
    }
  });

  it('genera un binario PDF 1.4 válido con cabecera, datos filtrados y numeración Página 1 de X', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const datosFiltrados = [
      { nombre: 'Laura Gómez', correo: 'laura@correo.com', verificado: true },
      { nombre: 'Carlos Ruiz', correo: null, verificado: false },
    ];

    const bytes = exportarTablaAPdf({
      titulo: 'Reporte de Usuarios / Clientes Registrados',
      subtituloFiltros: 'Estado: Verificados',
      nombreArchivo: 'reporte-usuarios',
      columnas: [
        { header: 'Nombre', accessor: (d) => d.nombre },
        { header: 'Correo', accessor: (d) => d.correo },
        { header: 'Estado', accessor: (d) => (d.verificado ? 'Verificado' : 'Sin verificar') },
      ],
      datos: datosFiltrados,
    });

    // Decodificar Latin-1 para verificar estructura interna PDF 1.4
    let pdfContent = '';
    for (let i = 0; i < bytes.length; i++) {
      pdfContent += String.fromCharCode(bytes[i]);
    }

    expect(pdfContent.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfContent.endsWith('%%EOF')).toBe(true);
    expect(pdfContent).toContain('LavaCarTI');
    expect(pdfContent).toContain('Reporte de Usuarios / Clientes Registrados');
    expect(pdfContent).toContain('Filtros aplicados: Estado: Verificados');
    expect(pdfContent).toContain('laura@correo.com');
    expect(pdfContent).toContain('Carlos Ruiz');
    expect(pdfContent).toContain('(N/A) Tj');
    expect(pdfContent).toContain('1 de 1');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('pagina automáticamente cuando hay muchos registros y enumera Página 1 de X y Página 2 de X', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const muchosDatos = Array.from({ length: 45 }, (_, i) => ({
      id: `SRV-${i + 1}`,
      cliente: `Cliente Prueba ${i + 1}`,
      estado: 'servicio_finalizado',
    }));

    const bytes = exportarTablaAPdf({
      titulo: 'Reporte de Historial y Supervisión de Servicios',
      nombreArchivo: 'reporte-servicios',
      columnas: [
        { header: 'ID', accessor: (d) => d.id },
        { header: 'Cliente', accessor: (d) => d.cliente },
        { header: 'Estado', accessor: (d) => d.estado },
      ],
      datos: muchosDatos,
    });

    let pdfContent = '';
    for (let i = 0; i < bytes.length; i++) {
      pdfContent += String.fromCharCode(bytes[i]);
    }

    expect(pdfContent).toContain('/Count 3');
    expect(pdfContent).toContain('1 de 3');
    expect(pdfContent).toContain('2 de 3');
    expect(pdfContent).toContain('3 de 3');
  });
});
