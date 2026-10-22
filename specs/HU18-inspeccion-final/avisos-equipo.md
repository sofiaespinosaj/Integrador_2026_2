# HU18 — Avisos al equipo (borradores)

**Estado (pulido en T42, 2026-10-22):** los avisos ya no son solo borradores: la tabla dice **qué ocurrió y cuándo** con cada objeto compartido. **Los envía Sofía.** La columna «Envío» queda en **pendiente de confirmar** hasta que ella diga cuáles ya mandó (no se da por enviado lo que no se confirmó). Rama: `feature/HU18-fotos-finales`.

| N.º | Para | Objeto compartido | Qué ocurrió | Envío |
|---|---|---|---|---|
| 1 | Todo el equipo | Migraciones A y B (objetos nuevos, nada existente cambia) | Ejecutadas por Sofía; B el 2026-10-21 (`resultado-migracion-B.md`). | Pendiente de confirmar |
| 2 | Quien tenga HU09; quien tenga HU15; quien tenga HU08/HU22 | `cambiar_estado_servicio` (migración C, `ES425`) | **Ejecutada el 2026-10-22**: md5 `665474b64b768d8cf14ca31db1d02ed2` → `3f92d5c3a909d5547f0c92fdc49bd372`, matriz de 86 filas con el mismo hash (`resultado-migracion-C.md`). Backend desplegado el mismo día. | Pendiente de confirmar |
| 3 | Quien tenga HU33; quien tenga HU13 | Trigger nuevo sobre `inspecciones` (D21) | Creado en la migración A. `anonimizar_cuenta` real con una final cerrada pasa (`E60`–`E63` en `true`, 2026-10-22). | Pendiente de confirmar |
| 4 | Quien tenga HU09 | Archivos de backend: `servicios.module.ts`, `supabase-motor-estados.gateway.ts`, `mensajes-transicion.ts` | Cambios hechos en la rama (2026-10-21); llegan a `develop` con el PR. | Pendiente de confirmar |
| 5 | Quien tenga HU13, HU25, HU16 y el panel del conductor | Archivos de app y backend de la inspección inicial parametrizados; `PanelConductor.tsx`; `ModuloServiciosAsignados.tsx`; `PantallaDetalleServicioConductor.tsx`; `app/_layout.tsx` | Cambios hechos en la rama (2026-10-21 y 2026-10-22); las pruebas de la inicial pasan sin editarlas; llegan a `develop` con el PR. | Pendiente de confirmar |
| 6 | Quien tenga HU17 | Texto del aviso de `lavado_terminado` (3 sitios) | Hecho el 2026-10-22 (commit `91c1f08`) con una prueba de fuente nueva; las pruebas de HU17 no se editaron. | Pendiente de confirmar |
| 7 | Credilondon y la profesora | Cambio de alcance (ver `nota-credilondon.md`) | Nota redactada en T02b. El cambio de la fila HU18 del backlog (T43) sigue **diferido** hasta comunicarlo. | Pendiente de confirmar |
| 8 | Quien haya hecho `lavaderos` (HU37/HU07) y HU33 | FK `lavaderos.usuario_id` → `auth.users` (se quita) | **Ejecutada por Sofía el 2026-10-21** (`20261021000150_hu33_c_quitar_fk_lavaderos.sql`); `npm run test:hu33` en 107/107 (`resultado-migracion-hu33-lavaderos.md`). | Pendiente de confirmar |

---|---|---|---|
| 1 | Todo el equipo | Migraciones A y B (objetos nuevos, nada existente cambia) | Antes de T10 (T09) |
| 2 | Quien tenga HU09; quien tenga HU15; quien tenga HU08/HU22 | `cambiar_estado_servicio` (migración C, `ES425`) | Antes de T27 (con T26) |
| 3 | Quien tenga HU33; quien tenga HU13 | Trigger nuevo sobre `inspecciones` (D21) | Antes de T10 |
| 4 | Quien tenga HU09 | Archivos de backend: `servicios.module.ts`, `supabase-motor-estados.gateway.ts`, `mensajes-transicion.ts` | Antes de integrar el código (T24) |
| 5 | Quien tenga HU13, HU25 y el panel del conductor | Archivos de app y backend de la inspección inicial parametrizados | Antes de integrar el código (T13, T30) |
| 6 | Quien tenga HU17 | Texto del aviso de `lavado_terminado` (3 sitios) | Antes de T35 |
| 7 | Credilondon y la profesora | Cambio de alcance (ver `nota-credilondon.md`) | Antes de T09 (T02b) |
| 8 | Quien haya hecho `lavaderos` (HU37/HU07) y HU33 | FK `lavaderos.usuario_id` → `auth.users` (se quita) | Antes de ejecutar `20261021000150_hu33_c_quitar_fk_lavaderos.sql` |

