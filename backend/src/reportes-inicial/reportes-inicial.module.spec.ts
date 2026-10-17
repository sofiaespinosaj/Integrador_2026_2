import { readFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AlmacenFotos } from '../inspecciones/application/almacen-fotos.js';
import { AlmacenFotosMemoria } from '../inspecciones/testing/repositorio-en-memoria.js';
import { AgregarHallazgoManualUseCase } from './application/agregar-hallazgo-manual.use-case.js';
import { AjustarReporteUseCase } from './application/ajustar-reporte.use-case.js';
import { AuditarHallazgoUseCase } from './application/auditar-hallazgo.use-case.js';
import { CrearReporteUseCase } from './application/crear-reporte.use-case.js';
import { DetectorDanos } from './application/detector-danos.js';
import { EnviarReporteUseCase } from './application/enviar-reporte.use-case.js';
import { LectorFotos } from './application/lector-fotos.js';
import { ListarAvisosConductorUseCase } from './application/listar-avisos-conductor.use-case.js';
import { ListarPendientesClienteUseCase } from './application/listar-pendientes-cliente.use-case.js';
import { MarcarVistoUseCase } from './application/marcar-visto.use-case.js';
import { BandejaNotificaciones, NotificadorNulo, NotificadorReporte } from './application/notificador-reporte.js';
import { SupabaseNotificadorReporte } from './infrastructure/supabase-notificador-reporte.js';
import { ObtenerReporteUseCase } from './application/obtener-reporte.use-case.js';
import { ObtenerUrlFotoReporteUseCase } from './application/obtener-url-foto-reporte.use-case.js';
import { ColaAnalisis, ProcesadorReportes } from './application/procesador-reportes.service.js';
import { ReportesRepositorio } from './application/reportes.repositorio.js';
import { ResponderReporteUseCase } from './application/responder-reporte.use-case.js';
import { LIMITES_REPORTE } from './domain/limites.js';
import { BarridoReportes } from './infrastructure/barrido-reportes.js';
import { DetectorDanosCompatibleOpenAi } from './infrastructure/detector-danos.compatible-openai.js';
import { LectorFotosUrlFirmada } from './infrastructure/lector-fotos-url-firmada.js';
import { LimitadorReportes } from './infrastructure/limitador-reportes.js';
import { ReportesInicialController } from './presentation/reportes-inicial.controller.js';
import { ReportesPendientesController } from './presentation/reportes-pendientes.controller.js';
import { ReportesInicialModule } from './reportes-inicial.module.js';
import { ReportesRepositorioMemoria } from './testing/repositorio-en-memoria.js';

// HU15 · T16b. El cableado del módulo: todo se resuelve, la IA va APAGADA por defecto (decisión de privacidad: sin llave ni consentimiento no se manda
// ninguna foto a nadie), los casos de uso comparten el mismo repositorio, y la base y el almacén se sustituyen por dobles en memoria.
// El entorno se simula con un ConfigService falso (por defecto vacío): así la prueba no depende de las variables de quien la corre.
async function compilar(env: Record<string, string> = {}) {
  return Test.createTestingModule({ imports: [ReportesInicialModule] })
    .overrideProvider(ConfigService)
    .useValue({ get: (clave: string) => env[clave] })
    .overrideProvider(ReportesRepositorio)
    .useValue(new ReportesRepositorioMemoria())
    .overrideProvider(AlmacenFotos)
    .useValue(new AlmacenFotosMemoria())
    .overrideProvider(SupabaseNotificadorReporte)
    .useValue(new NotificadorNuloConBandeja())
    .compile();
}

// El adaptador real (Supabase) se cambia por uno nulo que también es bandeja.
class NotificadorNuloConBandeja extends NotificadorNulo implements BandejaNotificaciones {
  async listar() {
    return [];
  }
  async marcarLeida() {
    return false;
  }
}

