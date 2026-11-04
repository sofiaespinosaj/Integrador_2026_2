import { Injectable } from '@nestjs/common';
import { ResumenRegulatorioConductor } from '../application/puertos.js';
import type { ConductorLeido } from '../domain/conductor-asignado.js';
import type { ResumenRegulatorio } from '../domain/resumen-regulatorio.js';
import { TEXTOS_RESUMEN } from '../domain/textos-resumen.js';

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
//  SIMULADO — ESTOS DATOS NO SON REALES.  No consulta ningún servicio externo ni la tabla verificaciones_conductor.
//  Ya NO está cableado en el módulo: la implementación vigente es `ResumenRegulatorioReal` (resumen-regulatorio.real.ts), que lee las consultas
//  guardadas. Se conserva para demostraciones y pruebas: para usarlo, cambiar UN `provide` en perfil-foto.module.ts. Devuelve `simulado: true`
//  y la app muestra «Información de demostración». Los textos vienen de domain/textos-resumen.ts (único archivo con los textos).
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
@Injectable()
export class ResumenRegulatorioSimulado extends ResumenRegulatorioConductor {
  async obtener(_conductor: ConductorLeido): Promise<ResumenRegulatorio> {
    return {
      items: [
        { fuente: 'antecedentes', ...TEXTOS_RESUMEN.antecedentes },
        { fuente: 'runt', ...TEXTOS_RESUMEN.runt },
        { fuente: 'simit', ...TEXTOS_RESUMEN.simit },
      ],
      pie: TEXTOS_RESUMEN.pie,
      // El simulado no inventa una fecha de aprobación.
      verificadoAl: null,
      simulado: true,
    };
  }
}
