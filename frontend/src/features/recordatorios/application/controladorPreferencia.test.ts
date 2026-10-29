import { describe, expect, it, vi } from 'vitest';
import {
  alternarPreferenciaRecordatorio,
  type PreferenciaRecordatorioCallbacks,
} from './controladorPreferencia';

describe('alternarPreferenciaRecordatorio (HU39)', () => {
  const crearCallbacks = () => {
    const valores: boolean[] = [];
    const guardandoEstados: boolean[] = [];
    const errores: string[] = [];

    const callbacks: PreferenciaRecordatorioCallbacks = {
      setValor: (val: boolean) => valores.push(val),
      setGuardando: (g: boolean) => guardandoEstados.push(g),
      notificarError: (msg: string) => errores.push(msg),
    };

    return { callbacks, valores, guardandoEstados, errores };
  };

  it('apagar el switch (pasar de true a false) llama a la API con false y confirma el nuevo valor', async () => {
    const { callbacks, valores, guardandoEstados, errores } = crearCallbacks();
    const mockActualizar = vi.fn().mockResolvedValue(true);

    const ok = await alternarPreferenciaRecordatorio(false, true, mockActualizar, callbacks);

    expect(ok).toBe(true);
    expect(mockActualizar).toHaveBeenCalledWith(false);
    expect(valores).toEqual([false]);
    expect(guardandoEstados).toEqual([true, false]);
    expect(errores).toHaveLength(0);
  });

  it('si la API falla devolviendo false (ej. error del servidor), revierte el switch al valor anterior y notifica el error', async () => {
    const { callbacks, valores, guardandoEstados, errores } = crearCallbacks();
    const mockActualizar = vi.fn().mockResolvedValue(false);

    const ok = await alternarPreferenciaRecordatorio(false, true, mockActualizar, callbacks);

    expect(ok).toBe(false);
    expect(mockActualizar).toHaveBeenCalledWith(false);
    // Cambió a false optimistamente y luego revirtió a true
    expect(valores).toEqual([false, true]);
    expect(guardandoEstados).toEqual([true, false]);
    expect(errores).toContain('No se pudo actualizar la preferencia de recordatorios.');
  });

  it('si la API lanza un error de red o timeout, revierte el switch al valor anterior y notifica el error', async () => {
    const { callbacks, valores, guardandoEstados, errores } = crearCallbacks();
    const mockActualizar = vi.fn().mockRejectedValue(new Error('Network timeout'));

    const ok = await alternarPreferenciaRecordatorio(false, true, mockActualizar, callbacks);

    expect(ok).toBe(false);
    expect(valores).toEqual([false, true]);
    expect(guardandoEstados).toEqual([true, false]);
    expect(errores).toContain('Ocurrió un error al guardar la preferencia.');
  });
});

