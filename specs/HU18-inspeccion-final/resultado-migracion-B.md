# HU18 — Resultado de la migración B (T11)

**Ejecutada por Sofía** (2026-10-21). Registro de lo que ella reportó; no se ejecutó nada desde el repo.

| Comprobación | Resultado |
|---|---|
| `sql/B-verificar.sql` | `todo_ok = true` |
| `sql/prueba-ejecutable.sql` (1.ª ejecución) | 46 claves en true; `E60` «omitida»; `E63` en false |
| Causa de `E63` | Defecto de la prueba: reescribía el mismo texto que ya tenía la final y el trigger de D21 deja pasar un `UPDATE` que no cambia nada. Corregido (commit `263e90e`): `E63a` (texto distinto → `H1809`) y `E63b` (inicial libre) |
| `sql/prueba-ejecutable.sql` (re-ejecución con 48 claves) | `ok = true`, `claves_faltantes = []`, `claves_con_fallo = []`, `E63a` y `E63b` en true |
| `E60` | **«omitida»**: `iniciar_eliminacion` devolvió `{"error":"ESQUEMA_NO_LISTO"}` |

## Condición D21 pendiente

`E60` (anonimizar una cuenta cuyo servicio tiene una final cerrada) **no se pudo comprobar** en la base compartida. Antes de ejecutar la migración C (T27) debe cumplirse **una** de estas dos: `E60` en «ok» (no «omitida»), o el paso de eliminación de cuenta de T38 ya pasado (RH18-68, CA-41). Las sentencias de `anonimizar_cuenta` sí se probaron literalmente en `E61` (true).

## Por qué `ESQUEMA_NO_LISTO`

Ver `consultas/02-diagnostico-esquema-hu33.sql` (solo lectura). La condición está en `supabase/migrations/20261006000000_hu33_a_cuenta.sql:315-319`: queda alguna FK hacia `auth.users` con `NO ACTION` o `RESTRICT`, o cualquier FK de `clientes` o `conductores`, según `fk_que_bloquean_auth()` (`:240-251`).
