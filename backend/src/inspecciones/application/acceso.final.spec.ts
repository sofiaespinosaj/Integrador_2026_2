import { InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { cargarTomaDelServicio, exigir } from './acceso.js';
import { ErrorInspeccion } from './errores-inspeccion.js';

// HU18 · T13 · RH18-02. `exigir` traduce el estado inválido al código de la final; `cargarTomaDelServicio` busca en la inspección del tipo.
const code = (f: () => void) => {
  try {
    f();
  } catch (e) {
    return (e as ErrorInspeccion).code;
  }
  return null;
};

describe('exigir con tipo', () => {
  const noEstado = { permitido: false as const, codigo: 'ESTADO_SERVICIO_INVALIDO' as const };
  it('por defecto y para la inicial: ESTADO_SERVICIO_INVALIDO (sin cambios)', () => {
    expect(code(() => exigir(noEstado))).toBe('ESTADO_SERVICIO_INVALIDO');
    expect(code(() => exigir(noEstado, 'inicial'))).toBe('ESTADO_SERVICIO_INVALIDO');
  });
  it('para la final: ESTADO_SERVICIO_INVALIDO_FINAL; los demás códigos no cambian', () => {
    expect(code(() => exigir(noEstado, 'final'))).toBe('ESTADO_SERVICIO_INVALIDO_FINAL');
    expect(code(() => exigir({ permitido: false, codigo: 'INSPECCION_CERRADA' }, 'final'))).toBe('INSPECCION_CERRADA');
    expect(code(() => exigir({ permitido: true }, 'final'))).toBeNull();
  });
});

describe('cargarTomaDelServicio con tipo', () => {
  it('con tipo final busca en la final, no en la inicial', async () => {
    const repo = new InspeccionesRepositorioMemoria();
    repo.agregarServicio({ id: 's1', estado: 'en_camino_regreso', conductorUserId: 'u' });
    const ini = await repo.abrirInspeccion('s1');
    const fin = await repo.abrirInspeccion('s1', 'final');
    expect(fin.id).not.toBe(ini.id);
    const t = (await repo.registrarToma({ inspeccionId: fin.id, angulo: 'frontal', claveToma: 'c1', ruta: 'r', metricas: null, aceptable: true, problemas: [], maxIntentos: 8 })).toma;
    expect((await cargarTomaDelServicio(repo, 's1', t.id, 'final')).inspeccion.id).toBe(fin.id);
    await expect(cargarTomaDelServicio(repo, 's1', t.id)).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
  });
});
