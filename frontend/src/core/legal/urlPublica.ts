// Enlace al mismo documento en el sitio público (EXPO_PUBLIC_LEGAL_URL, T19), si la app lo conoce.
// Los documentos de relleno de la migración de HU32 (slug «tipo-1.0», p. ej. privacidad-1.0) no están
// en el sitio, así que no se enlazan hasta que `legal:sync` active los definitivos.
const SLUG_DE_RELLENO = /-\d+(\.\d+)+$/;

export function urlPublica(slug: string): string | null {
  const base = process.env.EXPO_PUBLIC_LEGAL_URL?.replace(/\/+$/, '');
  return base && !SLUG_DE_RELLENO.test(slug) ? `${base}/${slug}` : null;
}
