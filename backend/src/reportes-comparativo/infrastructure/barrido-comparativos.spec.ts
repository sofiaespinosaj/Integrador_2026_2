import { describe, expect, it, vi } from 'vitest';
import { DecisionIaPorServicio } from '../application/decision-ia-por-servicio.js';
import { ColaComparativos } from '../application/procesador-comparativos.service.js';
import { iaPermitidaParaCliente, leerPoliticaIaPorCuenta } from '../domain/ia-por-cuenta.js';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import { BarridoComparativos } from './barrido-comparativos.js';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
class Cola extends ColaComparativos {
  encolados: string[] = [];
  encolar(id: string): void {
    this.encolados.push(id);
  }
}

function armar(opciones: { activo?: boolean; lista?: string; servicios?: number } = {}) {
  const repo = new RepositorioComparativosEnMemoria();
  for (let i = 1; i <= (opciones.servicios ?? 2); i++) repo.sembrar({ id: `s${i}`, clienteId: CLIENTE, angulos: [{ angulo: 'frontal', resultado: 'comparable' }] });
  const p = leerPoliticaIaPorCuenta(opciones.lista);
  const decision = new DecisionIaPorServicio({ activo: opciones.activo ?? false }, (id) => iaPermitidaParaCliente(p, id));
  const cola = new Cola();
  const reanudador = { reanudarPendientes: vi.fn().mockResolvedValue(0) };
  const logger = { warn: vi.fn() };
  return { repo, cola, reanudador, logger, barrido: new BarridoComparativos(repo, decision, cola, reanudador, logger) };
}

describe('HU19 · barrido de creación (RH19-10, RH19-11)', () => {
  it('con la IA apagada igual crea el borrador manual de cada servicio pendiente, sin encolar análisis', async () => {
    const { repo, cola, barrido } = armar();
    await barrido.pasada();
    for (const id of ['s1', 's2']) expect(await repo.obtenerReporteDeServicio(id)).toMatchObject({ estado: 'borrador_manual', motivoManual: 'ia_apagada' });
    expect(cola.encolados).toEqual([]);
  });

  it('con la IA encendida para la cuenta, crea «generando» y encola el análisis', async () => {
    const { repo, cola, barrido } = armar({ activo: true, lista: CLIENTE });
    await barrido.pasada();
    const r = (await repo.obtenerReporteDeServicio('s1'))!;
    expect(r.estado).toBe('generando');
    expect(cola.encolados).toContain(r.id);
  });

  it('aplica la MISMA regla por cuenta que el POST: IA encendida pero cliente fuera de la lista ⇒ manual', async () => {
    const { repo, cola, barrido } = armar({ activo: true, lista: '22222222-2222-4222-8222-222222222222' });
    await barrido.pasada();
    expect(await repo.obtenerReporteDeServicio('s1')).toMatchObject({ estado: 'borrador_manual' });
    expect(cola.encolados).toEqual([]);
  });

  it('es idempotente: una segunda pasada no duplica nada', async () => {
    const { repo, barrido } = armar();
    await barrido.pasada();
    await barrido.pasada();
    expect(repo.llamadasDeCreacion.filter((s) => s === 's1')).toHaveLength(1);
  });

  it('no crea para servicios fuera de en_camino_regreso, sin final cerrada o ya con reporte', async () => {
    const { repo, barrido } = armar({ servicios: 0 });
    repo.sembrar({ id: 'lavado', estado: 'lavado_terminado' });
    repo.sembrar({ id: 'sin-final', finalCerrada: false });
    await barrido.pasada();
    expect(repo.llamadasDeCreacion).toEqual([]);
  });

  it('retoma los análisis pendientes en cada pasada', async () => {
    const { reanudador, barrido } = armar();
    await barrido.pasada();
    expect(reanudador.reanudarPendientes).toHaveBeenCalledTimes(1);
  });

  it('un fallo al crear uno no detiene los demás y solo deja un código en el log', async () => {
    const { repo, logger, barrido } = armar();
    const real = repo.crearReporte.bind(repo);
    vi.spyOn(repo, 'crearReporte')
      .mockImplementationOnce(async () => {
        throw new Error('la base se cayó con datos privados');
      })
      .mockImplementation(real);
    await barrido.pasada();
    expect(await repo.obtenerReporteDeServicio('s2')).not.toBeNull();
    expect(logger.warn).toHaveBeenCalledWith('COMPARATIVO_BARRIDO_CREACION_FALLIDA');
    expect(JSON.stringify(logger.warn.mock.calls)).not.toMatch(/privados|s1|s2/);
  });

  it('un fallo de toda la pasada se registra con un código y nunca se propaga ni impide el arranque', async () => {
    const { repo, logger, barrido } = armar();
    vi.spyOn(repo, 'pendientesDeCreacion').mockRejectedValue(new Error('sin base'));
    expect(() => barrido.onApplicationBootstrap()).not.toThrow();
    await barrido.pasada();
    expect(logger.warn).toHaveBeenCalledWith('COMPARATIVO_BARRIDO_FALLIDO');
  });

  it('no se solapa: mientras una pasada sigue en curso, la siguiente es la misma', async () => {
    const { repo, barrido } = armar();
    let soltar: () => void = () => undefined;
    vi.spyOn(repo, 'pendientesDeCreacion').mockImplementation(() => new Promise((res) => (soltar = () => res([]))));
    const a = barrido.pasada();
    const b = barrido.pasada();
    expect(a).toBe(b);
    soltar();
    await a;
    expect(barrido.pasada()).not.toBe(a);
  });

  it('el arranque no espera a la pasada', () => {
    const { repo, barrido } = armar();
    vi.spyOn(repo, 'pendientesDeCreacion').mockReturnValue(new Promise(() => undefined));
    expect(barrido.onApplicationBootstrap()).toBeUndefined();
  });
});
