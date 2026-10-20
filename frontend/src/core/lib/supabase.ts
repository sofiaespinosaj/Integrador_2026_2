import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const MSG_GOOGLE_NO_CONFIGURADO = 'El inicio de sesión con Google no está configurado';

let cliente: SupabaseClient | null = null;

function leerConfig() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error(MSG_GOOGLE_NO_CONFIGURADO);
  return { url, key };
}

// Solo para el flujo de Google (D-13): signInWithOAuth + exchangeCodeForSession.
// Sin sesión propia: los tokens pasan a SecureStore y todo lo demás va por la API.
// Se crea al usarse, así la App funciona aunque falten estas variables.
export function obtenerSupabase(): SupabaseClient {
  if (!cliente) {
    const { url, key } = leerConfig();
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

// Cliente que actúa COMO EL USUARIO (rol authenticated, con RLS) usando el access token de la App. Sirve para llamadas directas a
// Supabase que las políticas deben atribuir a una persona, p. ej. subir evidencias a Storage (HU16). No guarda sesión ni toca
// el cliente compartido de arriba (que es solo del flujo de Google): se crea por llamada.
export function obtenerSupabaseConToken(accessToken: string): SupabaseClient {
  const { url, key } = leerConfig();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
