import { useCallback, useState } from 'react';
import { mensajeDeError } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { cuentaApi, type RespuestaRevocacion } from '../infrastructure/cuentaApi';
import { crearEjecutorAccion, type FaseAccion } from './accionCuenta';

// Revocar la autorización biométrica (HU33, entrega 2). Al terminar bien se renueva la sesión: el servidor ya marcó la cuenta
// como desactivada y la app pasa sola a la pantalla de «Tu cuenta está desactivada».
export function useRevocarBiometria() {
  const { refrescarUsuario } = useAuth();
  const [fase, setFase] = useState<FaseAccion<RespuestaRevocacion>>({ fase: 'reposo' });
  const [ejecutor] = useState(() => crearEjecutorAccion(() => cuentaApi.revocar(), setFase, mensajeDeError));

  const revocar = useCallback(async () => {
    const resultado = await ejecutor();
    // Si renovar la sesión falla (sin red), la revocación ya está hecha: al volver a abrir la app se verá la cuenta desactivada.
    if (resultado.fase === 'completada') await refrescarUsuario().catch(() => undefined);
  }, [ejecutor, refrescarUsuario]);

  return { fase, revocar };
}
