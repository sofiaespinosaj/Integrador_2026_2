import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TIPO_POR_ARCHIVO } from '../../scripts/legal-sync.js';
import { CODIGO_AVISO_CHAT_PENDIENTE } from './domain/codigos.js';
import { ACEPTABLES_POR_ROL, DOCUMENTOS_REGISTRO, TIPOS_ACEPTABLES, TIPOS_DOCUMENTO } from './domain/documento.js';

// HU45, RF-12: agregar un tipo de documento aceptable pide seis cosas. Esta prueba falla, con el nombre del
// tipo y del lugar que falta, si se olvida alguna (así `resumen_verificacion` de HU44 no se queda a medias).
//   1. migración que reescribe los dos CHECK   2. TIPOS_DOCUMENTO   3. ACEPTABLES_POR_ROL
//   4. TIPO_POR_ARCHIVO de legal:sync          5. TipoDocumento de la app   6. (si la ruta lo exige) guard

const RAIZ = resolve(__dirname, '../../..');
const leer = (ruta: string) => readFileSync(resolve(RAIZ, ruta), 'utf8');
const ordenados = (valores: readonly string[]) => [...new Set(valores)].toSorted();

// Mismo criterio que la migración A: los literales entre comillas simples, sin repetir y ordenados.
const tiposDeDefinicion = (definicion: string) =>
  ordenados([...definicion.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] as string));

describe('coherencia de tipos de documento legal (HU45, RF-12)', () => {
  it('TIPOS_DOCUMENTO del backend = tipos de TIPO_POR_ARCHIVO de legal:sync', () => {
    expect(ordenados(Object.values(TIPO_POR_ARCHIVO))).toEqual(ordenados(TIPOS_DOCUMENTO));
  });

  it('TIPOS_DOCUMENTO del backend = TipoDocumento de la app (core/legal/documentos.ts)', () => {
    const fuente = leer('frontend/src/core/legal/documentos.ts');
    const union = /export type TipoDocumento =([^;]+);/.exec(fuente)?.[1];
    expect(union, 'no encontré `export type TipoDocumento` en documentos.ts').toBeDefined();
    const enLaApp = ordenados([...(union as string).matchAll(/'([a-z_]+)'/g)].map((m) => m[1] as string));
    expect(enLaApp).toEqual(ordenados(TIPOS_DOCUMENTO));
  });

  it('todo tipo aceptable lo puede aceptar al menos un rol; el aviso no se acepta', () => {
    const aceptables = new Set(Object.values(ACEPTABLES_POR_ROL).flat());
    for (const tipo of TIPOS_ACEPTABLES) {
      expect(aceptables.has(tipo), `el tipo «${tipo}» no está en ACEPTABLES_POR_ROL de ningún rol`).toBe(true);
    }
    expect(TIPOS_ACEPTABLES).not.toContain('aviso');
  });

  it('todo tipo aceptable está en algún CHECK de las migraciones (la migración de HU45 incluye chat)', () => {
    const migracion = leer('supabase/migrations/20261105000000_hu45_a_tipo_chat.sql');
    const documentos = /add constraint documentos_legales_tipo_check check \(tipo in\s*\(([^)]*)\)\)/.exec(migracion)?.[1];
    const aceptaciones = /add constraint aceptaciones_politica_tipo_check check \(tipo in\s*\(([^)]*)\)\)/.exec(migracion)?.[1];
    expect(documentos).toBeDefined();
    expect(aceptaciones).toBeDefined();
    expect(tiposDeDefinicion(documentos as string)).toEqual(ordenados(TIPOS_DOCUMENTO));
    expect(tiposDeDefinicion(aceptaciones as string)).toEqual(ordenados(TIPOS_ACEPTABLES));
  });
});

describe('sitio estático de los documentos legales (Vercel)', () => {
  it('NUM_DOCUMENTOS de legal/site/build.mjs es el número de documentos de legal/ (si no, el despliegue de Vercel falla)', () => {
    const numero = /const NUM_DOCUMENTOS = (\d+)/.exec(leer('legal/site/build.mjs'))?.[1];
    expect(numero, 'no encontré NUM_DOCUMENTOS en legal/site/build.mjs').toBeDefined();
    const documentos = readdirSync(resolve(RAIZ, 'legal')).filter((f) => f.endsWith('.md') && f !== 'README.md');
    expect(Number(numero)).toBe(documentos.length);
  });
});

describe('tipo «chat» (HU45)', () => {
  it('lo acepta el cliente y ningún otro rol', () => {
    expect(ACEPTABLES_POR_ROL.cliente).toContain('chat');
    expect(ACEPTABLES_POR_ROL.conductor).not.toContain('chat');
    expect(ACEPTABLES_POR_ROL.lavadero).not.toContain('chat');
    expect(ACEPTABLES_POR_ROL.admin).not.toContain('chat');
  });

  it('NO está en los documentos del registro: no es una política pendiente al iniciar sesión', () => {
    for (const documentos of Object.values(DOCUMENTOS_REGISTRO)) {
      expect(documentos).not.toContain('chat');
    }
  });

  it('el código estable del 403 es AVISO_CHAT_PENDIENTE', () => {
    expect(CODIGO_AVISO_CHAT_PENDIENTE).toBe('AVISO_CHAT_PENDIENTE');
  });
});

