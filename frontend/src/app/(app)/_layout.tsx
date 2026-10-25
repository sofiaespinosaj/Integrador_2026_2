import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/application/AuthContext';
import { colores } from '@/core/ui/tema';

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

// Pestañas de la barra inferior, en orden. Para agregar un módulo: crea su ruta dentro de (app) y añade una fila aquí.
// `nombre` es el de la ruta (carpeta o archivo de (app)); no se crean pestañas para pantallas que no existen.
const PESTANAS: { nombre: string; titulo: string; icono: Icono; iconoActivo: Icono }[] = [
  { nombre: 'index', titulo: 'Inicio', icono: 'home-outline', iconoActivo: 'home' },
  { nombre: 'servicios', titulo: 'Mis servicios', icono: 'calendar-month-outline', iconoActivo: 'calendar-month' },
  { nombre: 'perfil', titulo: 'Perfil', icono: 'account-outline', iconoActivo: 'account' },
];

export default function AppLayout() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const perfilCompletado = Boolean(user?.profileCompleted);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colores.azul,
        tabBarInactiveTintColor: colores.textoSuave,
        // El teclado no empuja la barra hacia arriba (por ejemplo, al editar un servicio).
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          display: perfilCompletado ? 'flex' : 'none',
          backgroundColor: colores.blanco,
          borderTopColor: colores.borde,
          borderTopWidth: 1,
          height: 60 + insets.bottom,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 8,
          paddingTop: 8,
          elevation: 8,
          shadowColor: colores.azulProfundo,
          shadowOpacity: 0.08,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: -4 },
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      {PESTANAS.map((pestana) => (
        <Tabs.Screen
          key={pestana.nombre}
          name={pestana.nombre}
          options={{
            title: pestana.titulo,
            href: undefined,
            tabBarIcon: ({ color, focused }) => (
              <MaterialCommunityIcons
                name={focused ? pestana.iconoActivo : pestana.icono}
                size={24}
                color={typeof color === 'number' ? undefined : (color ?? undefined)}
              />
            ),
          }}
          listeners={
            pestana.nombre === 'index'
              ? {
                  tabPress: (e) => {
                    if (!perfilCompletado) {
                      e.preventDefault();
                    }
                  },
                }
              : undefined
          }
        />
      ))}

      <Tabs.Screen name="reservar-lavado" options={{ href: null }} />
      <Tabs.Screen name="datos-bancarios" options={{ href: null }} />
    </Tabs>
  );
}
