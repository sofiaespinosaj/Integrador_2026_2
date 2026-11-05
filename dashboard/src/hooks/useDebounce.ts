import { useState, useEffect } from 'react';

/**
 * Hook para retrasar la actualización de un valor hasta que transcurra el tiempo especificado.
 * Evita saturación de llamadas al backend durante la escritura en campos de búsqueda.
 */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

