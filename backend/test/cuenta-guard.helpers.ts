import {
  CODIGO_CUENTA_DESACTIVADA,
  CODIGO_ELIMINACION_EN_CURSO,
  CODIGO_ESTADO_CUENTA_NO_DISPONIBLE,
} from '../src/cuenta/domain/codigos.js';
import type { EstadoCuenta, FilaEstadoCuenta } from '../src/cuenta/domain/estado-cuenta.js';

// Casos del EstadoCuentaGuard de la HU33 (falla cerrado) para comprobar que un endpoint nuevo NO se salta ese guard:
// con cualquiera de estas cuentas recibe el error de siempre y el caso de uso no llega a ejecutarse.
export interface CasoCuenta {
  nombre: string;
  status: number;
  code?: string;
  // Lo que devuelve (o lanza) estadoDe() del repositorio.
  preparar: (estadoDe: { mockResolvedValue: (v: unknown) => unknown; mockRejectedValue: (e: unknown) => unknown }) => void;
}

const fila = (estado: EstadoCuenta): FilaEstadoCuenta => ({
  estado,
  biometriaRevocadaAt: estado === 'desactivada' ? '2026-10-06T10:00:00.000Z' : null,
  biometriaReaceptadaAt: null,
});

export const CASOS_CUENTA_BLOQUEADA: CasoCuenta[] = [
  {
    nombre: 'desactivada',
    status: 403,
    code: CODIGO_CUENTA_DESACTIVADA,
    preparar: (e) => e.mockResolvedValue(fila('desactivada')),
  },
  {
    nombre: 'eliminando',
    status: 409,
    code: CODIGO_ELIMINACION_EN_CURSO,
    preparar: (e) => e.mockResolvedValue(fila('eliminando')),
  },
  { nombre: 'eliminada', status: 401, preparar: (e) => e.mockResolvedValue(fila('eliminada')) },
  {
    nombre: 'con el estado ilegible (falla cerrado)',
    status: 503,
    code: CODIGO_ESTADO_CUENTA_NO_DISPONIBLE,
    preparar: (e) => e.mockRejectedValue(new Error('no se pudo leer estado_cuenta')),
  },
];
