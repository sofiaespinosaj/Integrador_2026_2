import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { ObtenerConductorAsignadoUseCase } from './application/obtener-conductor-asignado.use-case.js';
import type { ConductorLeido } from './domain/conductor-asignado.js';
import { debeMostrarResumen, esCuentaEliminada } from './domain/resumen-regulatorio.js';
import { ConfiguracionResumenEntorno } from './infrastructure/configuracion-resumen-entorno.js';
import { ResumenRegulatorioSimulado } from './infrastructure/resumen-regulatorio.SIMULADO.js';
import { AlmacenEnMemoria, InterruptorFijo, LecturaEnMemoria, RepositorioEnMemoria, ResumenDePrueba, USUARIO_A } from './testing/dobles.js';

// HU44 · T-22 / T-22b · RF-08, RF-09, RF-14 · D-13. Resumen de verificación del conductor: reglas, interruptor, implementación simulada y
// contrato de «un solo lugar» para los textos.
const SERVICIO = '11111111-1111-4111-8111-111111111111';
const cliente = { userId: USUARIO_A, rol: 'cliente' };
const conductor = (extra: Partial<ConductorLeido> = {}): ConductorLeido => ({
  conductorId: '77777777-7777-4777-8777-777777777777',
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  nombre: 'JUAN',
  apellido: 'MOLINA',
  estadoVerificacion: 'verificado',
  rostroVerificado: true,
  ...extra,
});

describe('reglas del resumen (dominio)', () => {
  it('cuenta eliminada: nombre «Cuenta eliminada» (sin importar mayúsculas ni espacios) O rostro_verificado = false', () => {
    expect(esCuentaEliminada(conductor({ nombre: 'Cuenta', apellido: 'eliminada' }))).toBe(true);
    expect(esCuentaEliminada(conductor({ nombre: '  CUENTA ', apellido: ' Eliminada  ' }))).toBe(true);
    expect(esCuentaEliminada(conductor({ rostroVerificado: false }))).toBe(true);
    expect(esCuentaEliminada(conductor({ nombre: 'Cuenta', apellido: 'eliminada', rostroVerificado: false }))).toBe(true);
    expect(esCuentaEliminada(conductor())).toBe(false);
    expect(esCuentaEliminada(conductor({ nombre: 'Cuenta', apellido: 'Pérez' }))).toBe(false);
  });

  it('cada señal por SEPARADO basta (nombre eliminado con rostro verificado; rostro falso con nombre normal)', () => {
    expect(debeMostrarResumen(true, conductor({ nombre: 'Cuenta', apellido: 'eliminada', rostroVerificado: true }))).toBe(false);
    expect(debeMostrarResumen(true, conductor({ rostroVerificado: false }))).toBe(false);
  });

  it.each([
    ['verificado, interruptor encendido', true, 'verificado', true],
    ['verificado, interruptor apagado', false, 'verificado', false],
    ['pendiente', true, 'pendiente', false],
    ['rechazado', true, 'rechazado', false],
    ['suspendido', true, 'suspendido', false],
    ['aprobado', true, 'aprobado', false],
    ['sin estado', true, null, false],
    ['estado vacío', true, '', false],
    ['estado desconocido', true, 'otro', false],
    ['«Verificado» con mayúscula', true, 'Verificado', false],
  ])('%s → mostrar: %s', (_n, activo, estado, esperado) => {
    expect(debeMostrarResumen(activo, conductor({ estadoVerificacion: estado as string | null }))).toBe(esperado);
  });
});

describe('RESUMEN_REGULATORIO_ACTIVO (T-22b, RF-14, D-13)', () => {
  const con = (valor: unknown) => new ConfiguracionResumenEntorno({ get: () => valor } as unknown as ConfigService).activo();

  it('solo el valor EXACTO `true` lo enciende', () => {
    expect(con('true')).toBe(true);
  });
  it.each([[undefined], [null], [''], ['false'], ['TRUE'], ['True'], ['1'], ['yes'], [' true '], ['true '], [true], [1], ['on']])(
    'el valor %j lo deja APAGADO',
    (valor) => {
      expect(con(valor)).toBe(false);
    },
  );
  it('lee la variable correcta', () => {
    let pedida = '';
    new ConfiguracionResumenEntorno({ get: (k: string) => ((pedida = k), 'true') } as unknown as ConfigService).activo();
    expect(pedida).toBe('RESUMEN_REGULATORIO_ACTIVO');
  });
});

