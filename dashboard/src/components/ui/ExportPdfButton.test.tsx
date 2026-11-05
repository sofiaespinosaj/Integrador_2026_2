import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExportPdfButton } from './ExportPdfButton';

describe('ExportPdfButton Component', () => {
  it('renderiza con la etiqueta por defecto "Exportar a PDF"', () => {
    render(<ExportPdfButton onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: /exportar a pdf/i })).toBeInTheDocument();
  });

  it('permite una etiqueta personalizada', () => {
    render(<ExportPdfButton onClick={vi.fn()} label="Descargar PDF" />);
    expect(screen.getByRole('button', { name: /descargar pdf/i })).toBeInTheDocument();
  });

  it('ejecuta onClick al hacer clic cuando está habilitado', () => {
    const handleClick = vi.fn();
    render(<ExportPdfButton onClick={handleClick} totalRegistros={5} />);

    const boton = screen.getByRole('button');
    fireEvent.click(boton);

    expect(handleClick).toHaveBeenCalledTimes(1);
    expect(boton).toHaveAttribute('title', 'Descargar reporte PDF (5 registros)');
  });

  it('se encuentra deshabilitado y no ejecuta onClick cuando disabled=true', () => {
    const handleClick = vi.fn();
    render(<ExportPdfButton onClick={handleClick} disabled totalRegistros={0} />);

    const boton = screen.getByRole('button');
    expect(boton).toBeDisabled();
    expect(boton).toHaveAttribute('title', 'No hay registros en pantalla para exportar');

    fireEvent.click(boton);
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('muestra estado de carga "Generando PDF...", se deshabilita y no ejecuta onClick cuando cargando=true', () => {
    const handleClick = vi.fn();
    render(<ExportPdfButton onClick={handleClick} cargando totalRegistros={10} />);

    const boton = screen.getByRole('button');
    expect(boton).toBeDisabled();
    expect(boton).toHaveTextContent(/generando pdf.../i);
    expect(boton).toHaveAttribute('title', 'Generando documento PDF...');

    fireEvent.click(boton);
    expect(handleClick).not.toHaveBeenCalled();
  });
});

