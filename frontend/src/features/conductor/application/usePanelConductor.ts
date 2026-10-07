import { useState, useCallback } from 'react';
import { useAuth } from '@/features/auth/application/AuthContext';
import { obtenerEstadoLicencia, type InfoEstadoLicencia } from '../domain/conductor';
import { actualizarDisponibilidadConductor } from '@/features/didit/infrastructure/didit-licencia-api';
import { mensajeDeError } from '@/core/api/client';

export interface ModalFeedback {
  titulo: string;
  descripcion: string;
}

export function usePanelConductor() {
  const { user } = useAuth();
  const [enLinea, setEnLinea] = useState<boolean>(false);
  const [actualizandoDisponibilidad, setActualizandoDisponibilidad] = useState<boolean>(false);
  const [modalContenido, setModalContenido] = useState<ModalFeedback | null>(null);

  const infoLicencia: InfoEstadoLicencia = obtenerEstadoLicencia(user);

  const abrirModal = useCallback((titulo: string, descripcion: string) => {
    setModalContenido({ titulo, descripcion });
  }, []);

  const cerrarModal = useCallback(() => {
    setModalContenido(null);
  }, []);

  const cambiarDisponibilidad = useCallback(async () => {
    const nuevoEstado = !enLinea;
    setActualizandoDisponibilidad(true);
    try {
      await actualizarDisponibilidadConductor(nuevoEstado);
      setEnLinea(nuevoEstado);
    } catch (err) {
      abrirModal('Disponibilidad no actualizada', mensajeDeError(err));
    } finally {
      setActualizandoDisponibilidad(false);
    }
  }, [enLinea, abrirModal]);

  return {
    user,
    infoLicencia,
    enLinea,
    actualizandoDisponibilidad,
    cambiarDisponibilidad,
    modalVisible: modalContenido !== null,
    modalContenido,
    abrirModal,
    cerrarModal,
  };
}
