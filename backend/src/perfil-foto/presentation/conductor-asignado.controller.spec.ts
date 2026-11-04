import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';
import { ROLES_KEY } from '../../auth/presentation/decorators/roles.decorator.js';
import { PERMITE_POLITICAS_PENDIENTES_KEY } from '../../legal/presentation/decorators/permite-politicas-pendientes.decorator.js';
import { ESTADOS_RASTREO_PERMITIDO } from '../../servicios/domain/estados-rastreo.js';
import { ESTADOS_CON_CONDUCTOR_VISIBLE } from '../domain/conductor-asignado.js';
import { ConductorAsignadoController } from './conductor-asignado.controller.js';
import { FiltroErroresFotoPerfil } from './filtro-errores-foto-perfil.js';

// HU44 · T-16 · RF-05, RF-07. Contrato del controlador del conductor asignado y de la lista de estados.
const RAIZ = resolve(__dirname, '..');
const SRC = resolve(RAIZ, '..');
const sinComentarios = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');
const proto = ConductorAsignadoController.prototype as unknown as Record<string, () => unknown>;
const meta = (clave: string) => Reflect.getMetadata(clave, proto.conductor) as unknown;

describe('contrato del controlador del conductor asignado', () => {
  it('cuelga de servicios/:id/conductor con una sola ruta GET', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ConductorAsignadoController)).toBe('servicios/:id/conductor');
    expect(Object.getOwnPropertyNames(ConductorAsignadoController.prototype).filter((m) => m !== 'constructor')).toEqual(['conductor']);
    expect(meta(METHOD_METADATA)).toBe(RequestMethod.GET);
    expect(meta(PATH_METADATA)).toBe('/');
  });

  it('solo el rol cliente (ni conductor, ni admin, ni lavadero)', () => {
    expect(meta(ROLES_KEY)).toEqual(['cliente']);
  });

  it('no se salta ningún guard global y usa el filtro propio', () => {
    expect(Reflect.getMetadata(PERMITE_POLITICAS_PENDIENTES_KEY, ConductorAsignadoController)).toBeUndefined();
    expect(Reflect.getMetadata('__exceptionFilters__', ConductorAsignadoController)).toContain(FiltroErroresFotoPerfil);
    expect(sinComentarios(readFileSync(join(RAIZ, 'presentation', 'conductor-asignado.controller.ts'), 'utf8'))).not.toMatch(
      /PermitePoliticasPendientes|@Public|SkipThrottle/,
    );
  });

  it('el id del conductor no viene de la petición: el único parámetro es el servicio (:id) y no hay @Body ni @Query', () => {
    const codigo = sinComentarios(readFileSync(join(RAIZ, 'presentation', 'conductor-asignado.controller.ts'), 'utf8'));
    expect(codigo.match(/@Param\(/g)?.length).toBe(1);
    expect(codigo).not.toMatch(/@Body\(|@Query\(|conductorId/);
  });
});

describe('estados con conductor visible', () => {
  it('son EXACTAMENTE los del rastreo de HU12: una sola lista compartida, no una copia', () => {
    expect(ESTADOS_CON_CONDUCTOR_VISIBLE).toBe(ESTADOS_RASTREO_PERMITIDO);
    const fuente = readFileSync(join(SRC, 'servicios', 'infrastructure', 'supabase-servicios.repositorio.ts'), 'utf8');
    expect(fuente).toContain("import { ESTADOS_RASTREO_PERMITIDO } from '../domain/estados-rastreo.js';");
    expect(fuente).not.toMatch(/const ESTADOS_RASTREO_PERMITIDO\s*=/);
    expect(ESTADOS_RASTREO_PERMITIDO.length).toBe(8);
  });

  it('no incluye los estados sin conductor ni los posteriores a la entrega', () => {
    for (const e of ['solicitado', 'vehiculo_entregado', 'finalizado', 'cancelado']) expect(ESTADOS_CON_CONDUCTOR_VISIBLE).not.toContain(e);
  });

  it('la lista no se puede modificar', () => {
    expect(Object.isFrozen(ESTADOS_CON_CONDUCTOR_VISIBLE)).toBe(true);
  });
});
