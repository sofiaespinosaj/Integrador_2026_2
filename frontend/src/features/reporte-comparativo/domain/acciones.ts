import { textoFaltantes } from './errores';
import type { MotivoManual, VistaAnguloComparativo, VistaComparativo } from './tipos';

// HU19 · T37 · RH19-28, RH19-35, RH19-36, CA 24 — Qué muestra y qué permite la pantalla del conductor según el estado del reporte comparativo. PURO: solo
// decide la INTERFAZ; el servidor sigue siendo la autoridad (un estado desconocido o un dato raro falla CERRADO: solo lectura, sin confirmar ni auditar).

export type FaseComparativo = 'generando' | 'auditoria' | 'esperando_cliente' | 'sin_respuesta' | 'con_desacuerdo' | 'validado' | 'resuelto' | 'desconocida';

export interface AccionesComparativo {
  fase: FaseComparativo;
  // Confirmar, corregir, descartar o marcar un ángulo.
  puedeAuditar: boolean;
  // «Agregar diferencia».
  puedeAgregar: boolean;
  // «Confirmar reporte»: visible solo en borrador; deshabilitado con el motivo mientras falte revisar algo.
  confirmar: { visible: boolean; habilitado: boolean; motivo: string | null };
  // «Confirmar los N ángulos sin diferencias».
  sinDiferencias: { visible: boolean; cantidad: number };
  // Línea principal de estado para la persona.
  mensaje: string | null;
}

export const MENSAJE_GENERANDO = 'Comparando las fotos… Esto puede tardar un momento.';
export const MENSAJE_ESPERANDO_CLIENTE = 'Reporte confirmado. Esperando la validación del cliente.';
export const MENSAJE_SIN_RESPUESTA = 'El cliente no ha respondido en más de 24 horas. Contáctalo o pide ayuda a administración.';
export const MENSAJE_CON_DESACUERDO = 'El cliente no está de acuerdo. Administración revisará el caso.';
export const MENSAJE_VALIDADO = 'El cliente validó el reporte.';
export const MENSAJE_RESUELTO = 'Administración resolvió el caso.';
export const MENSAJE_ANALISIS_PARCIAL = 'El análisis automático quedó incompleto: revisa también los ángulos que no se analizaron.';

const TEXTO_MODO_MANUAL: Readonly<Record<MotivoManual, string>> = Object.freeze({
  ia_apagada: 'Reporte manual. El análisis automático no está disponible para este servicio. Marca cada ángulo como «igual» o registra la diferencia que veas.',
  fallo_proveedor: 'El análisis automático no estuvo disponible: compara las fotos a mano.',
  tiempo_agotado: 'El análisis automático tardó demasiado: compara las fotos a mano.',
  tope_excedido: 'Se alcanzó el límite del análisis automático: compara las fotos a mano.',
  salida_invalida: 'El análisis automático no dio un resultado utilizable: compara las fotos a mano.',
});

const SOLO_LECTURA = (fase: FaseComparativo, mensaje: string | null): AccionesComparativo => ({
  fase,
  puedeAuditar: false,
  puedeAgregar: false,
  confirmar: { visible: false, habilitado: false, motivo: null },
  sinDiferencias: { visible: false, cantidad: 0 },
  mensaje,
});

const ABIERTAS: readonly string[] = ['propuesta', 'confirmada', 'corregida', 'agregada_a_mano'];

// Ángulos comparables sin marca y sin diferencias abiertas ni vigentes: los que «Confirmar los N sin diferencias» marcaría de una vez (igual que la base).
export const angulosSinDiferencias = (angulos: readonly VistaAnguloComparativo[]): number =>
  angulos.filter((a) => a.resultado === 'comparable' && a.marca === 'pendiente' && !a.diferencias.some((d) => ABIERTAS.includes(d.estado))).length;

const propuestasDe = (angulos: readonly VistaAnguloComparativo[]): number => angulos.reduce((n, a) => n + a.diferencias.filter((d) => d.estado === 'propuesta').length, 0);
const sinMarcarDe = (angulos: readonly VistaAnguloComparativo[]): number => angulos.filter((a) => a.resultado === 'comparable' && a.marca === 'pendiente').length;

export function accionesComparativo(v: VistaComparativo): AccionesComparativo {
  switch (v.estado) {
    case 'generando':
      return SOLO_LECTURA('generando', MENSAJE_GENERANDO);

    case 'borrador_ia':
    case 'borrador_manual': {
      const falta = textoFaltantes({ propuestas: propuestasDe(v.angulos), angulosSinMarca: sinMarcarDe(v.angulos) });
      const avisos = [v.motivoManual ? TEXTO_MODO_MANUAL[v.motivoManual] : null, v.analisisParcial === true ? MENSAJE_ANALISIS_PARCIAL : null].filter((t): t is string => t !== null);
      const cantidad = angulosSinDiferencias(v.angulos);
      return {
        fase: 'auditoria',
        puedeAuditar: true,
        puedeAgregar: true,
        confirmar: { visible: true, habilitado: falta === null, motivo: falta === null ? null : `Antes de confirmar revisa: ${falta}.` },
        sinDiferencias: { visible: cantidad > 0, cantidad },
        mensaje: avisos.length > 0 ? avisos.join(' ') : null,
      };
    }

    case 'confirmado_conductor':
      return v.sinRespuesta ? SOLO_LECTURA('sin_respuesta', MENSAJE_SIN_RESPUESTA) : SOLO_LECTURA('esperando_cliente', MENSAJE_ESPERANDO_CLIENTE);
    case 'con_desacuerdo':
      return SOLO_LECTURA('con_desacuerdo', MENSAJE_CON_DESACUERDO);
    case 'validado_cliente':
      return SOLO_LECTURA('validado', MENSAJE_VALIDADO);
    case 'resuelto_admin':
      return SOLO_LECTURA('resuelto', MENSAJE_RESUELTO);

    default:
      return SOLO_LECTURA('desconocida', null);
  }
}

// Qué botón de marca lleva un ángulo: «quitar» (estaba «igual»), «marcar» (pendiente y sin diferencias abiertas ni vigentes) o ninguno. Igual que la base: «con
// diferencias» se quita descartando sus diferencias, y un ángulo no comparable no se marca.
export function botonDeMarca(a: VistaAnguloComparativo): 'quitar' | 'marcar' | null {
  if (a.resultado !== 'comparable') return null;
  if (a.marca === 'igual') return 'quitar';
  if (a.marca === 'pendiente' && !a.diferencias.some((d) => ABIERTAS.includes(d.estado))) return 'marcar';
  return null;
}

export const SIN_PORCENTAJE = 'Sin porcentaje';

// «66,7 %» con coma decimal; «(provisional)» mientras el reporte es borrador. Nunca 0 % ni NaN cuando no hay porcentaje.
export function textoPorcentaje(valor: number | null | undefined, provisional: boolean): string {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > 100) return SIN_PORCENTAJE;
  const texto = `${String(valor).replace('.', ',')} %`;
  return provisional ? `${texto} (provisional)` : texto;
}

// Consulta periódica al servidor: solo mientras el reporte se genera. Cada 3 s; las horas siempre las da el servidor.
export const INTERVALO_CONSULTA_GENERANDO_MS = 3000;
export const intervaloDeConsultaMs = (estado: unknown): number | null => (estado === 'generando' ? INTERVALO_CONSULTA_GENERANDO_MS : null);
