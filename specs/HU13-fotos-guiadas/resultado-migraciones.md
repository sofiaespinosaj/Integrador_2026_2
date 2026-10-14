# HU13 — Resultado de la primera ronda de migraciones (P1, P2, P3)

Ejecutadas por Sofía en la base real (Supabase compartida) el 2026-10-13/14. Resultados tal como los reportó; **sin datos personales** (solo conteos y banderas). Las reversas de A y B **no se usaron**.

| Paso | Migración | Resultado |
|---|---|---|
| **P1** | A · `20261013000000_hu13_a_esquema_inspeccion.sql` | Ejecutada sin error. `A-verificar.sql` → **`todo_ok = true`** |
| **P2** | B · `20261013000100_hu13_b_candados.sql` | Ejecutada sin error. `B-verificar.sql` (corregido con el cast `::text` sobre `proconfig`) → **`todo_ok = true`**: 8 triggers activos, 9 funciones, `search_path = public, pg_temp`, y **solo `service_role`** ejecuta `hu13_registrar_toma` y `hu13_cerrar_inspeccion` |
| **P2** | `prueba-ejecutable.sql` (BEGIN … ROLLBACK) | **`ok_candados = true`**, incluidos `T14_cascada_desde_servicio = true` (borrar un servicio con fotos confirmadas y una inspección cerrada funciona), `T07b` (clave con otro ángulo), `T07c` (tope de intentos) y `T11c` (las columnas de IA y las de `anonimizar_cuenta` de HU33 siguen editables en una inspección cerrada) |
| **P3** | D · `20261013000300_hu13_d_bucket_privado.sql` | Ejecutada sin error. `D-verificar.sql` → **`todo_ok = true`** |

## Qué dice `ok_permisos = false` (esperado antes de C)

La migración C todavía **no** está ejecutada, así que los permisos de hoy siguen siendo los del hueco que C cierra. La prueba lo muestra como contraste:

| Caso | Valor obtenido | Lectura |
|---|---|---|
| P01 cliente lee fotos | 3 | hueco actual: el cliente lee fotos directo (C lo cierra) |
| P04 cliente lee cabeceras | 1 | idem |
| P07 `anon` lee | PERMITIDO | hueco actual (C lo cierra) |
| P08 / P08b escrituras de la app | PERMITIDO | hueco actual (C lo cierra) |
| P03 conductor asignado lee fotos | 3 | correcto: el asignado ve lo suyo |
| P06 conductor asignado lee cabecera | 1 | correcto |
| P02 / P05 **otro conductor** | 0 / 0 | correcto: no ve nada |
| P09 la app llama a las funciones del backend | bloqueado (42501) | correcto: ya cerrado por B |

Tras ejecutar C se espera `ok_permisos = true`.

## Consecuencias

- El mayor riesgo del diseño (**cascada con candado**, T14) quedó **comprobado en la base real**: no hay que rediseñar B.
- El backend puede escribirse sobre `hu13_registrar_toma(…, p_max_intentos)`, `hu13_cerrar_inspeccion` y los códigos `H1301`, `H1302`, `H1303`.
- Mejora aceptada para C (no para B, que ya está aplicada): las 7 funciones de trigger `hu13_*` quedaron ejecutables por `public`, `anon` y `authenticated` (permiso por defecto; inofensivo, porque una función de trigger no se llama como función normal). C ahora les hace `REVOKE EXECUTE … FROM public, anon, authenticated`; PostgreSQL no comprueba `EXECUTE` cuando el trigger se dispara, así que los triggers siguen funcionando. `C-verificar.sql` y `C-reversa.sql` lo reflejan.
