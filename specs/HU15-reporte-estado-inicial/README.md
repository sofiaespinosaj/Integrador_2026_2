# HU15 — Reporte de estado inicial con detección de daños (FlashWash) · README parcial (entrega 1)

Estado al cerrar el **código** de la entrega 1 (T01–T19). Faltan los pasos de despliegue y ejecución que hace Sofía (T12–T14, T20–T24) y las entregas 2–5.

## Qué hay

**Backend** (`backend/src/reportes-inicial/`, Clean Architecture; el módulo se registra en `AppModule`):

- Dominio puro con pruebas: estados, tipos de daño, bandas de confianza, saneador de texto, validador de la salida del modelo, lotes, límites, zona aproximada y prompt (`danos-v1`).
- Casos de uso: crear (idempotente), agregar y auditar hallazgos, enviar, responder (cliente), ajustar (versión nueva sin IA), marcar visto, listar pendientes y avisos, URL firmada de fotos (180 s).
- Vista recortada por rol: el cliente solo ve el reporte enviado, solo hallazgos confirmados o agregados, **nunca** confianza, banda ni datos técnicos.
- Procesador de análisis asíncrono sin Redis (reclamo condicional en la base, lotes de ≤ 5 fotos, 3 intentos, tope de llamadas y tokens, barrido al arrancar). **La IA va apagada por defecto**: todo reporte nace manual (`ia_apagada`).
- Repositorio Supabase (llave de servicio solo en el backend) con traducción de errores H1501–H1509, limitador por usuario, filtro de errores y 11 rutas (`/servicios/:id/reporte-inicial…`, `/reportes-inicial/pendientes`, `/reportes-inicial/avisos`).
- Candado a `en_camino_lavadero`: precondición en el backend (`PrecondicionReporteAceptado`, falla cerrado, solo rol conductor) y, en la base, el bloque `ES424` (migración C).

**SQL** (`supabase/migrations/20261016000000…000300`): A tablas, B candados y funciones `hu15_*`, C candado de estado, D anonimización. **A y B las ejecutó Sofía; C y D siguen pendientes.**

**Pruebas de integración**: `npm run test:hu15` (`backend/scripts/probar-flujo-hu15.mjs`), con cuentas desechables, IA apagada y limpieza propia. **No se ha ejecutado.**

## Medidas del cierre de código (2026-10-16)

| Qué | Resultado |
|---|---|
| `tsc` backend | 0 errores |
| Pruebas backend | 130 archivos, 3 569 pruebas, todas pasan |
| Lint backend | 0 errores, 0 advertencias |

Archivos de otras HU tocados (avisados en `avisos-equipo.md`): `app.module.ts`, `servicios/servicios.module.ts`, `servicios/domain/mensajes-transicion.ts`, `servicios/infrastructure/supabase-motor-estados.gateway.ts` (+ su spec).

## Cómo probar (lo ejecuta Sofía, en este orden)

1. Compilar y reiniciar el backend (T20). `DANOS_IA_ACTIVA` sin definir.
2. `npm run test:hu15 -- --prueba-en-seco`, luego `npm run test:hu15 -- --confirmo` (T21).
3. Migración C, de última, con su verificación y `npm run test:hu09` (T22).
4. Migración D solo si el md5 real de `anonimizar_cuenta` es `37b2d1cf778a4222445e05f3a69840a8`; luego `npm run test:hu33` y, desde `backend/`, `HU15_MD5_ANONIMIZAR=<md5_sin_cr de D-verificar.sql> npm run test:hu15 -- --confirmo --con-eliminacion` (T23). En PowerShell: `$env:HU15_MD5_ANONIMIZAR='<md5_sin_cr>'; npm run test:hu15 -- --confirmo --con-eliminacion`.

`--con-eliminacion` sin `--confirmo` se niega (el script no arranca). Con `--confirmo`, el paso de eliminación **solo corre** si `HU15_MD5_ANONIMIZAR` es el md5 de la migración D; si falta, es el de la HU33 (D sin aplicar) o es otro, el paso sale **OMITIDA** (no falla, no siembra nada, no cuenta como aprobada) y el resto del flujo sigue. Para cerrar T23, el resumen final debe decir **0 omitidas**.

**`HU15_MD5_ANONIMIZAR` se copia de la salida de `sql/D-verificar.sql` ejecutada en la base (campo `md5_sin_cr`), nunca de la migración, de este README ni de memoria.** El script no puede leer `pg_proc` por la API, así que ese md5 es una **declaración** tuya; la verificación real son las comprobaciones del paso (reporte y hallazgos permanecen, comentarios en NULL).

## Qué falta

- Entrega 2: adaptador real OpenAI-compatible y comparativa de modelos con fotos autorizadas.
- Entregas 3–4: app del conductor y del cliente, recordatorios y botón «Llevar al lavadero».
- Entrega 5: calibración de bandas, informe de privacidad, revisión final.
- Pendiente de decisión: reintento propio con espera en el procesador (hoy lo retoma el barrido); el tope de 40 000 tokens se recalibra con T30.
