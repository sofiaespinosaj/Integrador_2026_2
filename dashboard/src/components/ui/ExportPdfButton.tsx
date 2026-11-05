import type { FC } from 'react';
import { FileDown, Loader2 } from 'lucide-react';

interface ExportPdfButtonProps {
  onClick: () => void;
  disabled?: boolean;
  cargando?: boolean;
  label?: string;
  totalRegistros?: number;
}

/**
 * Botón reutilizable para exportar la tabla actual a PDF.
 */
export const ExportPdfButton: FC<ExportPdfButtonProps> = ({
  onClick,
  disabled = false,
  cargando = false,
  label = 'Exportar a PDF',
  totalRegistros,
}) => {
  const estaDeshabilitado = disabled || cargando;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={estaDeshabilitado}
      className={`btn btn-primary ${estaDeshabilitado ? 'btn-disabled' : ''}`}
      style={{
        padding: '9px 16px',
        fontSize: '13px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        whiteSpace: 'nowrap',
      }}
      title={
        cargando
          ? 'Generando documento PDF...'
          : disabled
            ? 'No hay registros en pantalla para exportar'
            : `Descargar reporte PDF${typeof totalRegistros === 'number' ? ` (${totalRegistros} registros)` : ''}`
      }
    >
      {cargando ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
      <span>{cargando ? 'Generando PDF...' : label}</span>
    </button>
  );
};

