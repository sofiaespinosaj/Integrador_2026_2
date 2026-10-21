# HU18 — Resultado de la migración de HU33 (FK `lavaderos.usuario_id`)

**Ejecutada por Sofía el 2026-10-21** (`supabase/migrations/20261021000150_hu33_c_quitar_fk_lavaderos.sql`, commit `64beb8b`). Registro de lo que ella reportó; nada se ejecutó desde el repo.

| Comprobación | Resultado |
|---|---|
| `specs/HU33-eliminacion-cuenta/sql/verificar-lavaderos-solo-lectura.sql` | `todo_ok = true`; `fk_que_bloquean_auth = []`; FK de lavaderos hacia `auth.users` = 0; 4 filas en `lavaderos`, intactas |
| `specs/HU18-inspeccion-final/sql/prueba-ejecutable.sql` (repetida) | `ok = true`, 56 claves, 0 fallos. **`E60` en «ok»** (eliminación real de una cuenta con una final cerrada). Omitidas solo `E40`–`E47` (migración C sin aplicar) |
| `npm run test:hu33` | **107/107** |

## Condición D21 de T27

**Cumplida:** `E60` salió «ok» (no «omitida») en la base compartida, así que ya no hace falta el paso de eliminación de T38 como sustituto de `E60`. (RH18-68, CA-41.) El paso de eliminación del script de integración puede seguir ejecutándose como comprobación adicional.

## Nota técnica

`fk_que_bloquean_auth()` devuelve `text[]` (`supabase/migrations/20261006000000_hu33_a_cuenta.sql:241`), por lo que el `cardinality()` del bloque `DO` de la migración era válido; se ejecutó sin error.
