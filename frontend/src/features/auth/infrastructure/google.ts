import Constants from 'expo-constants';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import type { Sesion } from '@/features/auth/domain/tipos';
import { refrescarSesion } from '@/core/api/client';
import { obtenerSupabase } from '@/core/lib/supabase';
import { tokenStorage } from './tokenStorage';

export const MSG_ERROR_GOOGLE = 'No se pudo iniciar sesión con Google. Intenta de nuevo';
export const MSG_GOOGLE_REQUIERE_TUNEL =
  'Para entrar con Google en Expo Go, inicia Expo con: npx expo start --tunnel';

// Supabase rechaza direcciones de regreso cuyo host es una IP (salvo 127.0.0.1) y manda a su
// Site URL (localhost). En Expo Go por red local la dirección es exp://<IP>:8081, así que se
// avisa antes de abrir Google (L-06). Con --tunnel la dirección tiene nombre de host.
const IP_NO_LOCAL = /^(?!127\.)\d{1,3}(\.\d{1,3}){3}$/;

WebBrowser.maybeCompleteAuthSession();

export function resolverRedirectUri(): string {
  // En Expo Go (desarrollo): forzamos el esquema exp:// para resolver el túnel
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    return `exp://${hostUri}`;
  }
  if (Constants.linkingUri && (Constants.linkingUri.startsWith('exp://') || Constants.linkingUri.startsWith('exps://'))) {
    return Constants.linkingUri.replace(/\/--($|\/.*$)/, '');
  }

  // En el APK standalone: usamos path explícito (lavacarti://auth-callback)
  // para evitar que Chrome en Android descarte el deep link por "host vacío"
  return AuthSession.makeRedirectUri({
    scheme: 'lavacarti',
    path: 'auth-callback',
  });
}

// Flujo OAuth web con PKCE / Deep Link seguro para Android e iOS.
export async function iniciarSesionConGoogle(): Promise<Sesion | null> {
  const supabase = obtenerSupabase();
  const redirectTo = resolverRedirectUri();

  if (IP_NO_LOCAL.test(new URL(redirectTo).hostname)) throw new Error(MSG_GOOGLE_REQUIERE_TUNEL);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) throw new Error(MSG_ERROR_GOOGLE);

  const resultado = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, {
    showInRecents: true,
  });

  let callbackUrl: string | null = resultado.type === 'success' ? resultado.url : null;

  // Fallback robusto para Android:
  // Si Android devolvió 'dismiss' por race condition entre AppState y CustomTabs,
  // verificamos si la URL de redirección con el código llegó a través de Linking.
  if (!callbackUrl) {
    const urlInicial = await Linking.getInitialURL();
    if (urlInicial && (urlInicial.includes('code=') || urlInicial.includes('access_token='))) {
      callbackUrl = urlInicial;
    }
  }

  // Si aún no está disponible y estamos en Android, esperamos brevemente a que el evento de Linking se propague
  if (!callbackUrl && Platform.OS === 'android') {
    callbackUrl = await new Promise<string | null>((resolve) => {
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const sub = Linking.addEventListener('url', (event) => {
        if (event.url && (event.url.includes('code=') || event.url.includes('access_token='))) {
          if (timeoutId) clearTimeout(timeoutId);
          sub.remove();
          resolve(event.url);
        }
      });
      timeoutId = setTimeout(() => {
        sub.remove();
        resolve(null);
      }, 2500);
    });
  }

  if (!callbackUrl) return null;

  // Extraer parámetros: soporta tanto PKCE (?code=...) como Implicit (#access_token=...)
  const urlObj = new URL(callbackUrl);
  let code = urlObj.searchParams.get('code');

  if (!code && urlObj.hash) {
    const hashLimpio = urlObj.hash.startsWith('#') ? urlObj.hash.slice(1) : urlObj.hash;
    const hashParams = new URLSearchParams(hashLimpio);
    code = hashParams.get('code');

    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken && refreshToken) {
      await tokenStorage.set(accessToken, refreshToken);
      return refrescarSesion();
    }
  }

  if (!code) throw new Error(MSG_ERROR_GOOGLE);

  const { data: canje, error: errorCanje } = await supabase.auth.exchangeCodeForSession(code);
  if (errorCanje || !canje.session) throw new Error(MSG_ERROR_GOOGLE);

  await tokenStorage.set(canje.session.access_token, canje.session.refresh_token);
  return refrescarSesion();
}
