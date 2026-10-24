import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { ComparadorEstadoVehiculo } from './application/comparador-estado-vehiculo.js';
import { CrearReporteUseCase, ObtenerReporteUseCase } from './application/casos-de-uso.js';
import { ResolverDesacuerdoUseCase, ResponderReporteUseCase } from './application/casos-de-uso-validacion.js';
import { DecisionIaPorServicio } from './application/decision-ia-por-servicio.js';
import { NotificadorComparativo } from './application/notificador-comparativo.js';
import { ObtenerEstadoReporteUseCase, SenalCobroHu19, SenalCobroSql } from './application/senal-cobro.js';
import { ColaComparativos, ProcesadorComparativos } from './application/procesador-comparativos.service.js';
import { BarridoComparativos } from './infrastructure/barrido-comparativos.js';
import { ComparadorCompatibleOpenAi } from './infrastructure/comparador.compatible-openai.js';
import { SupabaseNotificadorComparativo } from './infrastructure/supabase-notificador-comparativo.js';
import { ReportesComparativoController } from './presentation/reportes-comparativo.controller.js';
import { ReportesComparativoModule } from './reportes-comparativo.module.js';

// Humo de la inyección de dependencias: el grafo del módulo se arma de verdad (sin red: el cliente de Supabase es perezoso). Si falta un proveedor o hay un ciclo,
// esto falla aquí y no al arrancar el contenedor. Valores inventados.
const BASE = { SUPABASE_URL: 'https://proyecto.invalido.test', SUPABASE_SERVICE_ROLE_KEY: 'llave-inventada' };

async function compilar(entorno: Record<string, string>) {
  return Test.createTestingModule({
    imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ ...BASE, ...entorno })] }), ReportesComparativoModule],
  }).compile();
}

describe('HU19 · el módulo se arma (inyección de dependencias)', () => {
  it('por defecto la IA está APAGADA: comparador inactivo, ninguna cuenta con IA, y todo se resuelve', async () => {
    const m = await compilar({});
    expect(m.get(ReportesComparativoController)).toBeInstanceOf(ReportesComparativoController);
    expect(m.get(CrearReporteUseCase)).toBeInstanceOf(CrearReporteUseCase);
    expect(m.get(ObtenerReporteUseCase)).toBeInstanceOf(ObtenerReporteUseCase);
    expect(m.get(BarridoComparativos)).toBeInstanceOf(BarridoComparativos);
    expect(m.get(ResponderReporteUseCase)).toBeInstanceOf(ResponderReporteUseCase);
    expect(m.get(SenalCobroHu19)).toBeInstanceOf(SenalCobroSql);
    expect(m.get(ObtenerEstadoReporteUseCase)).toBeInstanceOf(ObtenerEstadoReporteUseCase);
    expect(m.get(ResolverDesacuerdoUseCase)).toBeInstanceOf(ResolverDesacuerdoUseCase);
    expect(m.get(NotificadorComparativo)).toBeInstanceOf(SupabaseNotificadorComparativo);
    expect(m.get(ColaComparativos)).toBe(m.get(ProcesadorComparativos));
    expect(m.get(ComparadorEstadoVehiculo).activo).toBe(false);
    expect(m.get(DecisionIaPorServicio).decidir({ clienteId: '11111111-1111-4111-8111-111111111111' })).toBe(false);
    await m.close();
  });

  it('con TODAS las condiciones del .env el comparador real se enciende sin tocar código, y la lista decide por cuenta', async () => {
    const CLIENTE = '11111111-1111-4111-8111-111111111111';
    const m = await compilar({
      DANOS_IA_ACTIVA: 'true', COMPARATIVO_IA_ACTIVA: 'true', COMPARATIVO_PROMPT_CALIBRADO: 'comparativo-v1',
      VISION_BASE_URL: 'https://proveedor.invalido.test/v1', VISION_MODEL: 'modelo-x', VISION_API_KEY: 'llave-de-prueba',
      COMPARATIVO_IA_CLIENTES_PERMITIDOS: CLIENTE,
    });
    expect(m.get(ComparadorEstadoVehiculo)).toBeInstanceOf(ComparadorCompatibleOpenAi);
    const decision = m.get(DecisionIaPorServicio);
    expect(decision.decidir({ clienteId: CLIENTE })).toBe(true);
    expect(decision.decidir({ clienteId: '22222222-2222-4222-8222-222222222222' })).toBe(false);
    await m.close();
  });

  it('un límite inválido detiene el arranque nombrando la variable', async () => {
    await expect(compilar({ COMPARATIVO_MAX_LLAMADAS: '0' })).rejects.toThrow(/COMPARATIVO_MAX_LLAMADAS/);
  });
});
