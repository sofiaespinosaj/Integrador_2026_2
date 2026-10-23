import { useEffect, useState } from 'react';
import { estadoDeGuia, type EstadoGuia } from '../domain/guiaFoto';
import { inspeccionFinalApi } from '../infrastructure/inspeccionFinalApi';
import { msHastaRefrescarGuia } from './casosFinal';

// HU18 · T29, T31b — Foto de la inspección inicial de un ángulo, como guía junto a la cámara. Pide una URL firmada y la renueva antes de que
// expire. Devuelve «con_foto», «sin_foto» (el ángulo no tiene foto inicial: no es un error) o «error» (no se pudo saber). La guía es una
// ayuda y nunca bloquea la captura.
export function useFotoInicialGuia(servicioId: string, angulo: string | null, activo: boolean): EstadoGuia {
  const [guardada, setGuardada] = useState<{ servicioId: string; angulo: string; estado: EstadoGuia } | null>(null);

  useEffect(() => {
    if (!activo || !angulo) return undefined;
    let vivo = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const pedir = (): void => {
      inspeccionFinalApi
        .fotoInicial(servicioId, angulo)
        .then((respuesta) => {
          if (!vivo) return;
          const estado = estadoDeGuia(respuesta);
          setGuardada({ servicioId, angulo, estado });
          const espera = respuesta.disponible ? msHastaRefrescarGuia(respuesta.expiraEnSegundos) : null;
          if (estado.tipo === 'con_foto' && espera !== null) temporizador = setTimeout(pedir, espera);
        })
        .catch(() => {
          if (vivo) setGuardada({ servicioId, angulo, estado: { tipo: 'error' } });
        });
    };
    pedir();

    return () => {
      vivo = false;
      if (temporizador) clearTimeout(temporizador);
    };
  }, [servicioId, angulo, activo]);

  return activo && guardada?.servicioId === servicioId && guardada.angulo === angulo ? guardada.estado : { tipo: 'cargando' };
}
