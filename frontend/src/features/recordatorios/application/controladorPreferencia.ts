export interface PreferenciaRecordatorioCallbacks {
  setValor: (val: boolean) => void;
  setGuardando: (guardando: boolean) => void;
  notificarError: (mensaje: string) => void;
}

/**
 * Controla la lógica del switch de recordatorios en la interfaz:
 * cambia de inmediato el estado visual, invoca la mutación y revierte al valor anterior si falla.
 */
export async function alternarPreferenciaRecordatorio(
  nuevoValor: boolean,
  valorActual: boolean,
  actualizarFn: (recibir: boolean) => Promise<boolean>,
  callbacks: PreferenciaRecordatorioCallbacks,
): Promise<boolean> {
  callbacks.setValor(nuevoValor);
  callbacks.setGuardando(true);
  try {
    const exito = await actualizarFn(nuevoValor);
    if (!exito) {
      callbacks.setValor(valorActual);
      callbacks.notificarError('No se pudo actualizar la preferencia de recordatorios.');
      return false;
    }
    return true;
  } catch {
    callbacks.setValor(valorActual);
    callbacks.notificarError('Ocurrió un error al guardar la preferencia.');
    return false;
  } finally {
    callbacks.setGuardando(false);
  }
}