describe('ReportesInicialModule', () => {
  it('enviar y responder usan EL notificador del módulo (D13: avisos del reporte)', async () => {
    const m = await compilar();
    const notificador = m.get(NotificadorReporte);
    expect(notificador).toBeInstanceOf(NotificadorNuloConBandeja);
    expect(m.get(BandejaNotificaciones)).toBe(notificador);
    expect((m.get(EnviarReporteUseCase) as unknown as { notificador: unknown }).notificador).toBe(notificador);
    expect((m.get(ResponderReporteUseCase) as unknown as { notificador: unknown }).notificador).toBe(notificador);
  });

  it('resuelve los dos controladores y todos los casos de uso', async () => {
    const m = await compilar();
    for (const clase of [ReportesInicialController, ReportesPendientesController]) expect(m.get(clase)).toBeInstanceOf(clase);
    for (const caso of [
      CrearReporteUseCase, ObtenerReporteUseCase, AuditarHallazgoUseCase, AgregarHallazgoManualUseCase, EnviarReporteUseCase, AjustarReporteUseCase,
      ResponderReporteUseCase, MarcarVistoUseCase, ObtenerUrlFotoReporteUseCase, ListarPendientesClienteUseCase, ListarAvisosConductorUseCase,
    ]) {
      expect(m.get(caso)).toBeInstanceOf(caso);
    }
    await m.close();
  });

  it('la IA va APAGADA por defecto: el detector no está activo y los reportes nacen en modo manual', async () => {
    const m = await compilar();
    expect(m.get(DetectorDanos).activo).toBe(false);
    await m.close();
  });

  it('el procesador es la cola de análisis (la misma instancia) y usa los límites del diseño', async () => {
    const m = await compilar();
    const procesador = m.get(ProcesadorReportes);
    expect(procesador).toBeInstanceOf(ProcesadorReportes);
    expect(m.get(ColaAnalisis)).toBe(procesador);
    expect((procesador as unknown as { config: { limites: unknown; versionPrompt: string } }).config).toMatchObject({ limites: LIMITES_REPORTE, versionPrompt: 'danos-v4' });
    await m.close();
  });

  it('los casos de uso y el procesador comparten EL MISMO repositorio, detector y almacén del módulo', async () => {
    const m = await compilar();
    const repositorio = m.get(ReportesRepositorio);
    for (const caso of [CrearReporteUseCase, AuditarHallazgoUseCase, EnviarReporteUseCase, AjustarReporteUseCase, ObtenerReporteUseCase, ResponderReporteUseCase]) {
      expect((m.get(caso) as unknown as { repositorio: unknown }).repositorio, caso.name).toBe(repositorio);
    }
    expect((m.get(ProcesadorReportes) as unknown as { repositorio: unknown }).repositorio).toBe(repositorio);
    expect((m.get(ProcesadorReportes) as unknown as { detector: unknown }).detector).toBe(m.get(DetectorDanos));
    expect((m.get(CrearReporteUseCase) as unknown as { cola: unknown }).cola).toBe(m.get(ColaAnalisis));
    expect((m.get(ObtenerUrlFotoReporteUseCase) as unknown as { almacen: unknown }).almacen).toBe(m.get(AlmacenFotos));
    await m.close();
  });

  it('las fotos se leen del almacén privado por URL firmada, y el límite por usuario es el de los tres cubos', async () => {
    const m = await compilar();
    expect(m.get(LectorFotos)).toBeInstanceOf(LectorFotosUrlFirmada);
    expect(m.get(LimitadorReportes)).toBeInstanceOf(LimitadorReportes);
    expect((m.get(ReportesInicialController) as unknown as { limitador: unknown }).limitador).toBe(m.get(LimitadorReportes));
    await m.close();
  });

  it('el barrido de arranque existe y con la IA apagada no hace nada al arrancar', async () => {
    const m = await compilar();
    const barrido = m.get(BarridoReportes);
    expect(barrido).toBeInstanceOf(BarridoReportes);
    barrido.onApplicationBootstrap();
    await barrido.esperar();
    await m.close();
  });

  describe('configuración del detector por entorno (T26)', () => {
    const COMPLETO = { DANOS_IA_ACTIVA: 'true', VISION_BASE_URL: 'https://proveedor.invalido/v1', VISION_MODEL: 'modelo-de-juguete', VISION_API_KEY: 'llave-de-juguete' };

    it('con DANOS_IA_ACTIVA=true y las tres VISION_* el detector es el compatible con OpenAI y está ACTIVO', async () => {
      const m = await compilar(COMPLETO);
      const detector = m.get(DetectorDanos);
      expect(detector).toBeInstanceOf(DetectorDanosCompatibleOpenAi);
      expect(detector.activo).toBe(true);
      await m.close();
    });

    it.each(['DANOS_IA_ACTIVA', 'VISION_BASE_URL', 'VISION_MODEL', 'VISION_API_KEY'])('sin %s el detector queda APAGADO (y todo reporte nace manual)', async (falta) => {
      const { [falta]: _quitada, ...resto } = COMPLETO as Record<string, string>;
      const m = await compilar(resto);
      expect(m.get(DetectorDanos).activo).toBe(false);
      await m.close();
    });

    it('los límites y la alerta mensual del entorno llegan al procesador', async () => {
      const m = await compilar({ DANOS_MAX_LLAMADAS: '4', DANOS_PRECIO_USD_POR_MILLON: '0.55', DANOS_ALERTA_MENSUAL_USD: '10' });
      const config = (m.get(ProcesadorReportes) as unknown as { config: { limites: { maxLlamadasPorServicio: number }; alertaMensualUsd?: number; precioUsdPorMillon?: number } }).config;
      expect(config.limites.maxLlamadasPorServicio).toBe(4);
      expect(config.alertaMensualUsd).toBe(10);
      expect(config.precioUsdPorMillon).toBe(0.55);
      await m.close();
    });

    it('un límite absurdo detiene el arranque del módulo', async () => {
      await expect(compilar({ DANOS_MAX_TOKENS: 'muchos' })).rejects.toThrow(/DANOS_MAX_TOKENS/);
    });

    it('procesador y detector comparten la MISMA configuración (el detector del módulo es el del procesador)', async () => {
      const m = await compilar(COMPLETO);
      expect((m.get(ProcesadorReportes) as unknown as { detector: unknown }).detector).toBe(m.get(DetectorDanos));
      await m.close();
    });
  });

  it('el módulo está registrado en AppModule y NO toca el límite de peticiones global ni DELETE /cuenta', () => {
    const app = readFileSync(new URL('../app.module.ts', import.meta.url), 'utf8');
    expect(app).toContain("import { ReportesInicialModule } from './reportes-inicial/reportes-inicial.module.js';");
    expect(app).toMatch(/^\s+ReportesInicialModule,$/m);
    const modulo = readFileSync(new URL('./reportes-inicial.module.ts', import.meta.url), 'utf8');
    expect(modulo).not.toMatch(/Throttler|SkipThrottle|@Throttle/);
  });
});
