import type { FC } from 'react';
import { FileDown } from 'lucide-react';

interface ExportPdfButtonProps {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  totalRegistros?: number;
}

/**
 * Botón reutilizable para exportar la tabla actual a PDF.
 */
export const ExportPdfButton: FC<ExportPdfButtonProps> = ({
  onClick,
  disabled = false,
  label = 'Exportar a PDF',
  totalRegistros,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`btn btn-primary ${disabled ? 'btn-disabled' : ''}`}
      style={{
        padding: '9px 16px',
        fontSize: '13px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        whiteSpace: 'nowrap',
      }}
      title={
        disabled
          ? 'No hay registros en pantalla para exportar'
          : `Descargar reporte PDF${typeof totalRegistros === 'number' ? ` (${totalRegistros} registros)` : ''}`
      }
    >
      <FileDown size={16} />
      <span>{label}</span>
    </button>
  );
};

