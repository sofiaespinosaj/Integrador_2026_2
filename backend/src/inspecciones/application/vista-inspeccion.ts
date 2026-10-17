import { ANGULOS_OBLIGATORIOS, PLANTILLA_ANGULOS, VERSION_PLANTILLA, type Orientacion, type SiluetaId } from '../domain/plantilla-angulos.js';
import { estadoDeAvance, evaluarCierre, type EstadoAvance, type EstadoToma } from '../domain/reglas-captura.js';
import type { InspeccionRegistro, ProblemaGuardado, TomaRegistro } from './inspecciones.repositorio.js';

// HU13 — Lo que la app recibe de una inspección y de una toma. NUNCA incluye la ruta del objeto en Storage ni la clave de la toma.
// Los datos que faltan van como `null` (no `undefined`), para que la app no pinte "undefined".

export interface VistaAngulo {
  id: string;
  etiqueta: string;
  instruccion: string;
  obligatorio: boolean;
  orientacion: Orientacion;
  silueta: SiluetaId;
  orden: number;
  estado: EstadoAvance;
  fotoId: string | null;
  intento: number | null;
  aceptable: boolean | null;
  problemas: ProblemaGuardado[];
  conAdvertencias: boolean;
}

export interface VistaInspeccion {
  servicioId: string;
  iniciada: boolean;
  cerrada: boolean;
  version: number;
  angulos: VistaAngulo[];
  puedeCerrar: boolean;
  faltan: string[];
}

export interface VistaToma {
  id: string;
  angulo: string;
  intento: number;
  estado: EstadoToma;
  aceptable: boolean | null;
  problemas: ProblemaGuardado[];
  conAdvertencias: boolean;
  repetida: boolean;
}

const esVigente = (t: TomaRegistro) => t.estado === 'subida' || t.estado === 'confirmada';

export function construirVista(servicioId: string, inspeccion: InspeccionRegistro | null, tomas: readonly TomaRegistro[]): VistaInspeccion {
  const vigentes = new Map(tomas.filter(esVigente).map((t) => [t.angulo, t]));
  const angulos: VistaAngulo[] = PLANTILLA_ANGULOS.map((a) => {
    const t = vigentes.get(a.id);
    return {
      id: a.id,
      etiqueta: a.etiqueta,
      instruccion: a.instruccion,
      obligatorio: a.obligatorio,
      orientacion: a.orientacion,
      silueta: a.silueta,
      orden: a.orden,
      estado: estadoDeAvance(t ? { estado: t.estado, conAdvertencias: t.conAdvertencias } : undefined),
      fotoId: t?.id ?? null,
      intento: t?.intento ?? null,
      aceptable: t?.aceptable ?? null,
      problemas: t ? t.problemas.map((p) => ({ codigo: p.codigo, texto: p.texto })) : [],
      conAdvertencias: t?.conAdvertencias ?? false,
    };
  });

  const confirmados = tomas.filter((t) => t.estado === 'confirmada').map((t) => t.angulo);
  const cierre = evaluarCierre(ANGULOS_OBLIGATORIOS, confirmados);
  const cerrada = inspeccion?.estado === 'cerrada';
  return {
    servicioId,
    iniciada: inspeccion !== null,
    cerrada,
    version: inspeccion?.versionPlantilla ?? VERSION_PLANTILLA,
    angulos,
    puedeCerrar: inspeccion !== null && !cerrada && cierre.puedeCerrar,
    faltan: cierre.faltan,
  };
}

export function vistaToma(toma: TomaRegistro, repetida = false): VistaToma {
  return {
    id: toma.id,
    angulo: toma.angulo,
    intento: toma.intento,
    estado: toma.estado,
    aceptable: toma.aceptable,
    problemas: toma.problemas.map((p) => ({ codigo: p.codigo, texto: p.texto })),
    conAdvertencias: toma.conAdvertencias,
    repetida,
  };
}
