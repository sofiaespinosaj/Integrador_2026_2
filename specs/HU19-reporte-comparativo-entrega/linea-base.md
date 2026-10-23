# HU19 — Línea base

Se registra **antes de tocar código** (T01, T02, T05) y se actualiza al empezar 19-B (T47) y al cerrar cada bloque (T45, T64). Regla S: las suites corren **solas**, una a la vez.

## T01 · Baseline unitario (2026-10-23, rama `feature/HU19-reporte-comparativo-entrega` sobre `develop` `6802661` + el commit de specs)

| Suite | Resultado |
|---|---|
| Backend `vitest run` | **182 archivos, 4 401 pruebas, 0 fallos** (53 s) |
| Backend `tsc --noEmit` | 0 errores |
| Backend `oxlint src/ test/` | 0 hallazgos |
| App `vitest run` | **127 archivos, 2 110 pruebas, 0 fallos** (7 s) |
| App `tsc --noEmit` | 0 errores |
| App `expo lint` | sin avisos |

Coincide con el diagnóstico (§14). Nota: corridas en paralelo dieron timeouts falsos de 5 s; por eso la regla S.

## T02 · Baseline de integración (👤 Sofía) — pendiente

| Suite | Resultado | Fecha |
|---|---|---|
| Variables del contenedor (`printenv DANOS_IA_ACTIVA VISION_ACTIVA COMPARATIVO_IA_ACTIVA`) | _pendiente_ | |
| `npm run test:hu13` | _pendiente_ | |
| `npm run test:hu15` | _pendiente_ | |
| `npm run test:hu18` | _pendiente_ (referencia: 61/61, commit `fabc21b`) | |
| `npm run test:hu33` | _pendiente_ (referencia: 107/107) | |

## T05 · Marcas de tiempo de las migraciones (2026-10-23)

`git fetch --all --prune` y `git diff --name-status --diff-filter=AM origin/develop...<rama> -- supabase/migrations` sobre todas las ramas remotas: **ninguna agrega ni modifica migraciones** respecto de `origin/develop`. Última marca existente: `20261022000000_hu20_registro_lavadero.sql`. Nombres fijados:

| Bloque | Migración | Archivo |
|---|---|---|
| 19-A | A | `20261024000000_hu19_a_tablas.sql` |
| 19-A | B | `20261024000100_hu19_b_funciones.sql` |
| 19-A | C | `20261024000200_hu19_c_anonimizar.sql` |
| 19-B | D | `20261026000000_hu19_d_validacion_y_cobro.sql` |
| 19-B | E | `20261026000100_hu19_e_candado_es426.sql` |

Se vuelve a verificar al empezar 19-B (T47).
