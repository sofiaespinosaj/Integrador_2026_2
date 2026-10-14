import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/application/AuthContext';
import type { SeleccionLavado } from '../domain/tipos';

interface SeleccionLavadoValue {
  // Tipo de lavado y vehículo elegidos en la HU05; la HU06 la lee para pedir dirección y hora.
  seleccion: SeleccionLavado | null;
  guardar: (seleccion: SeleccionLavado) => void;
  limpiar: () => void;
}

const SeleccionLavadoContext = createContext<SeleccionLavadoValue | null>(null);

// Va dentro de <AuthProvider> y fuera de las pantallas: así la alcanza cualquier ruta, también las
// que están fuera de (app). Vive solo en memoria y es de una cuenta: al cerrar sesión o cambiar de
// usuario se descarta (los precios pueden cambiar entre sesiones).
export function SeleccionLavadoProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [guardada, setGuardada] = useState<{ userId: string; seleccion: SeleccionLavado } | null>(null);

  // Estado derivado: si ya no es el mismo usuario, se descarta durante el render (sin efecto).
  if (guardada && guardada.userId !== userId) setGuardada(null);

  const guardar = useCallback(
    (seleccion: SeleccionLavado) => {
      if (userId) setGuardada({ userId, seleccion });
    },
    [userId],
  );
  const limpiar = useCallback(() => setGuardada(null), []);

  const value = useMemo(
    () => ({ seleccion: guardada && guardada.userId === userId ? guardada.seleccion : null, guardar, limpiar }),
    [guardada, userId, guardar, limpiar],
  );

  return <SeleccionLavadoContext.Provider value={value}>{children}</SeleccionLavadoContext.Provider>;
}

export function useSeleccionLavado() {
  const ctx = useContext(SeleccionLavadoContext);
  if (!ctx) throw new Error('useSeleccionLavado debe usarse dentro de <SeleccionLavadoProvider>');
  return ctx;
}
