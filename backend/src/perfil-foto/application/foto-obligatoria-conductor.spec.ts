import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ConfiguracionFotoConductorEntorno } from '../infrastructure/configuracion-foto-conductor-entorno.js';
import { FotoObligatoriaConductor } from './foto-obligatoria-conductor.js';
import { ConfiguracionFotoConductor, ConsultaFotosConductores } from './puertos.js';

// HU44 · RF-15 — Regla «foto obligatoria del conductor» detrás del interruptor FOTO_CONDUCTOR_OBLIGATORIA.
class Interruptor extends ConfiguracionFotoConductor {
  constructor(public encendido: boolean) {
    super();
  }
  obligatoria() {
    return this.encendido;
  }
}
class Consulta extends ConsultaFotosConductores {
  consultas = 0;
  falla = false;
  constructor(
    private readonly usuariosConFoto: string[] = [],
    private readonly conductoresConFotoIds: string[] = [],
  ) {
    super();
  }
  async userTieneFoto(userId: string) {
    this.consultas += 1;
    if (this.falla) throw new Error('base caída');
    return this.usuariosConFoto.includes(userId);
  }
  async conductoresConFoto(ids: string[]) {
    this.consultas += 1;
    if (this.falla) throw new Error('base caída');
    return new Set(ids.filter((i) => this.conductoresConFotoIds.includes(i)));
  }
}
const armar = (encendido: boolean, consulta = new Consulta(['u-con'], ['c-con'])) => ({
  consulta,
  regla: new FotoObligatoriaConductor(new Interruptor(encendido), consulta),
});

describe('HU44 · FotoObligatoriaConductor · ponerse en línea', () => {
  it('apagada: no exige nada y ni siquiera consulta', async () => {
    const { regla, consulta } = armar(false);
    await expect(regla.exigirParaPonerseEnLinea('u-sin')).resolves.toBeUndefined();
    expect(consulta.consultas).toBe(0);
  });

  it('encendida: con foto pasa', async () => {
    const { regla } = armar(true);
    await expect(regla.exigirParaPonerseEnLinea('u-con')).resolves.toBeUndefined();
  });

  it('encendida: sin foto → 403 FOTO_CONDUCTOR_REQUERIDA con mensaje claro', async () => {
    const { regla } = armar(true);
    const error = await regla.exigirParaPonerseEnLinea('u-sin').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    const cuerpo = (error as ForbiddenException).getResponse() as { message: string; code: string };
    expect(cuerpo.code).toBe('FOTO_CONDUCTOR_REQUERIDA');
    expect(cuerpo.message).toMatch(/foto de perfil/i);
  });

  it('encendida y la consulta falla → 503 (falla cerrado, sin detalles de la base)', async () => {
    const consulta = new Consulta();
    consulta.falla = true;
    const error = await armar(true, consulta).regla.exigirParaPonerseEnLinea('u-con').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(JSON.stringify((error as ServiceUnavailableException).getResponse())).not.toMatch(/base caída/);
  });
});

describe('HU44 · FotoObligatoriaConductor · ofertas nuevas del cron', () => {
  it('apagada: null (sin filtro) y sin consultar', async () => {
    const { regla, consulta } = armar(false);
    expect(await regla.conductoresAptos(['c-con', 'c-sin'])).toBeNull();
    expect(consulta.consultas).toBe(0);
  });

  it('encendida: solo los conductores con foto', async () => {
    const { regla } = armar(true);
    expect(await regla.conductoresAptos(['c-con', 'c-sin'])).toEqual(new Set(['c-con']));
  });

  it('encendida y sin candidatos: conjunto vacío sin consultar', async () => {
    const { regla, consulta } = armar(true);
    expect(await regla.conductoresAptos([])).toEqual(new Set());
    expect(consulta.consultas).toBe(0);
  });

  it('encendida y la consulta falla: propaga el error (el cron no ofrece nada esa ronda)', async () => {
    const consulta = new Consulta();
    consulta.falla = true;
    await expect(armar(true, consulta).regla.conductoresAptos(['c-con'])).rejects.toThrow();
  });
});

describe('HU44 · interruptor FOTO_CONDUCTOR_OBLIGATORIA', () => {
  const con = (valor: unknown) => new ConfiguracionFotoConductorEntorno({ get: () => valor } as never).obligatoria();
  it('solo el valor exacto `true` la enciende', () => {
    expect(con('true')).toBe(true);
    for (const v of ['TRUE', 'True', '1', 'yes', ' true ', '', undefined, null, true]) expect(con(v)).toBe(false);
  });
});

describe('HU44 · contratos de fuente de la foto obligatoria', () => {
  const RAIZ = resolve(__dirname, '..', '..');
  const leer = (...p: string[]) => readFileSync(join(RAIZ, ...p), 'utf8');

  it('el módulo de la foto exporta la regla y registra el interruptor; los módulos de HU11 y HU08 lo importan', () => {
    const modulo = leer('perfil-foto', 'perfil-foto.module.ts');
    expect(modulo).toMatch(/exports: \[BorrarFotoPerfil, FotoObligatoriaConductor\]/);
    expect(modulo).toContain('provide: ConfiguracionFotoConductor');
    expect(leer('didit', 'didit.module.ts')).toMatch(/imports: \[[^\]]*PerfilFotoModule/);
    expect(leer('servicios', 'servicios.module.ts')).toMatch(/imports: \[[^\]]*PerfilFotoModule/);
  });

  it('«ponerse en línea» exige la foto solo al ponerse en línea (no al pausar) y después de las condiciones bancarias', () => {
    const codigo = leer('didit', 'application', 'didit-licencia.service.ts');
    expect(codigo.match(/exigirParaPonerseEnLinea/g)?.length).toBe(1);
    const bloque = /if \(enLinea\) \{[\s\S]*?exigirParaPonerseEnLinea\(user\.id\)/.exec(codigo)?.[0] ?? '';
    expect(bloque).toContain('datos_bancarios');
  });

  it('el cron solo filtra a quién se le OFRECE un servicio nuevo: no escribe estados ni toca servicios en curso', () => {
    const cron = leer('servicios', 'infrastructure', 'asignacion.cron.ts');
    expect(cron.match(/conductoresAptos/g)?.length).toBe(2);
    expect(cron).not.toMatch(/\.update\(/);
    expect(cron).not.toMatch(/\.delete\(/);
  });
});
