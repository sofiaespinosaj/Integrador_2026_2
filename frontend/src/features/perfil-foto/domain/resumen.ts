// HU44 · T-24 · RF-08 — Resumen de verificación del conductor tal como llega del servidor. La app NO tiene los textos del resumen (RF-09.2):
// pinta lo que recibe. La única frase propia es el rótulo de demostración, que SOLO se muestra cuando el servidor lo indica (simulado: true).
export interface ItemResumenVista {
  fuente: string;
  etiqueta: string;
  valor: string;
}

export interface ResumenVista {
  items: ItemResumenVista[];
  pie: string;
  // ISO 8601 o null (hoy no existe una fecha de aprobación).
  verificadoAl: string | null;
  simulado: boolean;
}

export const ROTULO_DEMOSTRACION = 'Información de demostración';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// «12 oct 2026» a partir del día del ISO (YYYY-MM-DD…), sin depender de la zona horaria del teléfono. Sin fecha válida, cadena vacía.
export function fechaDelPie(verificadoAl: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof verificadoAl === 'string' ? verificadoAl : '');
  if (!m) return '';
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return '';
  return `${dia} ${MESES[mes - 1]} ${m[1]}`;
}

// Pie con la fecha de aprobación si existe: «<pie> · 12 oct 2026».
export function textoPie(r: Pick<ResumenVista, 'pie' | 'verificadoAl'>): string {
  const fecha = fechaDelPie(r.verificadoAl);
  return fecha ? `${r.pie} · ${fecha}` : r.pie;
}

// El rótulo solo cuando el servidor dice que es simulado (estrictamente `true`).
export const rotuloDe = (r: Pick<ResumenVista, 'simulado'>): string | null => (r.simulado === true ? ROTULO_DEMOSTRACION : null);

// Valida lo que llega: si no tiene la forma esperada, no hay resumen (nunca se pinta algo a medias). Sin ítems tampoco.
export function aResumen(datos: unknown): ResumenVista | null {
  if (typeof datos !== 'object' || datos === null) return null;
  const d = datos as Record<string, unknown>;
  if (!Array.isArray(d.items) || typeof d.pie !== 'string') return null;
  const items: ItemResumenVista[] = [];
  for (const it of d.items) {
    const i = (typeof it === 'object' && it !== null ? it : {}) as Record<string, unknown>;
    if (typeof i.etiqueta !== 'string' || typeof i.valor !== 'string' || i.etiqueta === '' || i.valor === '') return null;
    items.push({ fuente: typeof i.fuente === 'string' ? i.fuente : '', etiqueta: i.etiqueta, valor: i.valor });
  }
  if (items.length === 0) return null;
  return { items, pie: d.pie, verificadoAl: typeof d.verificadoAl === 'string' ? d.verificadoAl : null, simulado: d.simulado === true };
}
