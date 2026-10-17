import { DetectorDanosSimulado } from './detector-danos.simulado.js';
import { BarridoReportes } from './barrido-reportes.js';

// HU15 · T16b · RH15-08. Al arrancar el backend se retoman los reportes que se quedaron «generando» (un reinicio a mitad de camino no pierde ni
// duplica el análisis: el reclamo de la base decide). Sin tarea programada ni `setInterval`. Con la IA apagada (el valor por defecto) no hay nada
// que retomar y NO se consulta la base al arrancar. Un fallo del barrido nunca impide arrancar.
const procesador = (reanudar: () => Promise<number>) => ({ reanudarPendientes: vi.fn(reanudar) });

describe('BarridoReportes', () => {
  it('con la IA encendida, al arrancar retoma los pendientes', async () => {
    const p = procesador(async () => 2);
    const barrido = new BarridoReportes(p as never, new DetectorDanosSimulado([], true), { warn: vi.fn() });
    barrido.onApplicationBootstrap();
    await barrido.esperar();
    expect(p.reanudarPendientes).toHaveBeenCalledTimes(1);
  });

  it('con la IA apagada no consulta nada al arrancar', async () => {
    const p = procesador(async () => 0);
    const barrido = new BarridoReportes(p as never, new DetectorDanosSimulado([], false), { warn: vi.fn() });
    barrido.onApplicationBootstrap();
    await barrido.esperar();
    expect(p.reanudarPendientes).not.toHaveBeenCalled();
  });

  it('arrancar NO espera al barrido (no retrasa el arranque del servidor)', () => {
    let terminar: (n: number) => void = () => undefined;
    const p = procesador(() => new Promise<number>((ok) => (terminar = ok)));
    const barrido = new BarridoReportes(p as never, new DetectorDanosSimulado([], true), { warn: vi.fn() });
    expect(barrido.onApplicationBootstrap()).toBeUndefined();
    terminar(0);
  });

  it('si el barrido falla (la base caída, por ejemplo) no lanza y registra solo un código', async () => {
    const warn = vi.fn();
    const p = procesador(async () => {
      throw new Error('base caída en u-cond ruta secreta/foto.jpg');
    });
    const barrido = new BarridoReportes(p as never, new DetectorDanosSimulado([], true), { warn });
    expect(() => barrido.onApplicationBootstrap()).not.toThrow();
    await barrido.esperar();
    expect(warn).toHaveBeenCalledWith('REPORTE_BARRIDO_FALLIDO');
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/u-cond|secreta/);
  });

  it('no usa temporizadores: ni setInterval ni cron', async () => {
    const { readFileSync } = await import('node:fs');
    const codigo = readFileSync(new URL('./barrido-reportes.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(codigo).not.toMatch(/setInterval|setTimeout|@Cron|@Interval/);
  });
});
