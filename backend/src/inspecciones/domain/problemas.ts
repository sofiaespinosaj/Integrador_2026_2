import type { Orientacion } from './plantilla-angulos.js';

// HU13 — Catálogo de problemas de calidad, con textos claros en español para el conductor (RF-18, RF-19).
//  · ADVERTENCIA: la toma se GUARDA con `aceptable = false`; el conductor puede repetirla o confirmarla con aceptación explícita.
//  · FALLA DURA: la toma se RECHAZA sin guardar nada; el conductor debe repetirla.
// Ningún texto puede contener undefined, null ni NaN (lo comprueba problemas.spec.ts).

export interface Problema {
  readonly codigo: string;
  readonly texto: string;
  readonly dura: boolean;
}

const advertencia = (codigo: string, texto: string): Problema => Object.freeze({ codigo, texto, dura: false });
const falla = (codigo: string, texto: string): Problema => Object.freeze({ codigo, texto, dura: true });

export const ADVERTENCIAS = Object.freeze({
  BORROSA: advertencia('BORROSA', 'Se ve borrosa. Sostén firme el celular y repite.'),
  OSCURA: advertencia('OSCURA', 'Está muy oscura. Busca más luz o enciende el flash.'),
  QUEMADA: advertencia('QUEMADA', 'Tiene demasiada luz o contraluz. Cambia el ángulo.'),
  RESOLUCION_BAJA: advertencia('RESOLUCION_BAJA', 'Acércate un poco o toma la foto con más resolución.'),
  // El texto exacto depende de la orientación esperada del ángulo: ver textoOrientacion().
  ORIENTACION: advertencia('ORIENTACION', 'Gira el celular en horizontal.'),
  SIN_DETALLE: advertencia('SIN_DETALLE', 'No se distingue detalle. Acércate o muestra otra parte.'),
  // La agrega la revisión de contenido (visión), no las métricas de calidad: ver application/revisor-contenido-imagen.ts.
  NO_ES_VEHICULO: advertencia('NO_ES_VEHICULO', 'No parece un vehículo. Toma la foto del carro.'),
});

export const FALLAS_DURAS = Object.freeze({
  FOTO_NO_ES_JPEG: falla('FOTO_NO_ES_JPEG', 'El archivo no es una foto válida.'),
  FOTO_MUY_GRANDE: falla('FOTO_MUY_GRANDE', 'La foto pesa demasiado. Vuelve a tomarla.'),
  FOTO_ILEGIBLE: falla('FOTO_ILEGIBLE', 'No pudimos leer la foto. Vuelve a tomarla.'),
  FOTO_FUERA_DE_LIMITES: falla('FOTO_FUERA_DE_LIMITES', 'La foto es demasiado grande en píxeles. Vuelve a tomarla.'),
  FOTO_GIRADA: falla('FOTO_GIRADA', 'La foto llegó girada. Vuelve a tomarla.'),
  FOTO_MUY_PEQUENA: falla('FOTO_MUY_PEQUENA', 'La foto es muy pequeña. Vuelve a tomarla.'),
});

export function todosLosProblemas(): readonly Problema[] {
  return [...Object.values(ADVERTENCIAS), ...Object.values(FALLAS_DURAS)];
}

const POR_CODIGO = new Map(todosLosProblemas().map((p) => [p.codigo, p]));

// Devuelve el problema o undefined; usa un Map (nombres como «toString» no existen).
export function buscarProblema(codigo: string): Problema | undefined {
  return POR_CODIGO.get(codigo);
}

// Texto del aviso de orientación según lo que el ángulo espera; «cualquiera» nunca avisa.
export function textoOrientacion(esperada: Orientacion): string | null {
  if (esperada === 'apaisada') return 'Gira el celular en horizontal.';
  if (esperada === 'vertical') return 'Gira el celular en vertical.';
  return null;
}
