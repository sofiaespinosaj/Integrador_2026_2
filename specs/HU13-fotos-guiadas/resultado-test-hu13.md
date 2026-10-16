# HU13 — Resultado de `test:hu13` (antes de la migración C)

Ejecutado por Sofía el 2026-10-14 contra el backend desplegado (`localhost:3000`) y la base compartida, con cuentas desechables.

**PASS: 62/62** · limpieza completa: servicios, inspecciones, objetos en Storage, cuentas y admins desechables = 0.

| Bloque | Resultado |
|---|---|
| Acceso (401, cliente 403, ajeno e inexistente 404 con el mismo cuerpo, estado incorrecto 409) | ✔ |
| Inicio por la transición de la HU09 y apertura idempotente | ✔ |
| Subida: 201/200 idempotente, `CLAVE_TOMA_NO_VALIDA`, EXIF y GPS quitados, 422/415/413/400 sin guardar nada | ✔ |
| Calidad: foto borrosa guardada con `BORROSA`; confirmar exige aceptación explícita | ✔ |
| Reemplazo (intento 2), pertenencia al servicio, confirmación idempotente | ✔ |
| Cupo por usuario: ráfaga de 26 → 13 × 201 y 13 × 429 con `Retry-After` | ✔ |
| Cierre: 409 con faltantes, 200, idempotente, 409 al subir cerrada | ✔ |
| Candados con la llave de servicio (modificar, borrar, reabrir) | ✔ |
| Administrador: lee y obtiene URL; no escribe | ✔ |

**Pendiente (informativo antes de C):** el cliente leyó 27 filas de `inspeccion_fotos` con su token (el hueco que cierra la migración C). Tras ejecutarla: `npm run test:hu13 -- --despues-de-c --confirmo`.

Observación: en la ráfaga se admitieron 13 (no 20) porque ~7 envíos anteriores seguían dentro de la ventana de 60 s; es lo esperado.
