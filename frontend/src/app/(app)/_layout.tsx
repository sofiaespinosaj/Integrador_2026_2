import { Tabs } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/features/auth/application/AuthContext';
import { colores } from '@/core/ui/tema';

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
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          tabBarIcon: ({ color, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'home' : 'home-outline'}
              size={24}
              color={color}
            />
          ),
        }}
        listeners={{
          tabPress: (e) => {
            if (!perfilCompletado) {
              e.preventDefault();
            }
          },
        }}
      />
      <Tabs.Screen
        name="perfil"
        options={{
          title: 'Perfil',
          tabBarIcon: ({ color, focused }) => (
            <MaterialCommunityIcons
              name={focused ? 'account' : 'account-outline'}
              size={24}
              color={color}
            />
          ),
        }}
      />
      
      {/* ESTA LÍNEA OCULTA EL BOTÓN DE RESERVAR LAVADO EN LA BARRA INFERIOR */}
      <Tabs.Screen 
        name="reservar-lavado" 
        options={{ href: null }} 
      />
      
    </Tabs>
  );
}