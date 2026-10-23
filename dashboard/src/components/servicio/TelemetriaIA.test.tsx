import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TelemetriaIA } from './TelemetriaIA';
import type { TelemetriaServicioDto } from '../../api/tipos';

describe('TelemetriaIA Component', () => {
  const telemetriaVacia: TelemetriaServicioDto = {
    servicioId: 'srv-1',
    ocr: { disponible: false, mensaje: 'No disponible' },
    rostro: [],
    danos: {
      reporteId: null,
      version: null,
      estado: null,
      generadoPor: null,
      modelo: 'gpt-4o-mini',
      umbralesProvisionales: false,
      confianzaMinima: null,
      banda: null,
      alerta: false,
      hallazgos: [],
    },
    comparativo: {
      hayDiscrepancia: false,
      hallazgosNoCoinciden: 0,
      estadoReporte: 'cerrado',
      ronda: 0,
      escaladoAt: null,
      comentarioCliente: null,
      alerta: false,
    },
  };

  it('renderiza estados vacíos adecuadamente cuando no hay eventos ni hallazgos', () => {
    render(<TelemetriaIA telemetria={telemetriaVacia} />);

    expect(screen.getByText('Telemetría OCR de Documentos')).toBeInTheDocument();
    expect(screen.getByText(/No se han registrado eventos biométricos/i)).toBeInTheDocument();
    expect(screen.getByText(/No se detectaron hallazgos o el reporte fue generado/i)).toBeInTheDocument();
  });

  it('renderiza eventos biométricos de reconocimiento facial con alertas y resultados', () => {
    const telemetriaBiometria: TelemetriaServicioDto = {
      ...telemetriaVacia,
      rostro: [
        {
          id: 'bio-1',
          persona: 'conductor',
          intento: 1,
          coincidencia: 95,
          pruebaVida: true,
          resultado: 'aprobado',
          alerta: false,
        },
        {
          id: 'bio-2',
          persona: 'cliente',
          intento: 2,
          coincidencia: 40,
          pruebaVida: false,
          resultado: 'rechazado',
          alerta: true,
        },
      ],
    };

    render(<TelemetriaIA telemetria={telemetriaBiometria} />);

    expect(screen.getByText('Alerta de Biometría')).toBeInTheDocument();
    expect(screen.getByText('conductor')).toBeInTheDocument();
    expect(screen.getByText('cliente')).toBeInTheDocument();
    expect(screen.getByText('aprobado')).toBeInTheDocument();
    expect(screen.getByText('rechazado')).toBeInTheDocument();
    expect(screen.getByText(/95%/)).toBeInTheDocument();
    expect(screen.getByText(/40%/)).toBeInTheDocument();
  });

  it('renderiza hallazgos de daños por IA con detalles de discrepancia', () => {
    const telemetriaHallazgos: TelemetriaServicioDto = {
      ...telemetriaVacia,
      danos: {
        reporteId: 'rep-1',
        version: 1,
        estado: 'completado',
        generadoPor: 'sistema',
        modelo: 'gpt-4o-mini',
        umbralesProvisionales: false,
        confianzaMinima: 0.88,
        banda: 'alta',
        alerta: false,
        hallazgos: [
          {
            id: 'h-1',
            tipo: 'rayon_profundo',
            confianza: 0.92,
            banda: 'alta',
            origen: 'ia',
            estado: 'activo',
            noCoincide: true,
            alerta: false,
          },
        ],
      },
      comparativo: {
        hayDiscrepancia: true,
        hallazgosNoCoinciden: 1,
        estadoReporte: 'objetado',
        ronda: 1,
        escaladoAt: '2026-10-23T10:00:00Z',
        comentarioCliente: 'Ese rayón ya estaba antes de entregar el carro',
        alerta: true,
      },
    };

    render(<TelemetriaIA telemetria={telemetriaHallazgos} />);

    expect(screen.getByText('rayon profundo')).toBeInTheDocument();
    expect(screen.getByText('Cliente no coincide')).toBeInTheDocument();
    expect(screen.getByText('Discrepancia Detectada')).toBeInTheDocument();
    expect(screen.getByText(/Ese rayón ya estaba antes de entregar el carro/)).toBeInTheDocument();
    expect(screen.getByText('Escalado al Administrador')).toBeInTheDocument();
  });
});
