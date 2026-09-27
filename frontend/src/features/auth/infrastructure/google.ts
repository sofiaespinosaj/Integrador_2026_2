import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import type { Rol, Sesion } from '@/features/auth/domain/tipos';
import { obtenerSupabase } from '@/core/lib/supabase';

const ROLES: Rol[] = ['cliente', 'conductor', 'admin'];
export const MSG_ERROR_GOOGLE = 'No se pudo iniciar sesión con Google. Intenta de nuevo';
export const MSG_GOOGLE_REQUIERE_TUNEL =
  'Para entrar con Google en Expo Go, inicia Expo con: npx expo start --tunnel';

// Supabase rechaza direcciones de regreso cuyo host es una IP (salvo 127.0.0.1) y manda a su
// Site URL (localhost). En Expo Go por red local la dirección es exp://<IP>:8081, así que se
// avisa antes de abrir Google (L-06). Con --tunnel la dirección tiene nombre de host.
const IP_NO_LOCAL = /^(?!127\.)\d{1,3}(\.\d{1,3}){3}$/;

// Flujo OAuth web con PKCE (RF-25, RF-26, design.md §5.4). Devuelve null si la persona
// cancela o cierra la pantalla de Google (RF-28). No se llama a supabase.auth.signOut():
// revocaría la sesión recién obtenida (D-13).
export async function iniciarSesionConGoogle(): Promise<Sesion | null> {
  const supabase = obtenerSupabase();
  // Con --tunnel: exp://<id>.exp.direct (autorizado en Supabase con el comodín exp://**).
  const redirectTo = AuthSession.makeRedirectUri();
  if (IP_NO_LOCAL.test(new URL(redirectTo).hostname)) throw new Error(MSG_GOOGLE_REQUIERE_TUNEL);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw new Error(MSG_ERROR_GOOGLE);

  const resultado = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (resultado.type !== 'success') return null;

  const code = new URL(resultado.url).searchParams.get('code');
  if (!code) throw new Error(MSG_ERROR_GOOGLE);

  const { data: canje, error: errorCanje } = await supabase.auth.exchangeCodeForSession(code);
  if (errorCanje || !canje.session) throw new Error(MSG_ERROR_GOOGLE);

  const { session } = canje;
  const role = session.user.app_metadata?.role as Rol | undefined;
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
    user: {
      id: session.user.id,
      email: session.user.email ?? '',
      role: role && ROLES.includes(role) ? role : null,
      profileCompleted: session.user.user_metadata?.profile_completed ?? false,
    },
  };
}
