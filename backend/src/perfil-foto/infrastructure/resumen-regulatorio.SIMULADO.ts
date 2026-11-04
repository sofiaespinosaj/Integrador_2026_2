import { Injectable } from '@nestjs/common';
import { ResumenRegulatorioConductor } from '../application/puertos.js';
import type { ConductorLeido } from '../domain/conductor-asignado.js';
import type { ResumenRegulatorio } from '../domain/resumen-regulatorio.js';

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
//  SIMULADO — ESTOS DATOS NO SON REALES.  No consulta ningún servicio externo ni la tabla verificaciones_conductor.
//  Es el ÚNICO lugar de la plataforma donde viven los textos del resumen de verificación (HU44, RF-09). HU27 (RUNT), HU34 (Policía) y
//  HU35 (SIMIT) lo reemplazan implementando `ResumenRegulatorioConductor` con datos reales y cambiando UN `provide` en perfil-foto.module.ts;
//  la interfaz de la app no cambia. Mientras sea simulado, la respuesta lleva `simulado: true` y la app muestra «Información de demostración».
//  Con el interruptor RESUMEN_REGULATORIO_ACTIVO apagado (por defecto) este resumen no sale nunca. Ver README.md de la HU: checklist de salida.
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
@Injectable()
export class ResumenRegulatorioSimulado extends ResumenRegulatorioConductor {
  async obtener(_conductor: ConductorLeido): Promise<ResumenRegulatorio> {
    return {
      items: [
        { fuente: 'antecedentes', etiqueta: 'Antecedentes judiciales', valor: '0' },
        { fuente: 'runt', etiqueta: 'RUNT', valor: 'Licencia vigente' },
        { fuente: 'simit', etiqueta: 'SIMIT', valor: '0 multas' },
      ],
      pie: 'Verificado al aprobar su cuenta',
      // No existe una columna de fecha de aprobación (diseño §1d): el pie va sin fecha.
      verificadoAl: null,
      simulado: true,
    };
  }
}
