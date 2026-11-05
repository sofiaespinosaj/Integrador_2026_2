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

  it('se adapta correctamente al formato Oficio (legal) en orientación landscape', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    interface LavaderoTest {
      nombre: string;
    }

    const bytes = exportarTablaAPdf<LavaderoTest>({
      titulo: 'Reporte de Lavaderos Aliados e Institucionales',
      nombreArchivo: 'reporte-lavaderos',
      columnas: [{ header: 'Nombre', accessor: (d) => d.nombre }],
      datos: [{ nombre: 'Lavadero Central' }],
      formato: 'legal',
      orientacion: 'landscape',
    });

    let pdfContent = '';
    for (let i = 0; i < bytes.length; i++) {
      pdfContent += String.fromCharCode(bytes[i]);
    }

    expect(pdfContent).toContain('/MediaBox [0 0 1008.00 612.00]');
    expect(pdfContent).toContain('Reporte de Lavaderos Aliados e Institucionales');
  });

  it('genera un documento válido con 0 registros sin lanzar errores', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    interface VehiculoTest {
      placa: string;
    }

    const bytes = exportarTablaAPdf<VehiculoTest>({
      titulo: 'Reporte de Vehículos Vinculados',
      nombreArchivo: 'reporte-vehiculos',
      columnas: [{ header: 'Placa', accessor: (d) => d.placa }],
      datos: [],
    });

    let pdfContent = '';
    for (let i = 0; i < bytes.length; i++) {
      pdfContent += String.fromCharCode(bytes[i]);
    }

    expect(pdfContent.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfContent).toContain('Registros exportados: 0');
    expect(pdfContent).toContain('1 de 1');
  });

  it('soporta encabezados extensos con envoltura multilínea y filtros largos sin desbordamiento', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    interface FilaCompleja {
      id: string;
      nombre: string;
      estado: string;
    }

    const bytes = exportarTablaAPdf<FilaCompleja>({
      titulo: 'Reporte de Supervisión Operativa Completa',
      subtituloFiltros:
        'Estado: Activo | Búsqueda: "Usuario con nombre muy largo para verificar salto de línea" | Fecha: 2026-11-05',
      nombreArchivo: 'reporte-supervision-completa',
      columnas: [
        { header: 'Identificador del Registro', accessor: (f) => f.id },
        { header: 'Nombre Completo o Razón Social', accessor: (f) => f.nombre },
        { header: 'Estado de Verificación Actual', accessor: (f) => f.estado },
      ],
      datos: [
        { id: '1', nombre: 'Carlos Andrés Pérez Rodríguez', estado: 'Verificado' },
      ],
    });

    let pdfContent = '';
    for (let i = 0; i < bytes.length; i++) {
      pdfContent += String.fromCharCode(bytes[i]);
    }

    expect(pdfContent.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfContent).toContain('Identificador');
    expect(pdfContent).toContain('Reporte de Supervis');
  });
});
