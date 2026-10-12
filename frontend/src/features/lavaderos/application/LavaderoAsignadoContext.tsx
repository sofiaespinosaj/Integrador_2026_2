import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/application/AuthContext';
import type { LavaderoSalida } from '../domain/lavadero';

interface LavaderoAsignadoValue {
  lavadero: LavaderoSalida | null;
  guardar: (lavadero: LavaderoSalida) => void;
  limpiar: () => void;
}

const LavaderoAsignadoContext = createContext<LavaderoAsignadoValue | null>(null);

// Mantiene el estado del lavadero seleccionado (ya sea manual o por el flujo express) asociado a un usuario
export function LavaderoAsignadoProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [guardado, setGuardado] = useState<{ userId: string; lavadero: LavaderoSalida } | null>(null);

  if (guardado && guardado.userId !== userId) setGuardado(null);

  const guardar = useCallback(
    (lavadero: LavaderoSalida) => {
      if (userId) setGuardado({ userId, lavadero });
    },
    [userId],
  );

  const limpiar = useCallback(() => setGuardado(null), []);

  const value = useMemo(
    () => ({ lavadero: guardado && guardado.userId === userId ? guardado.lavadero : null, guardar, limpiar }),
    [guardado, userId, guardar, limpiar],
  );

  return <LavaderoAsignadoContext.Provider value={value}>{children}</LavaderoAsignadoContext.Provider>;
}

export function useLavaderoAsignado() {
  const ctx = useContext(LavaderoAsignadoContext);
  if (!ctx) throw new Error('useLavaderoAsignado debe usarse dentro de <LavaderoAsignadoProvider>');
  return ctx;
}
