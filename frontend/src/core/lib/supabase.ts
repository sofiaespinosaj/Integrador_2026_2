import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const MSG_GOOGLE_NO_CONFIGURADO = 'El inicio de sesión con Google no está configurado';

let cliente: SupabaseClient | null = null;

// Solo para el flujo de Google (D-13): signInWithOAuth + exchangeCodeForSession.
// Sin sesión propia: los tokens pasan a SecureStore y todo lo demás va por la API.
// Se crea al usarse, así la App funciona aunque falten estas variables.
export function obtenerSupabase(): SupabaseClient {
  if (!cliente) {
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error(MSG_GOOGLE_NO_CONFIGURADO);
    cliente = createClient(url, key, {
      auth: {
        flowType: 'pkce',
        // En memoria: el code_verifier de PKCE vive mientras el navegador está abierto.
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cliente;
}
