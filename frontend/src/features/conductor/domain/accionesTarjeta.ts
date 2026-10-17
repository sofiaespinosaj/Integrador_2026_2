import type { AvanceInspeccion } from '@/features/inspeccion/domain/avance';
import { accionReporteTarjeta, type ReporteParaTarjeta } from '@/features/reporte-inicial/domain/acciones';

// HU13 · T53 — Qué botones muestra la tarjeta del servicio asignado según el estado del servicio. Solo decide la INTERFAZ: no cambia
// la máquina de estados ni llama a nada. El texto de cada botón no promete más de lo que hace:
//  · «Ver detalle del servicio» abre el detalle (solo lectura), no una ruta;
//  · «Iniciar inspección del vehículo» lleva a la pantalla de la inspección, donde se confirma el inicio (transición de HU09);
//  · con las obligatorias confirmadas pero sin cerrar, el principal es «Revisar y cerrar inspección»;
//  · cerrada la inspección NO hay «siguiente paso» (pasar a `en_camino_lavadero` no tiene botón en la app: lo habilita HU15, RF-54).
//  · HU15: con la inspección cerrada y el estado del reporte CONOCIDO, el principal es el reporte de estado inicial («Elaborar…», «Revisar y
//    enviar…», «Ver reporte enviado»…) y la ayuda dice en qué va; sin ese dato (cargando, sin red) la tarjeta queda exactamente como arriba.
// Etiquetas accesibles: empiezan por el texto visible del botón; no repiten la línea de ayuda, que ya se lee como texto aparte; y el
// avance se lee «n de total fotos obligatorias» (el texto visible sigue siendo «(n/total)»).
export type DestinoAccion = 'detalle' | 'inspeccion' | 'reporte';

export interface AccionTarjeta {
  texto: string;
  destino: DestinoAccion;
  // Lo que anuncia el lector de pantalla.
  etiqueta: string;
}

export interface AccionesTarjeta {
  principal: AccionTarjeta | null;
  secundaria: AccionTarjeta | null;
  // Línea de ayuda bajo el botón principal.
  ayuda: string | null;
  // Etiqueta informativa NO pulsable (inspección completa).
  sello: string | null;
}

export const TEXTO_VER_DETALLE = 'Ver detalle del servicio';
export const TEXTO_INICIAR_INSPECCION = 'Iniciar inspección del vehículo';
export const AYUDA_INICIAR_INSPECCION =
  'Púlsalo cuando tengas el vehículo contigo';
export const TEXTO_CONTINUAR_INSPECCION = 'Continuar inspección';
export const TEXTO_REVISAR_Y_CERRAR = 'Revisar y cerrar inspección';
export const SELLO_INSPECCION_COMPLETA = 'Inspección completa';
export const TEXTO_VER_FOTOS = 'Ver fotos';
export const ETIQUETA_VER_FOTOS = 'Ver fotos de la inspección';

const verDetalle: AccionTarjeta = {
  texto: TEXTO_VER_DETALLE,
  destino: 'detalle',
  etiqueta: TEXTO_VER_DETALLE,
};

const fotosObligatorias = (avance: AvanceInspeccion) =>
  `${avance.confirmados} de ${avance.total} fotos obligatorias`;

export function accionesDeTarjeta(
  estado: string,
  avance: AvanceInspeccion | null,
  // HU15: estado del reporte de estado inicial (solo se usa con la inspección cerrada). null o ausente = todavía no se sabe.
  reporte?: ReporteParaTarjeta | null,
): AccionesTarjeta {
  switch (estado) {
    case 'en_camino_recogida':
      return {
        principal: {
          texto: TEXTO_INICIAR_INSPECCION,
          destino: 'inspeccion',
          etiqueta: TEXTO_INICIAR_INSPECCION,
        },
        secundaria: verDetalle,
        ayuda: AYUDA_INICIAR_INSPECCION,
        sello: null,
      };
    case 'inspeccion_inicial': {
      if (avance?.cerrada) {
        if (reporte) {
          const r = accionReporteTarjeta(reporte);
          return {
            principal: { texto: r.texto, destino: 'reporte', etiqueta: r.texto },
            secundaria: {
              texto: TEXTO_VER_FOTOS,
              destino: 'inspeccion',
              etiqueta: ETIQUETA_VER_FOTOS,
            },
            ayuda: r.ayuda,
            sello: SELLO_INSPECCION_COMPLETA,
          };
        }
        return {
          principal: null,
          secundaria: {
            texto: TEXTO_VER_FOTOS,
            destino: 'inspeccion',
            etiqueta: ETIQUETA_VER_FOTOS,
          },
          ayuda: null,
          sello: SELLO_INSPECCION_COMPLETA,
        };
      }
      // Todas las obligatorias confirmadas y sin cerrar: lo que falta es revisar y cerrar, no «continuar».
      if (avance && avance.total > 0 && avance.confirmados >= avance.total) {
        return {
          principal: {
            texto: TEXTO_REVISAR_Y_CERRAR,
            destino: 'inspeccion',
            etiqueta: `${TEXTO_REVISAR_Y_CERRAR}, ${fotosObligatorias(avance)}`,
          },
          secundaria: verDetalle,
          ayuda: null,
          sello: null,
        };
      }
      // Sin el avance (todavía cargando o sin red) el botón dice solo «Continuar inspección», sin inventar una cuenta.
      const texto = avance
        ? `${TEXTO_CONTINUAR_INSPECCION} (${avance.confirmados}/${avance.total})`
        : TEXTO_CONTINUAR_INSPECCION;
      const etiqueta = avance
        ? `${TEXTO_CONTINUAR_INSPECCION}, ${fotosObligatorias(avance)}`
        : TEXTO_CONTINUAR_INSPECCION;
      return {
        principal: { texto, destino: 'inspeccion', etiqueta },
        secundaria: verDetalle,
        ayuda: null,
        sello: null,
      };
    }
    default:
      // conductor_asignado y los estados posteriores a la inspección: solo el detalle (no promete una ruta).
      return {
        principal: verDetalle,
        secundaria: null,
        ayuda: null,
        sello: null,
      };
  }
}
