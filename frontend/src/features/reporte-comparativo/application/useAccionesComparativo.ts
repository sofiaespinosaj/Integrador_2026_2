import { useCallback, useMemo, useState } from 'react';
import { estaOcupado as ocupadoEn, hayAlgoEnCurso } from '../domain/ocupacion';
import type { VistaComparativo } from '../domain/tipos';
import { comparativoApi } from '../infrastructure/comparativoApi';
import { crearControladorAcciones, type ControladorAcciones, type EstadoAcciones } from './controladorAcciones';

// HU19 · T38 — Las acciones del CONDUCTOR sobre el reporte comparativo, para la pantalla. Toda la lógica vive en controladorAcciones.ts (sin React, probada aparte):
// aquí solo se guarda su estado para pintar. El «en curso» es POR OBJETIVO (ángulo o id de diferencia, ver domain/ocupacion.ts): `estaOcupado(clave)` dice si ese
// objetivo (o todo, si corre una acción masiva) está ocupado; `ocupado` dice que hay ALGO en curso (para deshabilitar las acciones masivas).
export interface AccionesDelComparativo extends ControladorAcciones {
  ocupado: boolean;
  estaOcupado: (clave: string) => boolean;
  // ¿Corre EXACTAMENTE esta acción? (para el indicador de la acción masiva que se tocó; estaOcupado también es true con otra masiva).
  enCurso: (clave: string) => boolean;
  error: string | null;
}

const INICIAL: EstadoAcciones = { ocupadas: new Set<string>(), error: null };

export function useAccionesComparativo(servicioId: string, alActualizar: (vista: VistaComparativo) => void): AccionesDelComparativo {
  const [estado, setEstado] = useState<EstadoAcciones>(INICIAL);
  const controlador = useMemo(() => crearControladorAcciones({ servicioId, api: comparativoApi, alActualizar, alCambiar: setEstado }), [servicioId, alActualizar]);
  const estaOcupado = useCallback((clave: string) => ocupadoEn(estado.ocupadas, clave), [estado.ocupadas]);

  const enCurso = useCallback((clave: string) => estado.ocupadas.has(clave), [estado.ocupadas]);

  return { ...controlador, ocupado: hayAlgoEnCurso(estado.ocupadas), estaOcupado, enCurso, error: estado.error };
}
