import { Stack, router, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef } from 'react';

// Intercepta de inmediato los deep links de OAuth (Google) al volver al APK en Android/iOS
WebBrowser.maybeCompleteAuthSession();
import { AuthProvider, useAuth } from '@/features/auth/application/AuthContext';
import { SeleccionLavadoProvider } from '@/features/servicios/application/SeleccionLavadoContext';
import { SolicitudProvider } from '@/features/servicios/application/SolicitudContext';
import { LavaderoAsignadoProvider } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { ChatNotificacionesProvider } from '@/features/chat/application/ChatNotificacionesContext';
import { NotificacionesReporteProvider } from '@/features/reporte-inicial/application/NotificacionesReporteContext';
import { NotificacionesLavadoProvider } from '@/features/servicios/application/NotificacionesLavadoContext';
import { RecordatoriosProvider } from '@/features/recordatorios/application/RecordatoriosContext';

export const unstable_settings = {
  anchor: 'completar-registro',
  initialRouteName: 'completar-registro',
};

// El splash se mantiene hasta saber si hay sesión.
void SplashScreen.preventAutoHideAsync();

function Navegacion() {
  const { estado } = useAuth();
  const pathname = usePathname();
  const estadoAnterior = useRef(estado);

  useEffect(() => {
    if (estado !== 'cargando') SplashScreen.hide();
    const esSinRol = estado === ('sin' + 'Rol');
    if (esSinRol) {
      if (estadoAnterior.current !== estado) {
        router.replace('/completar-registro');
      } else if (
        pathname !== '/completar-registro' &&
        pathname !== '/lavadero/registro' &&
        pathname !== '/lavadero/tipos-lavado'
      ) {
        router.replace('/completar-registro');
      }
    }
    estadoAnterior.current = estado;
  }, [estado, pathname]);

  // Cada estado solo tiene acceso a sus pantallas (design.md §5.2).
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={estado === 'sinSesion' || estado === 'cargando'}>
        <Stack.Screen name="login" />
        <Stack.Screen name="registro" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'eliminacionPendiente'}>
        <Stack.Screen name="eliminacion-pendiente" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'cuentaDesactivada'}>
        <Stack.Screen name="cuenta-desactivada" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'sinRol'}>
        <Stack.Screen name="completar-registro" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'politicasPendientes'}>
        <Stack.Screen name="aceptar-politicas" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'sinVerificar'}>
        <Stack.Screen name="verifica-identidad" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'sinConexion'}>
        <Stack.Screen name="sin-conexion" />
      </Stack.Protected>
      <Stack.Protected guard={estado === 'conSesion'}>
        <Stack.Screen name="(app)" />
        <Stack.Screen name="datos-bancarios" />
        <Stack.Screen name="escanear-tarjeta" />
        <Stack.Screen name="conductor/registrar-licencia" />
        <Stack.Screen name="inspeccion/[servicioId]" />
        <Stack.Screen name="inspeccion-final/[servicioId]" />
        <Stack.Screen name="reporte-inicial/[servicioId]" />
        <Stack.Screen name="reporte-comparativo/[servicioId]" />
        <Stack.Screen name="solicitar" />
        <Stack.Screen name="notificaciones" />
        <Stack.Screen name="pqrs" />
        {/* HU21: destino del deep link lavacarti://pago-completado al volver de la pasarela */}
        <Stack.Screen name="pago-completado" />
        <Stack.Screen name="lavadero/editar" />
      </Stack.Protected>
      {/* HU20: Rutas de registro y catálogo del lavadero; van después de (app) para que la pantalla por defecto al entrar con sesión sea el panel principal */}
      <Stack.Protected guard={estado === 'sinRol' || estado === 'conSesion'}>
        <Stack.Screen name="lavadero/registro" />
        <Stack.Screen name="lavadero/tipos-lavado" />
      </Stack.Protected>
      {/* «Eliminar mi cuenta» (HU33): solo con el perfil creado (conSesion, que es donde está el enlace en Mi perfil) y desde la pantalla de cuenta desactivada,
          que también ofrece eliminarla.
          Va después de las pantallas propias de cada estado: al cambiar de estado, la app abre la primera pantalla permitida. */}
      <Stack.Protected guard={estado === 'conSesion' || estado === 'cuentaDesactivada'}>
        <Stack.Screen name="cuenta" />
      </Stack.Protected>
      {/* Los documentos se pueden leer en cualquier estado con conexión (también desde el perfil).
          Va de último: al cambiar de estado, la app abre la primera pantalla permitida, y el visor
          sin documento no debe ser esa pantalla (antes, al verificarse, quedaba en /legal/undefined). */}
      <Stack.Protected guard={estado !== 'sinConexion'}>
        <Stack.Screen name="legal/[doc]" />
      </Stack.Protected>
      {/* Retorno de Google OAuth (HU01): pantalla puente para el deep link */}
      <Stack.Protected guard={true}>
        <Stack.Screen name="auth-callback" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <LavaderoAsignadoProvider>
        <SeleccionLavadoProvider>
          <SolicitudProvider>
            <ChatNotificacionesProvider>
              <NotificacionesReporteProvider>
                <NotificacionesLavadoProvider>
                  <RecordatoriosProvider>
                    <Navegacion />
                  </RecordatoriosProvider>
                </NotificacionesLavadoProvider>
              </NotificacionesReporteProvider>
            </ChatNotificacionesProvider>
          </SolicitudProvider>
        </SeleccionLavadoProvider>
      </LavaderoAsignadoProvider>
    </AuthProvider>
  );
}
