export const env = {
  apiUrl: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL || '',
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
  mapboxToken:
    import.meta.env.VITE_MAPBOX_ACCESS_TOKEN ||
    'pk.eyJ1IjoibGF2YWF1dG9zZmxhc2h3YXNoMSIsImEiOiJjbXY4ODVuZmYwZnBtMnhvbDFwcnYxc3kxIn0.v_tfYQR4IdfGZk5hZwd-Tg',
};
