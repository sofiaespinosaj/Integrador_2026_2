import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';

// Cliente de Supabase EXCLUSIVAMENTE para autenticación (signIn / signOut)
export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
