import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ResumenRegulatorioConductor } from '../application/puertos.js';
import type { ConductorLeido } from '../domain/conductor-asignado.js';
import type { ResumenRegulatorio } from '../domain/resumen-regulatorio.js';
import { TEXTOS_RESUMEN } from '../domain/textos-resumen.js';
import { crearClienteAdmin } from './cliente-admin.js';

// HU44 · D-14 — Resumen de verificación REAL: sale de las consultas guardadas en `verificaciones_conductor` (HU27 RUNT, HU34 Policía, HU35 SIMIT).
//  · se muestra SOLO si la ÚLTIMA consulta de CADA una de las tres fuentes (`policia`, `simit`, `runt`) tiene `resultado = 'aprobado'`;
//    cualquier otra cosa (falta una fuente, `con_hallazgos`, `error_consulta`) → null: no se muestra nada, ni se insinúa;
//  · «última» = la de mayor `consultado_at` por fuente (una consulta nueva con hallazgos reemplaza a una aprobada anterior);
//  · `verificadoAl` = la más reciente de esas tres consultas (ISO 8601); `simulado: false` (la app no muestra el rótulo de demostración);
//  · solo lee `fuente`, `resultado` y `consultado_at`: nunca el `detalle` ni la evidencia de la consulta (datos del conductor);
//  · un error de la base se propaga: quien llama entrega el conductor sin resumen (nunca un error al cliente).
const FUENTES = ['policia', 'simit', 'runt'] as const;
type Fuente = (typeof FUENTES)[number];
const LIMITE_FILAS = 200;

@Injectable()
export class ResumenRegulatorioReal extends ResumenRegulatorioConductor {
  private readonly logger = new Logger(ResumenRegulatorioReal.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = crearClienteAdmin(config);
  }

  async obtener(conductor: ConductorLeido): Promise<ResumenRegulatorio | null> {
    const { data, error } = await this.admin
      .from('verificaciones_conductor')
      .select('fuente, resultado, consultado_at')
      .eq('conductor_id', conductor.conductorId)
      .order('consultado_at', { ascending: false })
      .limit(LIMITE_FILAS);
    if (error) {
      const codigo = (error as { code?: unknown }).code;
      this.logger.error(`Resumen de verificación: la consulta falló (código ${typeof codigo === 'string' ? codigo : 'sin código'})`);
      throw new Error('No se pudo leer las verificaciones');
    }
    return construirResumen((data ?? []) as unknown[]);
  }
}

interface Ultima {
  resultado: string;
  consultadoAt: number | null; // ms; null si la fecha no es válida
  iso: string | null;
}

// Pura (sin red): de las filas más recientes primero, toma la última por fuente y decide.
export function construirResumen(filas: unknown[]): ResumenRegulatorio | null {
  const ultimas = new Map<Fuente, Ultima>();
  for (const f of filas) {
    const fila = (typeof f === 'object' && f !== null ? f : {}) as Record<string, unknown>;
    const fuente = fila.fuente;
    if (typeof fuente !== 'string' || !(FUENTES as readonly string[]).includes(fuente)) continue; // fuentes que no son de este resumen
    if (typeof fila.resultado !== 'string') continue;
    const ms = typeof fila.consultado_at === 'string' ? Date.parse(fila.consultado_at) : Number.NaN;
    const valida = Number.isFinite(ms);
    const actual = ultimas.get(fuente as Fuente);
    // Se queda con la de fecha MÁS RECIENTE (no depende del orden en que lleguen las filas).
    if (!actual || (valida && (actual.consultadoAt === null || ms > actual.consultadoAt))) {
      ultimas.set(fuente as Fuente, { resultado: fila.resultado, consultadoAt: valida ? ms : null, iso: valida ? new Date(ms).toISOString() : null });
    }
  }

  for (const fuente of FUENTES) if (ultimas.get(fuente)?.resultado !== 'aprobado') return null;

  const fechas = FUENTES.map((fuente) => ultimas.get(fuente)?.consultadoAt).filter((x): x is number => typeof x === 'number');
  return {
    items: [
      { fuente: 'antecedentes', ...TEXTOS_RESUMEN.antecedentes },
      { fuente: 'runt', ...TEXTOS_RESUMEN.runt },
      { fuente: 'simit', ...TEXTOS_RESUMEN.simit },
    ],
    pie: TEXTOS_RESUMEN.pie,
    verificadoAl: fechas.length > 0 ? new Date(Math.max(...fechas)).toISOString() : null,
    simulado: false,
  };
}