---

## Aviso 1 · Migraciones A y B (HU18)

> HU18 agrega una tabla (`inspeccion_excepciones`), cuatro funciones `hu18_*` y varios triggers propios. **No modifica ninguna tabla, función ni política existente.** La tabla no tiene acceso de escritura para la app: solo el backend (llave de servicio). El conductor asignado y el administrador pueden leerla; el cliente no. Si alguien tiene una conexión abierta en Supabase o scripts que lean `inspecciones` o `inspeccion_fotos`, no se ven afectados. Se ejecutan en este orden: consulta previa de solo lectura → A → B. Cada una trae su `-verificar.sql` y su reversa. **La ejecuta Sofía; nadie más debe aplicarlas.**

## Aviso 2 · Migración C (HU09, `cambiar_estado_servicio`)

> A partir de la migración C, el **rol `conductor`** no puede pasar un servicio a `vehiculo_entregado` sin que exista una **inspección final cerrada** (error `ES425`, hint `inspeccion_final_no_cerrada`). El cambio es un bloque nuevo justo después del bloque `ES424` de HU15; el resto del cuerpo queda literal y hay guardia por md5 (antes `665474b64b768d8cf14ca31db1d02ed2`; **ya aplicada**, ahora `3f92d5c3a909d5547f0c92fdc49bd372`). **No cambia la matriz `transiciones_estado`** (86 filas). El **administrador** conserva su transición `en_camino_regreso → vehiculo_entregado` con motivo de al menos 10 caracteres, que queda en `historial_estados`; `sistema` no se afecta. Quien use el motor desde HU08/HU22 no debería notar cambios, salvo que un flujo del conductor entregue sin final cerrada. Se ejecutó **de última** (2026-10-22), con el backend ya desplegado y la integración en verde. Trae `C-verificar.sql` y `C-reversa.sql` (restaura el cuerpo de HU15-C).

## Aviso 3 · Trigger sobre `inspecciones` (HU33 y HU13)

> HU18 añade `hu18_inspeccion_final_antes_update`: una inspección `tipo = 'final'` ya cerrada no admite ningún cambio de su fila. **Única excepción:** poner en NULL `correcciones_cliente` y/u `observaciones_conductor`, que es lo que hace `anonimizar_cuenta` (HU33 y su versión de HU15-D, líneas 91 y 118). **`anonimizar_cuenta` no se modifica** y su prueba `npm run test:hu33` (107/107) debe seguir pasando. El trigger no actúa sobre inspecciones iniciales ni sobre el `DELETE` por cascada de borrado de servicio. El trigger de HU13 (`hu13_inspeccion_antes_update`) no se modifica.

## Aviso 4 · Archivos de backend de HU09

> HU18 toca tres archivos de HU09 con cambios mínimos: `backend/src/servicios/servicios.module.ts` (importa `InspeccionesModule` y registra una segunda precondición en `PRECONDICIONES_TRANSICION`, con el mismo patrón de `PrecondicionReporteAceptado`), `backend/src/servicios/infrastructure/supabase-motor-estados.gateway.ts` (un `case 'ES425'` junto al `ES424`) y `backend/src/servicios/domain/mensajes-transicion.ts` (una constante). No hay ciclo de módulos: `InspeccionesModule` solo importa `ConfigModule`. Las pruebas existentes de estos archivos no se editan, **salvo una expresión** de `backend/src/reportes-inicial/infrastructure/precondicion-reporte-aceptado.spec.ts` (HU15): fijaba el texto exacto `=> [reporteAceptado]` de la fábrica de `PRECONDICIONES_TRANSICION`, que ahora lleva dos entradas; se actualizó solo esa expresión (commit `4963cd2`, aprobado por Sofía). Archivo de HU15 tocado: avisar a quien la hizo.