describe('migración A de HU45: comparación exacta de tipos', () => {
  const sql = leer('supabase/migrations/20261105000000_hu45_a_tipo_chat.sql');
  const arreglo = (nombre: string) => {
    const cuerpo = new RegExp(`${nombre} text\\[\\] := array\\[([^\\]]*)\\]`).exec(sql)?.[1];
    expect(cuerpo, `no encontré ${nombre} en la migración`).toBeDefined();
    return ordenados([...(cuerpo as string).matchAll(/'([a-z_]+)'/g)].map((m) => m[1] as string));
  };

  // Definiciones REALES devueltas por A-verificar.sql el 2026-11-05 (pg_get_constraintdef).
  const DEF_DOCUMENTOS =
    "CHECK (((tipo)::text = ANY ((ARRAY['terminos'::character varying, 'terminos_conductor'::character varying, 'privacidad'::character varying, 'aviso'::character varying, 'biometria'::character varying, 'antecedentes'::character varying, 'servicio'::character varying])::text[])))";
  const DEF_ACEPTACIONES =
    "CHECK (((tipo)::text = ANY ((ARRAY['terminos'::character varying, 'terminos_conductor'::character varying, 'privacidad'::character varying, 'biometria'::character varying, 'antecedentes'::character varying, 'servicio'::character varying])::text[])))";

  it('usa la misma extracción por comillas que esta prueba', () => {
    expect(sql).toContain("regexp_matches(v_def_doc, '''([a-z_]+)'''");
    expect(sql).toContain("regexp_matches(v_def_ace, '''([a-z_]+)'''");
  });

  it('con las definiciones reales de hoy la comprobación PASA (extraído = esperado)', () => {
    expect(tiposDeDefinicion(DEF_DOCUMENTOS)).toEqual(arreglo('v_esperado_doc'));
    expect(tiposDeDefinicion(DEF_ACEPTACIONES)).toEqual(arreglo('v_esperado_ace'));
  });

  it('la lista esperada son 7 tipos para documentos y 6 (sin «aviso») para aceptaciones', () => {
    expect(arreglo('v_esperado_doc')).toHaveLength(7);
    expect(arreglo('v_esperado_ace')).toHaveLength(6);
    expect(arreglo('v_esperado_ace')).not.toContain('aviso');
  });

  it('FALLA (extraído ≠ esperado) si sobra un tipo, si falta uno o si ya existe chat', () => {
    const conResumen = DEF_ACEPTACIONES.replace("'servicio'", "'servicio'::character varying, 'resumen_verificacion'");
    const conChat = DEF_DOCUMENTOS.replace("'servicio'", "'servicio'::character varying, 'chat'");
    const sinServicio = DEF_ACEPTACIONES.replace(", 'servicio'::character varying", '');
    expect(tiposDeDefinicion(conResumen)).not.toEqual(arreglo('v_esperado_ace'));
    expect(tiposDeDefinicion(conChat)).not.toEqual(arreglo('v_esperado_doc'));
    expect(tiposDeDefinicion(sinServicio)).not.toEqual(arreglo('v_esperado_ace'));
  });

  it('lanza una excepción con «esperado / encontrado» y la transacción cubre todo', () => {
    expect(sql).toMatch(/raise exception 'HU45-A: documentos_legales_tipo_check[^']*Esperado: %\. Encontrado: %/);
    expect(sql).toMatch(/raise exception 'HU45-A: aceptaciones_politica_tipo_check[^']*Esperado: %\. Encontrado: %/);
    expect(sql.indexOf('begin;')).toBeLessThan(sql.indexOf('do $$'));
    expect(sql.indexOf('do $$')).toBeLessThan(sql.indexOf('drop constraint'));
    expect(sql.trimEnd().endsWith('commit;')).toBe(true);
  });
});

describe('migración B de HU45: cierre de la inserción directa', () => {
  const sql = leer('supabase/migrations/20261105000100_hu45_b_cerrar_insercion_mensajes.sql');

  it('elimina LAS DOS políticas INSERT de participantes (la de HU23 y la que solo existe en la base)', () => {
    expect(sql).toContain('drop policy if exists "participantes_envian_mensajes_activos" on public.mensajes;');
    expect(sql).toContain('drop policy if exists "participantes_escriben_si_servicio_activo" on public.mensajes;');
  });

  it('no toca admin_todo, lectura, leido_at ni el trigger de teléfonos', () => {
    for (const intocable of ['admin_todo', 'participantes_leen_chat', 'receptor_marca_leido', 'trg_sanitizar_mensaje_telefono']) {
      expect(sql).not.toMatch(new RegExp(`(drop|alter)[^;]*${intocable}`, 'i'));
    }
  });

  it('comprueba al final que no queda ninguna política INSERT y falla si queda alguna', () => {
    expect(sql).toMatch(/cmd = 'INSERT'/);
    expect(sql).toMatch(/raise exception 'HU45-B: quedan políticas INSERT/);
    expect(sql.trimEnd().endsWith('commit;')).toBe(true);
  });

  it('la reversa recrea las dos políticas', () => {
    const reversa = readFileSync(resolve(RAIZ, 'specs/HU45-aviso-chat/sql/B-reversa.sql'), 'utf8');
    expect(reversa).toContain('create policy "participantes_envian_mensajes_activos"');
    expect(reversa).toContain('create policy "participantes_escriben_si_servicio_activo"');
  });
});
