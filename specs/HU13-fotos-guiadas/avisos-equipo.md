# HU13 — Avisos al equipo y guía de la primera ronda (P1, P2, P3)

Todo lo de abajo está **sin ejecutar**. Las migraciones las corres tú, en el SQL Editor de Supabase. Cada una se detiene sola si su guardia falla, y trae su verificación (un JSON con `todo_ok`) y su reversa.

## Primera ronda: orden y qué pegarme

| Paso | Qué ejecutas | Archivo | Esperas | Me pasas |
|---|---|---|---|---|
| **P1** | Migración A (esquema) | `supabase/migrations/20261013000000_hu13_a_esquema_inspeccion.sql` | termina sin error | — |
| | Verificación A | `specs/HU13-fotos-guiadas/sql/pendientes/A-verificar.sql` | `"todo_ok": true` | el JSON |
| **P2** | Migración B (candados y funciones) | `supabase/migrations/20261013000100_hu13_b_candados.sql` | termina sin error | — |
| | Verificación B | `sql/pendientes/B-verificar.sql` | `"todo_ok": true` | el JSON |
| | **Prueba ejecutable** (BEGIN … ROLLBACK, no deja nada) | `sql/pendientes/prueba-ejecutable.sql` | `"ok_candados": true` | el JSON **completo** (todas las claves `T01`… y `P01`…) |
| **P3** | Migración D (bucket privado) | `supabase/migrations/20261013000300_hu13_d_bucket_privado.sql` | termina sin error | — |
| | Verificación D | `sql/pendientes/D-verificar.sql` | `"todo_ok": true` | el JSON |

- **No ejecutes la migración C** (`…000200_…`): va de última (P5).
- `prueba-ejecutable.sql`: si tu editor solo muestra el resultado de la última sentencia, ejecuta desde `BEGIN` hasta el `SELECT` final **sin** el `ROLLBACK` y después ejecuta `ROLLBACK` (instrucciones en su cabecera). Usa un servicio, dos conductores y un cliente que ya existen, solo lee sus ids dentro de la función y no los devuelve.
- **Lo que mira en particular la prueba:** `T14_cascada_desde_servicio` debe ser `true`. Si sale `"omitida: …"` (algo ajeno a la HU13 impide borrar el servicio de prueba) o `"FALLO …"`, avísame antes de seguir: es el mayor riesgo del diseño. Las claves `P01`-`P09` **antes de C** muestran el hueco actual (por ejemplo, el cliente lee fotos); es lo esperado y es el contraste.
- Si cualquier paso falla, **no sigas**: pásame el mensaje. Las reversas son `A-reversa.sql`, `B-reversa.sql` y `D-reversa.sql` (en ese orden inverso: D, B, A).
- Orden: A → B (D en cualquier momento antes del backend).

## Aviso 1 — Migración A (cambio de esquema)

> HU13 extiende `inspecciones` (columnas nuevas `estado`, `cerrada_por`, `cerrada_at`, `version_plantilla`) e `inspeccion_fotos` (`id` si faltaba, `intento`, `estado`, `clave_toma`, `metricas`, `aceptable`, `problemas`, `con_advertencias`, `confirmada_por`, `confirmada_at`) con columnas nulables o con valor por defecto, más índices únicos (una sola toma vigente por ángulo, intentos y `clave_toma`). No toca las columnas de IA, kilometraje ni aceptación (HU14/15/19). `foto_url` pasa a guardar una **ruta privada** del bucket, no una URL. Las tablas tienen 0 filas. El script de la HU33 sigue funcionando sin editarlo.

## Aviso 2 — Migración B (triggers y funciones)

> HU13 agrega triggers que impiden editar o borrar fotos confirmadas y modificar una inspección cerrada **también con la llave de servicio**, y bloquea `TRUNCATE` en esas dos tablas. El borrado de un servicio sigue funcionando por cascada (se permite borrar una foto o una inspección solo cuando su padre ya no existe). Quien después escriba en `inspecciones` (HU15/HU19) puede seguir actualizando sus columnas de IA y kilometraje aunque la inspección esté cerrada, y `anonimizar_cuenta` (HU33) puede seguir limpiando `correcciones_cliente` y `observaciones_conductor`; nadie puede cambiar `estado`, `cerrada_*` ni `version_plantilla` de una inspección cerrada. Se agregan dos funciones solo para el backend (`hu13_registrar_toma`, `hu13_cerrar_inspeccion`), sin permiso para `anon` ni `authenticated`.

## Aviso 3 — Migración D (Storage)

> Se crea el bucket privado `inspecciones-fotos` (5 MB, solo `image/jpeg`) **sin políticas de usuario**. Quien necesite leer fotos debe hacerlo desde el backend con URL firmada de corta vida. Los objetos del bucket **no se borran** con el `ON DELETE CASCADE` de `servicios` (riesgo de objetos huérfanos, documentado; la retención es decisión de negocio).

## Avisos de las etapas siguientes (para cuando lleguen)

**Aviso 4 — Migración C (permisos, tablas compartidas).** Se quita a `anon` y a `authenticated` todo permiso de escritura sobre `inspecciones` e `inspeccion_fotos`, y **`anon` pierde todos los privilegios** sobre ellas. Se eliminan las 7 políticas actuales (`admin_todo` ×2, `conductor_sube_fotos`, `participantes_ven_fotos`, `conductor_crea_inspeccion`, `participantes_actualizan_inspeccion`, `participantes_ven_inspecciones`) y quedan solo lecturas para el conductor asignado y el administrador. **El cliente deja de leer estas tablas directo** (la HU15 abrirá su lectura por backend o con una política nueva). Si algún código usa estas tablas con un token de usuario dejará de funcionar; no encontramos ninguno (solo `probar-flujo-hu33.mjs`, con llave de servicio).

