import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import type { Rol, Sesion } from '../api/tipos';
import { obtenerSupabase } from '../lib/supabase';

const ROLES: Rol[] = ['cliente', 'conductor', 'admin'];
export const MSG_ERROR_GOOGLE = 'No se pudo iniciar sesión con Google. Intenta de nuevo';

// Flujo OAuth web con PKCE (RF-25, RF-26, design.md §5.4). Devuelve null si la persona
// cancela o cierra la pantalla de Google (RF-28). No se llama a supabase.auth.signOut():
// revocaría la sesión recién obtenida (D-13).
export async function iniciarSesionConGoogle(): Promise<Sesion | null> {
  const supabase = obtenerSupabase();
  // En Expo Go: exp://<IP>:8081 (autorizado en Supabase con el comodín exp://**).
  const redirectTo = AuthSession.makeRedirectUri();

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
    },
  };
}
