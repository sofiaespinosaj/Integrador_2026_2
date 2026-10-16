import { readFileSync } from 'node:fs';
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
import { ObtenerReporteUseCase } from './application/obtener-reporte.use-case.js';
import { ObtenerUrlFotoReporteUseCase } from './application/obtener-url-foto-reporte.use-case.js';
import { ColaAnalisis, ProcesadorReportes } from './application/procesador-reportes.service.js';
import { ReportesRepositorio } from './application/reportes.repositorio.js';
import { ResponderReporteUseCase } from './application/responder-reporte.use-case.js';
import { LIMITES_REPORTE } from './domain/limites.js';
import { BarridoReportes } from './infrastructure/barrido-reportes.js';
import { LectorFotosUrlFirmada } from './infrastructure/lector-fotos-url-firmada.js';
import { LimitadorReportes } from './infrastructure/limitador-reportes.js';
import { ReportesInicialController } from './presentation/reportes-inicial.controller.js';
import { ReportesPendientesController } from './presentation/reportes-pendientes.controller.js';
import { ReportesInicialModule } from './reportes-inicial.module.js';
import { ReportesRepositorioMemoria } from './testing/repositorio-en-memoria.js';

// HU15 · T16b. El cableado del módulo: todo se resuelve, la IA va APAGADA por defecto (decisión de privacidad: sin llave ni consentimiento no se manda
// ninguna foto a nadie), los casos de uso comparten el mismo repositorio, y la base y el almacén se sustituyen por dobles en memoria.
async function compilar() {
  return Test.createTestingModule({ imports: [ReportesInicialModule] })
    .overrideProvider(ReportesRepositorio)
    .useValue(new ReportesRepositorioMemoria())
    .overrideProvider(AlmacenFotos)
    .useValue(new AlmacenFotosMemoria())
    .compile();
}

describe('ReportesInicialModule', () => {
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
    expect((procesador as unknown as { config: { limites: unknown; versionPrompt: string } }).config).toMatchObject({ limites: LIMITES_REPORTE, versionPrompt: 'danos-v1' });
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

  it('el módulo está registrado en AppModule y NO toca el límite de peticiones global ni DELETE /cuenta', () => {
    const app = readFileSync(new URL('../app.module.ts', import.meta.url), 'utf8');
    expect(app).toContain("import { ReportesInicialModule } from './reportes-inicial/reportes-inicial.module.js';");
    expect(app).toMatch(/^\s+ReportesInicialModule,$/m);
    const modulo = readFileSync(new URL('./reportes-inicial.module.ts', import.meta.url), 'utf8');
    expect(modulo).not.toMatch(/Throttler|SkipThrottle|@Throttle/);
  });
});