**Aviso 5 — Panel del conductor (HU25/HU29).** HU13 modifica `PanelConductor.tsx` (el botón «Nueva Inspección» navega a `/inspeccion/<id>` en vez de abrir un modal), `ModuloInspeccionIA.tsx` (un subtítulo) y `PanelConductor.fuente.test.ts`. No toca `canalConductor.ts`, `usePanelConductor.ts`, `domain/conductor.ts` ni `registrarUbicacion`.

**Aviso 6 — Backend (módulo de inspecciones). REDACTADO; se envía al registrar el módulo (T30).**

> **HU13 agrega el módulo `InspeccionesModule` al backend y lo registra en `app.module.ts`** (una línea en `imports` y su `import`; no se modifica ningún otro archivo existente: ni el filtro global de errores, ni los guards, ni `servicios`).
>
> **Rutas nuevas** bajo `/servicios/:id/inspeccion` (siete): abrir/retomar, ver avance, subir una foto (multipart, tope de 5 MB), confirmar, descartar, cerrar y pedir la URL firmada de una foto. Escritura solo del conductor asignado; lectura del conductor asignado y del administrador; el cliente recibe 403. **Todas llevan `@PermitePoliticasPendientes`** (una vez iniciada la inspección, el conductor puede seguir con un documento por re-aceptar); la transición a `inspeccion_inicial` (HU09) NO lo lleva.
>
> **Dependencia nueva:** `jpeg-js@0.4.4` (versión exacta; BSD-3-Clause; sin dependencias propias; `npm audit` sin hallazgos suyos). Solo la importa un archivo (`validador-calidad-jpegjs.ts`).
>
> **Despliegue:** el análisis de las fotos corre en `worker_threads`. `nest build` emite el trabajador (`trabajador-calidad.worker.js`) junto al módulo, en `dist/`; **hay que reconstruir y reiniciar** (`npm run build` + `docker restart lavacarti-backend`) para que existan las rutas. Cada trabajador tiene un tope de memoria (256 MB): si un archivo patológico lo excede, muere ese trabajador, no el servidor. El límite de 20 subidas por minuto por conductor se lleva en memoria (se reinicia con el contenedor; hoy hay una sola instancia).
>
> **Base y Storage:** requiere las migraciones A, B y D ya ejecutadas (lo están) y el bucket `inspecciones-fotos`. La migración C (permisos) va **después** de desplegar.
>
> **Variables:** usa `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, que ya existen; no hay variables nuevas.

**Aviso 7 — Dependencia entre HU.** La HU13 **no impide** pasar a `en_camino_lavadero` sin una inspección cerrada: ese candado es de la HU15. Tampoco existe hoy el botón de la app para llegar a `en_camino_recogida`.

**Aviso 8 — `evidencias_lavado` (HU16/HU17).** Observación, sin cambios: su política `conductor_gestiona_evidencias` es `ALL` y permite al conductor borrar evidencias.

**Aviso 9 — Otras HU (ajenas a la HU13, ya medidas).** En `develop`, 3 pruebas de la app fallan en `home/application/solicitar.fuente.test.ts`; `expo lint` subió de 7 a 9 errores por código de otras HU (`perfil.tsx`, `legal/[doc].tsx`, `usePanelConductor.ts:93`, `AsignacionCard.tsx`…); y 2 pruebas e2e del backend fallan (registro número 11 con 429 y `lavaderoId`).

**Aviso 10 — Archivo de la HU33 tocado por la HU13 (una línea).** `backend/src/cuenta/presentation/cuenta.controller.ts`: el `@SkipThrottle` de `DELETE /cuenta` ahora también salta `simit_consultar` y `runt_consultar`. Motivo: la HU34/35 agregó esos dos límites (5 cada 15 min) en `app.module.ts` y `DELETE /cuenta` no los saltaba, así que su tope real quedó en 5 aunque `CUENTA_ELIMINAR_LIMITE` fuera 100; `test:hu33` y `test:hu09` abortaban con 429. En producción no cambia nada (el límite de eliminar cuenta sigue en 5 por IP cada 15 minutos). Prueba de regresión añadida en `cuenta.controller.spec.ts`: exige que la ruta salte todos los límites con nombre salvo `login`.

**Aviso 11 — Archivo de la HU01 tocado por la HU13 (una línea).** `frontend/src/app/_layout.tsx`: se registra la ruta `inspeccion/[servicioId]` dentro de la guarda `estado === 'conSesion'` (junto a `escanear-tarjeta` y `conductor/registrar-licencia`). No cambia ninguna otra guarda ni pantalla; lo cubre `inspeccion.fuente.test.ts`.

**Aviso 5 (aplicado, 2026-10-14) — Panel del conductor.** Cambios hechos, mínimos: `PanelConductor.tsx` (el botón «Nueva Inspección» navega a `/inspeccion/[servicioId]` con el servicio activo si está en `en_camino_recogida` o `inspeccion_inicial`; si no, abre el modal con un texto claro; la decisión vive en `features/inspeccion/domain/acceso.ts`), `ModuloInspeccionIA.tsx` (subtítulo «Captura guiada con revisión de calidad», sin prometer IA) y `PanelConductor.fuente.test.ts` (+1 prueba). No se tocaron `canalConductor.ts`, `usePanelConductor.ts`, `domain/conductor.ts` ni `registrarUbicacion`. El modal «Próximamente» de «Reportes de IA» (HU19) queda igual.
