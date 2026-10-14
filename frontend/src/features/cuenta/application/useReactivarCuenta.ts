import { useCallback, useState } from 'react';
import { mensajeDeError } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { cuentaApi, type RespuestaReactivacion } from '../infrastructure/cuentaApi';
import { crearEjecutorAccion, type FaseAccion } from './accionCuenta';

export type PasoReactivacion = 'autorizar' | 'verificar';

// Reactivar una cuenta desactivada (HU33, entrega 2), en dos pasos: (1) aceptar de nuevo la autorización biométrica con la
// versión que la persona vio, y (2) verificar su identidad con Didit; al terminar, el servidor reactiva la cuenta solo si la
// verificación es POSTERIOR a la aceptación. La app renueva la sesión y vuelve a su flujo normal.
export function useReactivarCuenta(versionVista: string | null) {
  const { refrescarUsuario } = useAuth();
  const [paso, setPaso] = useState<PasoReactivacion>('autorizar');
  const [marcada, setMarcada] = useState(false);
  const [faseAutorizar, setFaseAutorizar] = useState<FaseAccion<{ ok: true }>>({ fase: 'reposo' });
  const [faseReactivar, setFaseReactivar] = useState<FaseAccion<RespuestaReactivacion>>({ fase: 'reposo' });

  // La versión sale del documento que se mostró; si cambió, el servidor responde 409 VERSION_NO_VIGENTE y no registra nada.
  const [ejecutarAutorizar] = useState(() => {
    let version: string | null = null;
    return {
      fijar: (v: string | null) => (version = v),
      ejecutar: crearEjecutorAccion(
        () => {
          if (version === null) throw new Error('No se cargó la autorización biométrica');
          return cuentaApi.reaceptar(version);
        },
        setFaseAutorizar,
        mensajeDeError,
      ),
    };
  });
  const [ejecutarReactivar] = useState(() => crearEjecutorAccion(() => cuentaApi.reactivar(), setFaseReactivar, mensajeDeError));

  const autorizar = useCallback(async () => {
    ejecutarAutorizar.fijar(versionVista);
    const resultado = await ejecutarAutorizar.ejecutar();
    if (resultado.fase === 'completada') setPaso('verificar');
  }, [ejecutarAutorizar, versionVista]);

  const reactivar = useCallback(async () => {
    const resultado = await ejecutarReactivar();
    if (resultado.fase === 'completada') await refrescarUsuario().catch(() => undefined);
  }, [ejecutarReactivar, refrescarUsuario]);

  return { paso, marcada, setMarcada, faseAutorizar, faseReactivar, autorizar, reactivar };
}
