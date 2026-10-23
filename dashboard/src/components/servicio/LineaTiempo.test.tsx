import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LineaTiempo } from './LineaTiempo';
import type { TrazabilidadAdminRespuesta } from '../../api/tipos';

describe('LineaTiempo Component', () => {
  it('renderiza la lista de transiciones de estado con sus actores y motivos', () => {
    const trazabilidad: TrazabilidadAdminRespuesta = {
      servicioId: 'serv-123',
      estado: 'en_camino_lavadero',
      generadoAt: '2026-10-23T12:00:00Z',
      eventos: [
        {
          estado: 'solicitado',
          fechaHora: '2026-10-23T10:00:00Z',
          actor: { id: 'usr-111111', rol: 'cliente' },
          motivo: null,
        },
        {
          estado: 'conductor_asignado',
          fechaHora: '2026-10-23T10:05:00Z',
          actor: { id: 'system-actor', rol: 'sistema' },
          motivo: 'Asignación automática exitosa',
        },
      ],
    };

    render(<LineaTiempo trazabilidad={trazabilidad} />);

    expect(screen.getByText('Solicitado')).toBeInTheDocument();
    expect(screen.getByText('Conductor Asignado')).toBeInTheDocument();
    expect(screen.getByText('...111111')).toBeInTheDocument();
    expect(screen.getByText('Asignación automática exitosa')).toBeInTheDocument();
  });
});
