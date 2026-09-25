import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Valores falsos: tienen prioridad sobre el .env, así las pruebas e2e nunca llegan a Supabase real.
    env: {
      SUPABASE_URL: 'https://e2e.supabase.test',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e',
      SUPABASE_SERVICE_ROLE_KEY: 'e2e-service-role',
    },
  },
});