## Aviso 5 · Archivos de la inspección inicial (HU13) y de la app

> HU18 parametriza por tipo (`inicial` por defecto) algunos archivos de HU13: `reglas-captura.ts`, `acceso.ts`, el puerto y el repositorio de inspecciones, y los casos de uso de subir, confirmar, descartar y URL. **Los valores por defecto son idénticos al comportamiento actual** y toda la suite de la inspección inicial se corre sin editarla. En la app se añade una prop opcional a `CapturaAngulo`, `RevisionToma` y `useSubirToma` (`ListaAngulos` **no** se toca: la final tiene su propia `ListaAngulosFinal`), se exportan `traducir` y `conTraduccion` de `inspeccionApi.ts`, se añaden mensajes en `errores.ts`, un caso `en_camino_regreso` en `accionesTarjeta.ts`, la ruta `inspeccion-final/[servicioId]` en `app/_layout.tsx` y cambios en `ModuloServiciosAsignados.tsx`, `PanelConductor.tsx` (consulta el avance de la final solo con el servicio en `en_camino_regreso`) y `PantallaDetalleServicioConductor.tsx` (botón de entrega). Si alguien trabaja en esos archivos, conviene coordinar para evitar conflictos.

## Aviso 6 · HU17 (texto del aviso)

> HU18 cambia solo la frase del aviso del cliente al llegar a `lavado_terminado`: «Revisa las fotografías finales del resultado» pasa a «Revisa la evidencia del lavado». Está en `notificacionesLavado.ts` (líneas 30 y 67) y `NotificacionesLavadoContext.tsx` (línea 244). Motivo: «fotografías finales» ahora es el nombre de la inspección final de HU18 (otra tabla y otro momento). No cambia la lógica ni las pruebas existentes.

## Aviso 8 · FK `lavaderos.usuario_id` hacia `auth.users` (HU33)

> **Qué cambia:** se quita la clave foránea `lavaderos.usuario_id → auth.users(id)` (era `ON DELETE NO ACTION`, nombre por defecto `lavaderos_usuario_id_fkey`). La columna **sigue ahí como `uuid`, con sus datos intactos**; solo deja de validar que el usuario exista. No se toca ninguna fila ni ninguna función de HU33 (`fk_que_bloquean_auth`, `bloqueo_cuenta`, `iniciar_eliminacion`, `anonimizar_cuenta`).
>
> **Por qué:** esa FK se creó **después** de la migración 2 de HU33 (que quitó otras 7). Mientras exista, `fk_que_bloquean_auth()` devuelve `["lavaderos.usuario_id"]` y `iniciar_eliminacion` responde `ESQUEMA_NO_LISTO`: **hoy ninguna cuenta puede eliminarse** en la base compartida, no solo las de dueños de lavadero. Además, borrar de Auth a un usuario que figure ahí fallaría. HU33 conserva el historial sin datos personales y deja los ids como «uuid huérfano»; esto aplica la misma regla.
>
> **Qué deben saber:** (1) si se elimina la cuenta de alguien que figura en `lavaderos.usuario_id`, el lavadero **se conserva** con ese uuid ya sin dueño (no se borra ni se pone en NULL). (2) La app y el backend no leen esa columna (`supabase-lavaderos.repositorio.ts` no la selecciona), así que no hay cambios de API. (3) Quien necesite la relación dueño→lavadero con integridad debe resolverla en el backend, como el resto de columnas de usuario.
>
> **Cómo se revierte:** `specs/HU33-eliminacion-cuenta/sql/reversas/lavaderos-reversa.sql` recrea la FK tal cual estaba y **se niega** si ya hay lavaderos con un `usuario_id` que no existe en `auth.users`. Con la reversa aplicada, la eliminación de cuenta vuelve a responder `ESQUEMA_NO_LISTO`. Verificación: `specs/HU33-eliminacion-cuenta/sql/verificar-lavaderos-solo-lectura.sql`.
>
> **Orden:** se ejecuta **antes** de repetir `prueba-ejecutable.sql` de HU18 (para que `E60` sea real), y después de ella debe correrse `npm run test:hu33` (107/107). La ejecuta Sofía.

## Aviso 7 · Credilondon y la profesora

> Ver [`nota-credilondon.md`](nota-credilondon.md).