describe('resumen en la respuesta del conductor asignado', () => {
  function armar(c: ConductorLeido = conductor(), encendido = true) {
    const lectura = new LecturaEnMemoria();
    lectura.resultado = { tipo: 'ok', estado: 'en_camino_lavadero', conductor: c };
    const resumen = new ResumenDePrueba();
    const interruptor = new InterruptorFijo(encendido);
    const caso = new ObtenerConductorAsignadoUseCase(lectura, new RepositorioEnMemoria(), new AlmacenEnMemoria(), resumen, interruptor);
    return { caso, resumen, interruptor };
  }

  it('encendido + verificado → el resumen que devuelve el puerto, tal cual (la app no pone textos)', async () => {
    const m = armar();
    const r = await m.caso.execute(cliente, SERVICIO);
    expect(r.resumenRegulatorio).toEqual({ items: [{ fuente: 'runt', etiqueta: 'prueba', valor: 'x' }], pie: 'pie de prueba', verificadoAl: null, simulado: true });
    expect(m.resumen.llamadas).toHaveLength(1);
    expect(m.resumen.llamadas[0].conductorId).toBe('77777777-7777-4777-8777-777777777777');
  });

  it('interruptor APAGADO → null SIEMPRE, y ni se consulta el puerto (B22)', async () => {
    const m = armar(conductor(), false);
    expect((await m.caso.execute(cliente, SERVICIO)).resumenRegulatorio).toBeNull();
    expect(m.resumen.llamadas).toEqual([]);
  });

  it('interruptor apagado: foto y nombre funcionan igual', async () => {
    const m = armar(conductor(), false);
    const r = await m.caso.execute(cliente, SERVICIO);
    expect(r.conductor.nombreCompleto).toBe('JUAN MOLINA');
  });

  it.each(['pendiente', 'rechazado', 'suspendido', 'aprobado', 'desconocido'])('encendido pero conductor «%s» → sin resumen y sin consultar', async (estado) => {
    const m = armar(conductor({ estadoVerificacion: estado }));
    expect((await m.caso.execute(cliente, SERVICIO)).resumenRegulatorio).toBeNull();
    expect(m.resumen.llamadas).toEqual([]);
  });

  it('encendido pero conductor sin estado → sin resumen', async () => {
    const m = armar(conductor({ estadoVerificacion: null }));
    expect((await m.caso.execute(cliente, SERVICIO)).resumenRegulatorio).toBeNull();
  });

  it('conductor anonimizado que conserva «verificado» → sin resumen (B11)', async () => {
    const porNombre = armar(conductor({ nombre: 'Cuenta', apellido: 'eliminada' }));
    expect((await porNombre.caso.execute(cliente, SERVICIO)).resumenRegulatorio).toBeNull();
    const porRostro = armar(conductor({ rostroVerificado: false }));
    expect((await porRostro.caso.execute(cliente, SERVICIO)).resumenRegulatorio).toBeNull();
  });

  it('si el puerto falla, se entrega SIN resumen (nunca un error) y la foto y el nombre siguen', async () => {
    const m = armar();
    m.resumen.falla = true;
    const r = await m.caso.execute(cliente, SERVICIO);
    expect(r.resumenRegulatorio).toBeNull();
    expect(r.conductor.nombreCompleto).toBe('JUAN MOLINA');
  });

  it('el interruptor se lee en cada consulta (cambiarlo surte efecto sin reconstruir nada)', async () => {
    const m = armar(conductor(), false);
    expect((await m.caso.execute(cliente, SERVICIO)).resumenRegulatorio).toBeNull();
    m.interruptor.encendido = true;
    expect((await m.caso.execute(cliente, SERVICIO)).resumenRegulatorio).not.toBeNull();
  });
});

