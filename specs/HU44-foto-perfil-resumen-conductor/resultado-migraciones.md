# HU44 — Resultado de migraciones y verificaciones (las ejecuta Sofía)

Orden de ejecución: **0 → A → verificar A → B → verificar B.** Ninguna se ha ejecutado todavía.

| Paso | Archivo | MD5 (archivo escrito el 2026-11-03) | Ejecutada | Resultado |
|---|---|---|---|---|
| 0 | `sql/verificar-previo.sql` (solo lectura) | `4d488913dcfbe4d516482fbfec303d5b` | ☐ | — |
| A | `supabase/migrations/20261102000000_hu44_a_fotos_perfil.sql` | `6d9c59240b79d7f220f23d17abbffbc2` | ☐ | — |
| A-v | `sql/A-verificar.sql` (esperado `"todo_ok": true`) | `b27a2391cae6c27d87a18e02f2a7dced` | ☐ | — |
| B | `supabase/migrations/20261102000100_hu44_b_bucket_perfiles.sql` | `28d97109575fd135e09f0623c60d38bc` | ☐ | — |
| B-v | `sql/B-verificar.sql` (esperado `"todo_ok": true`) | `6f7b0de9f128e6c2dba74a8e31aa5861` | ☐ | — |
| A-rev | `sql/A-reversa.sql` (solo si hay que deshacer A) | `c8acc027f2cc27f50dc861589dce278f` | — | — |
| B-rev | `sql/B-reversa.sql` (solo si hay que deshacer B) | `c34e671ca39c1ab5b9a4a17857c142b0` | — | — |

Si otra rama toma el prefijo `20261102…` antes de ejecutar, se renombran los dos archivos (el orden A→B se conserva).
