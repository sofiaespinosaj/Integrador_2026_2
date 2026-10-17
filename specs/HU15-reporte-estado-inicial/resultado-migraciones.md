# HU15 — Resultado de las migraciones (registro)

## A y B — ejecutadas por Sofía el 2026-10-16 (JSON de verificación recibidos)

### A · `sql/A-verificar.sql` → `todo_ok = true`

| Puerta | Resultado |
|---|---|
| RLS activo | `reportes_estado_inicial` y `reporte_hallazgos`: true |
| Políticas | 0 (solo el backend con llave de servicio) |
| Privilegios efectivos | `anon.*` y `authenticated.*` vacíos; `service_role.*` = `SIU` (SELECT, INSERT, UPDATE; sin DELETE) |
| Claves foráneas | 4, todas `ON DELETE CASCADE` (hallazgos → reporte y foto; reporte → inspección y servicio) |
| Columnas | `reportes_estado_inicial` 29 y `reporte_hallazgos` 17, con los tipos y `NOT NULL` del diseño |
| CHECK | 22 (incluye `reporte_hallazgos_zona_ck`, `reporte_hallazgos_confianza_ck`, `reportes_estado_inicial_origen_ck`, `…_enviado_ck`, `…_aceptado_ck`) |
| Índices | 8 (incluye `reportes_estado_inicial_vigente_uq` y `…_version_uq`) |
| `inspecciones_intacta` | true |

### B · `sql/B-verificar.sql` → `todo_ok = true`

| Puerta | Resultado |
|---|---|
| Triggers de HU15 | 8, todos habilitados (`O`): `hu15_reporte_{ins,upd,del,trunc}` y `hu15_hallazgo_{ins,upd,del,trunc}` |
| Funciones `hu15_*` | 14, todas con `search_path = public, pg_temp` |
| 7 funciones del backend | `SECURITY DEFINER`; ejecuta `service_role`; `anon`, `authenticated` y `public` no |
| 7 funciones de trigger | `anon`, `authenticated` y `public` no ejecutan |
| Candados de HU13 | siguen (8 triggers `hu13_*` habilitados) |

md5 del cuerpo (sin `\r`) de cada función, para detectar cambios posteriores:

| Función | md5 |
|---|---|
| `hu15_agregar_hallazgos_ia` | `1437a2e61c8821f3a8db9dd1a0addbed` |
| `hu15_ajustar_reporte` | `1eda9f437ff6b4e411674386e540d38a` |
| `hu15_bloquear_truncate` | `695ee7166a92a03930e59cc9a1794433` |
| `hu15_crear_reporte` | `249faf6a9e7a45649e117bc947d34cf3` |
| `hu15_enviar_reporte` | `99ea4a78af3a44b6ebc37a35a95815aa` |
| `hu15_hallazgo_antes_delete` | `119b35ba8682f17fed85f98164b25979` |
| `hu15_hallazgo_antes_insert` | `f0b8dac1a234402e8388c41b61883d67` |
| `hu15_hallazgo_antes_update` | `7cb082050820aadc458170ca88df3a1b` |
| `hu15_reclamar_reporte` | `0e86b017694d5c75385dfc7c1f94eecd` |
| `hu15_reporte_antes_delete` | `0fbacced2aa34d2b57ce0bdbb62fa9b9` |
| `hu15_reporte_antes_insert` | `9fd8f7e567dfd3cd2fad674148d9af95` |
| `hu15_reporte_antes_update` | `3ecc3cdbcc2bcffd2029309d6ee53cf1` |
| `hu15_responder_reporte` | `84339755931828f6feeea92621f62aca` |
| `hu15_terminar_analisis` | `4481aecae048c8f99971b2aa0ee87b70` |

### `sql/prueba-ejecutable.sql`

- **Con C sin aplicar** (informado por Sofía, sin el JSON completo): `ok = true`, 45 claves evaluadas, 5 omitidas.
- **Tras aplicar C y D** (informado por Sofía): `ok = true`. `R20` y `R21` salen «omitida» solo por `SERVICIO_EN_CURSO` (un servicio en curso bloquea la eliminación de cuenta dentro de la prueba); se verifican de verdad con `test:hu15 --con-eliminacion` (67/67).

## C — ejecutada por Sofía el 2026-10-16 (de última, con el backend ya desplegado)

La primera ejecución falló con `function replace(text, unknown) does not exist` (la guardia usaba `replace(p.prosrc, E'\r')` con 2 argumentos); la transacción se revirtió y no se aplicó nada. Se corrigió en C y D y en sus reversas, `comprobar_md5.py` ahora detecta ese error, y se volvió a ejecutar.

### `sql/C-verificar.sql` → `todo_ok = true`

| Puerta | Resultado |
|---|---|
| md5 (sin `\r`) de `cambiar_estado_servicio` | `665474b64b768d8cf14ca31db1d02ed2` (el esperado de la migración C) |
| `security_definer` | true |
| `config` | `search_path=public, pg_temp` |
| Filas de `transiciones_estado` | 86 (la matriz no cambió) |

## D — ejecutada por Sofía el 2026-10-16 (con el md5 real de HU33 comprobado antes)

### `sql/D-verificar.sql` → `todo_ok = true`

| Puerta | Resultado |
|---|---|
| md5 (sin `\r`) de `anonimizar_cuenta` | `3c000832dcf552bcc03964e0c754a449` (el esperado de la migración D) |

## Pruebas de integración tras C y D (informado por Sofía, 2026-10-16)

| Prueba | Resultado |
|---|---|
| `test:hu33` | 107/107 |
| `test:hu15 --confirmo` | 53/53 |
| `test:hu15 --confirmo --con-eliminacion` | 67/67, limpieza en 0 |
| `test:hu09` | 76/77. La única falla es la comprobación final: 4 cuentas `hu09-` que no figuran en el registro del script (ajenas a la corrida; no se tocan) |

## Estado

Entrega 1 cerrada: migraciones A, B, C y D aplicadas y verificadas; backend desplegado; candado activo en las dos capas (backend y base). Pendiente: revisar a mano las 4 cuentas `hu09-` ajenas.

## E — ejecutada por Sofía el 2026-10-18 (notificaciones del reporte, D13)

| Comprobación | Resultado |
|---|---|
| md5 (sin `\r`) del archivo | `eb9efef3fac62c921ff83da29e1e28c9` (versión final, con el `drop policy` de la versión anterior) |
| `E-verificar.sql` | `"todo_ok": true` |
| Políticas | solo `destinatario_lee_notificaciones` (la de marcar leída de una primera versión se quitó a mano y la migración ya la quita) |
| Privilegios | `anon` ninguno · `authenticated` solo lectura (RLS por `user_id`) · `service_role` SELECT e INSERT, y UPDATE solo de `leida_at` |
| FK | a `servicios` con ON DELETE CASCADE; sin FK a `auth.users` |
| Triggers | `hu15_notificacion_upd` y `hu15_notificacion_trunc` |
| Realtime | la tabla está en `supabase_realtime` |

## F — ejecutada por Sofía el 2026-10-18 (notificación «el cliente aceptó el reporte»)

| Comprobación | Resultado |
|---|---|
| md5 (sin `\r`) del archivo | `b1ba5327e4dc518ba5819b8d1bef0304` |
| `F-verificar.sql` | `"todo_ok": true` |
| CHECK de `tipo` | `reporte_enviado`, `reporte_no_aceptado`, `reporte_aceptado` (un solo CHECK sobre `tipo`) |