describe('ResumenRegulatorioSimulado (RF-08, RF-09)', () => {
  const simulado = new ResumenRegulatorioSimulado();

  it('devuelve exactamente las tres líneas y el pie de la decisión, rotulado como simulado', async () => {
    expect(await simulado.obtener(conductor())).toEqual({
      items: [
        { fuente: 'antecedentes', etiqueta: 'Antecedentes judiciales', valor: '0' },
        { fuente: 'runt', etiqueta: 'RUNT', valor: 'Licencia vigente' },
        { fuente: 'simit', etiqueta: 'SIMIT', valor: '0 multas' },
      ],
      pie: 'Verificado al aprobar su cuenta',
      verificadoAl: null,
      simulado: true,
    });
  });

  it('no depende del conductor (no consulta nada externo ni la base)', async () => {
    expect(await simulado.obtener(conductor({ nombre: 'Otro' }))).toEqual(await simulado.obtener(conductor()));
  });
});

// ---------------------------------------------------------------------------------------------- contratos de fuente
const SRC = resolve(__dirname, '..');
const RAIZ_BACKEND = resolve(SRC, '..');
function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}
const norm = (f: string) => f.replace(/\\/g, '/');
const noSpec = archivos(SRC).filter((f) => f.endsWith('.ts') && !/[.]spec[.]ts$/.test(f) && !norm(f).includes('/testing/'));
const leer = (f: string) => readFileSync(f, 'utf8');
const SIMULADO = noSpec.find((f) => norm(f).endsWith('resumen-regulatorio.SIMULADO.ts'))!;

describe('contratos de fuente: UN solo lugar para el resumen (RF-09.2)', () => {
  const FRASES = ['Antecedentes judiciales', 'Licencia vigente', '0 multas', 'Verificado al aprobar'];

  it('los textos del resumen aparecen SOLO en la implementación simulada (nada de backend/src, fuera de ese archivo y de las pruebas)', () => {
    expect(SIMULADO).toBeDefined();
    for (const f of noSpec) {
      if (f === SIMULADO) continue;
      for (const frase of FRASES) expect(leer(f), `${norm(f)} contiene «${frase}»`).not.toContain(frase);
    }
    for (const frase of FRASES) expect(leer(SIMULADO)).toContain(frase);
  });

  it('la implementación simulada está rotulada SIMULADO en el nombre del archivo, de la clase y en un comentario', () => {
    const fuente = leer(SIMULADO);
    expect(norm(SIMULADO)).toMatch(/resumen-regulatorio[.]SIMULADO[.]ts$/);
    expect(fuente).toMatch(/class ResumenRegulatorioSimulado/);
    expect(fuente).toMatch(/\/\/\s+SIMULADO — ESTOS DATOS NO SON REALES/);
    expect(fuente).toContain('simulado: true');
  });

  it('la implementación simulada no llama a ningún servicio externo ni a la base', () => {
    const fuente = leer(SIMULADO).replace(/\/\/.*$/gm, '');
    expect(fuente).not.toMatch(/fetch\(|axios|supabase|createClient|process\.env|ConfigService|from\('/i);
  });

  it('el módulo cablea el puerto a la implementación simulada en UNA línea (la que HU27/HU34/HU35 cambian)', () => {
    const modulo = leer(join(SRC, 'perfil-foto', 'perfil-foto.module.ts'));
    expect(modulo.match(/provide: ResumenRegulatorioConductor,/g)?.length).toBe(1);
    expect(modulo).toContain('provide: ResumenRegulatorioConductor, useClass: ResumenRegulatorioSimulado');
  });

  it('la variable RESUMEN_REGULATORIO_ACTIVO solo se lee en configuracion-resumen-entorno.ts', () => {
    for (const f of noSpec) {
      if (norm(f).endsWith('configuracion-resumen-entorno.ts')) continue;
      const sinComentarios = leer(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(sinComentarios, norm(f)).not.toContain('RESUMEN_REGULATORIO_ACTIVO');
    }
  });

  it('.env.example documenta la variable APAGADA y sin valores reales', () => {
    const env = readFileSync(join(RAIZ_BACKEND, '.env.example'), 'utf8');
    expect(env).toMatch(/^RESUMEN_REGULATORIO_ACTIVO=false$/m);
  });
});
