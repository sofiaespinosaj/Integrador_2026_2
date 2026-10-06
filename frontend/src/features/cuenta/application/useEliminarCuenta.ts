import { useCallback, useState } from 'react';
import { mensajeDeError } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { cuentaApi } from '../infrastructure/cuentaApi';
import { crearEjecutorEliminacion, type FaseEliminacion } from './eliminarCuenta';

// Eliminación de la cuenta (HU33). Al terminar bien, cierra la sesión local con el aviso (sin llamar a /auth/logout:
// la cuenta ya no existe). La lógica vive en `eliminarCuenta.ts`; aquí solo se guarda el estado de la pantalla.
export function useEliminarCuenta() {
  const { cuentaEliminada } = useAuth();
  const [fase, setFase] = useState<FaseEliminacion>({ fase: 'reposo' });
  const [ejecutor] = useState(() => crearEjecutorEliminacion(cuentaApi, setFase, mensajeDeError));

  const eliminar = useCallback(async () => {
    const resultado = await ejecutor();
    if (resultado.fase === 'completada') await cuentaEliminada(resultado.diditPendiente);
  }, [ejecutor, cuentaEliminada]);

  return { fase, eliminar };
}
