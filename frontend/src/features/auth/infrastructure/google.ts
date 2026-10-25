import Constants from 'expo-constants';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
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
  const uri = AuthSession.makeRedirectUri();

  // En Expo SDK 58, los túneles usan el nuevo dominio *.on.expo.app.
  // expo-linking no tiene aún on.expo.app en su regex interno y cae por error en
  // el esquema personalizado ('lavacarti://'). En Expo Go, Android no tiene registrado
  // 'lavacarti://' (solo 'exp://'/'exps://'). Por tanto, forzamos el host de Expo Go.
  if (uri.startsWith('lavacarti://') || uri.startsWith('lavacarti:')) {
    const hostUri = Constants.expoConfig?.hostUri;
    if (hostUri) {
      return `exp://${hostUri}`;
    }
    if (Constants.linkingUri && (Constants.linkingUri.startsWith('exp://') || Constants.linkingUri.startsWith('exps://'))) {
      return Constants.linkingUri.replace(/\/--($|\/.*$)/, '');
    }
  }

  return uri;
}

// Flujo OAuth web con PKCE (RF-25, RF-26, design.md §5.4). Devuelve null si la persona
// cancela o cierra la pantalla de Google (RF-28). No se llama a supabase.auth.signOut():
// revocaría la sesión recién obtenida (D-13).
export async function iniciarSesionConGoogle(): Promise<Sesion | null> {
  const supabase = obtenerSupabase();
  const redirectTo = resolverRedirectUri();

  if (IP_NO_LOCAL.test(new URL(redirectTo).hostname)) throw new Error(MSG_GOOGLE_REQUIERE_TUNEL);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });
  if (error || !data.url) throw new Error(MSG_ERROR_GOOGLE);

  const resultado = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (resultado.type !== 'success') return null;

  const code = new URL(resultado.url).searchParams.get('code');
  if (!code) throw new Error(MSG_ERROR_GOOGLE);

  const { data: canje, error: errorCanje } = await supabase.auth.exchangeCodeForSession(code);
  if (errorCanje || !canje.session) throw new Error(MSG_ERROR_GOOGLE);

  // El perfil, la verificación y las políticas pendientes los decide la API desde sus tablas,
  // nunca user_metadata, que la persona puede editar (HU32, S-1). Se guardan los tokens de
  // Google y se renueva una vez con la API, que devuelve la sesión completa.
  await tokenStorage.set(canje.session.access_token, canje.session.refresh_token);
  return refrescarSesion();
}
