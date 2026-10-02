// Edad mínima para usar el servicio (RF-35, D-5).
export const EDAD_MINIMA = 18;

// Meses como los escribe la cédula colombiana (español) o Didit (inglés).
const MESES: Record<string, number> = {
  ENE: 1, JAN: 1, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AGO: 8, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DIC: 12, DEC: 12,
};

// Fecha de nacimiento en «1998-04-12» o «10-MAY-1995». null si no se entiende.
export function parsearFechaNacimiento(texto: string): { anio: number; mes: number; dia: number } | null {
  const t = texto.trim().toUpperCase();
  let anio: number, mes: number, dia: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  const cedula = /^(\d{1,2})[-/ ]([A-Z]{3})[-/ ](\d{4})$/.exec(t);
  if (iso) {
    [anio, mes, dia] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else if (cedula && MESES[cedula[2]]) {
    [anio, mes, dia] = [Number(cedula[3]), MESES[cedula[2]], Number(cedula[1])];
  } else {
    return null;
  }
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) return null;
  return { anio, mes, dia };
}

// Colombia está en UTC-5 todo el año (sin horario de verano).
const DESFASE_COLOMBIA_MS = -5 * 60 * 60 * 1000;

// Años cumplidos en el día de Colombia que corresponde a `ahora`.
export function edadEn(nacimiento: { anio: number; mes: number; dia: number }, ahora: Date): number {
  const hoy = new Date(ahora.getTime() + DESFASE_COLOMBIA_MS);
  const [anio, mes, dia] = [hoy.getUTCFullYear(), hoy.getUTCMonth() + 1, hoy.getUTCDate()];
  const yaCumplio = mes > nacimiento.mes || (mes === nacimiento.mes && dia >= nacimiento.dia);
  return anio - nacimiento.anio - (yaCumplio ? 0 : 1);
}
