// HU44 — Aviso interno «mi foto de perfil cambió» (subida o quitada). Lo emite el perfil y lo escuchan los encabezados de Inicio (cliente y
// conductor) para volver a pedir la foto sin esperar a que venza la anterior. Sin red, sin React: una versión y suscriptores.
type Oyente = () => void;

let version = 0;
const oyentes = new Set<Oyente>();

export function notificarCambioFoto(): void {
  version += 1;
  for (const o of [...oyentes]) {
    try {
      o();
    } catch {
      /* un oyente que falle no debe impedir avisar a los demás */
    }
  }
}

export function versionDeFoto(): number {
  return version;
}

export function suscribirseACambiosDeFoto(oyente: Oyente): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}
