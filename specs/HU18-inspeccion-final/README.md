# HU18 · Captura guiada de la inspección final

Rama `feature/HU18-fotos-finales`. Proyecto Integrador II, Equipo 5 (empresa aliada Credilondon).

Cuando el conductor trae el vehículo de regreso, la app lo guía para **fotografiarlo de nuevo, ángulo por ángulo**, y deja esas fotos guardadas junto a las de la inspección inicial para que la HU19 pueda compararlas. Sin esta inspección final cerrada, el conductor no puede marcar el vehículo como entregado.

## Qué hace

- El conductor asignado abre la **inspección final** con el servicio en `en_camino_regreso` y toma una foto por cada ángulo exigido, con la **foto inicial del mismo ángulo al lado de la cámara** como guía (se amplía con un toque).
- Un servicio solo puede tener **una** inspección final; se abre o se retoma sin duplicar nada.
- Cada toma pasa por la misma verificación de calidad de la inspección inicial y el conductor **confirma que se ve clara** (con los mismos avisos de calidad).
- Si un ángulo no se puede fotografiar, el conductor registra una **excepción** con un motivo de una lista cerrada.
- Al **cerrar**, la inspección queda fija e inmutable y el servicio puede pasar a `vehiculo_entregado`.
- La **administración** puede consultarla en solo lectura. El **cliente no la ve** (403).

## Qué NO hace

- **No usa IA.** No analiza las fotos ni genera reporte (esa comparación es de la HU19).
- **No lee kilometraje.** Quedó fuera de la HU18 por decisión de alcance (ver `nota-credilondon.md`).
- **No exige geovalla** (D19, riesgo aceptado, más abajo).
- **No tiene cola local sin conexión** (D18): sin conexión se consulta, pero no se cierra ni se registran excepciones.
- **No tiene pantalla de administración para el bypass** (instructivo más abajo).
- **No define el plazo de retención de las fotos** (pendiente legal).

## Flujo del conductor

1. **Tarjeta del servicio** (en camino de regreso): «Iniciar inspección final», luego «Continuar inspección final (n/total)» y «Revisar y cerrar inspección final». Al cerrarla, el sello «Inspección final completa».
2. **Lista de ángulos:** los 10 obligatorios más los opcionales que tengan foto inicial (un ángulo opcional sin foto inicial **no se exige**). Muestra el avance y el contador «Excepciones: n de 3».
3. **Captura:** cámara con la silueta, la foto inicial de guía («Sin foto inicial de este ángulo» si no hay) y, si hace falta, «No puedo tomar esta foto».
4. **Revisión:** «Se ve clara» o «Repetir foto» (con avisos de calidad: «Usar de todas formas»).
5. **Excepción:** elige uno de los **5 motivos** del servidor (sin texto libre): `espacio_insuficiente`, `acceso_bloqueado`, `condiciones_inseguras`, `iluminacion_insuficiente`, `falla_del_dispositivo`. Se puede **retirar** mientras la inspección siga en curso.
6. **Cierre:** «Cerrar inspección final», solo cuando todos los ángulos exigidos tienen foto o excepción.
7. **Entrega:** «Confirmar Entrega del Vehículo» se habilita solo con la final cerrada. Si la app **no puede comprobarlo** (sin conexión o error), queda **deshabilitado** con «No se pudo comprobar la inspección final» y «Reintentar» (falla cerrado).

## Excepciones y tope provisional

- Una excepción **activa** por ángulo; **nunca se borra**: al retirarla o al sustituirla por una foto pasa a `retirada` y queda el rastro.
- **Tope: 3 excepciones activas efectivas** por inspección (`LIMITES_EXCEPCIONES.maxActivas`, constante **provisional**, en un solo lugar del backend). «Efectiva» es la que está en un ángulo **sin** foto confirmada: si el conductor sustituye la excepción por una foto, deja de contar.
- Se aplica en tres puntos con el mismo criterio: la base (al registrar y de nuevo al cerrar), el backend (409 `TOPE_EXCEPCIONES`) y la vista (`excepcionesActivas`).
- Consecuencia: no se puede cerrar con todo en excepciones (con el tope inicial hacen falta al menos 7 fotos confirmadas de las 10 obligatorias). Si se necesitan más, la administración usa el bypass.

## Candado y bypass del administrador

**Candado hacia `vehiculo_entregado`**, en dos capas:

1. **Backend:** `PrecondicionInspeccionFinalCerrada` (solo para el rol `conductor`) → 409 «Falta cerrar la inspección final del vehículo».
2. **Base:** un bloque `ES425` (pista `inspeccion_final_no_cerrada`) dentro de `cambiar_estado_servicio`, tras el bloque `ES424` de HU15. **La matriz de HU09 no cambia** (86 filas).

**Bypass del administrador** (instructivo, **no hay pantalla**): el administrador conserva la transición `en_camino_regreso → vehiculo_entregado` **con un motivo de al menos 10 caracteres**, que queda en `historial_estados`. Se hace por la API con su sesión:

```
POST /servicios/<id>/transicion
Authorization: Bearer <token del administrador>
{ "estadoEsperado": "en_camino_regreso", "estadoDestino": "vehiculo_entregado", "motivo": "<10 o más caracteres: por qué se entrega sin final>" }
```

Sin motivo, o con uno corto, responde 400. Es la salida legítima cuando no se puede cerrar la final (teléfono dañado, tope superado…). El servicio llega entonces a `vehiculo_entregado` **sin inspección final cerrada** (D20).

## Para la HU19: la consulta del comparativo

`public.hu18_comparativo_final(p_servicio_id uuid, p_angulos text[])` devuelve **una fila por ángulo** (`servicio_id, angulo, foto_inicial_id, foto_final_id, excepcion_motivo, resultado`) con `resultado` en:

| Resultado | Cuándo |
|---|---|
| `comparable` | Hay foto inicial y foto final del ángulo. |
| `no_comparable` | Hay una excepción activa en ese ángulo (se ve el `excepcion_motivo`). |
| `sin_base_inicial` | El ángulo no tiene foto inicial (o el servicio no tuvo inspección inicial cerrada). |

**Sin inspección final cerrada la función no devuelve filas** (por ejemplo, tras el bypass del administrador): la HU19 debe tratarlo como **«sin comparación»** sin fallar (D20). Es solo para el backend (`service_role`).

## Privacidad y retención

- Bucket **privado**; solo JPEG, sin EXIF ni GPS; URL firmada de **180 s**; nombres sin placa ni ángulo. Las fotos finales siguen la misma política que las iniciales (D13).
- La foto inicial de guía se entrega solo al **conductor asignado**, por un endpoint ligado a la inspección final. La URL no se guarda ni se registra.
- Las excepciones no llevan texto libre (sin datos personales). `anonimizar_cuenta` **no cambia**: poner en NULL dos columnas de texto de `inspecciones` no se bloquea gracias a la excepción acotada del trigger de D21.
- **Pendiente (legal):** el **plazo de retención** de las fotos queda fuera de la HU18. Debe definirlo la parte legal.

## Riesgo aceptado (D19) y cómo se mitiga

No hay geovalla: basta el estado `en_camino_regreso` para capturar. El conductor podría tomar las fotos **antes de llegar** al sitio. **Mitigación:** la administración puede ver, por servicio, la hora de entrada a `en_camino_regreso`, la de cierre de la final y su diferencia (solo lectura, vía API de administrador o SQL). **Criterio:** el tiempo va de la **última entrada a `en_camino_regreso` anterior o igual al cierre** hasta el cierre; si el administrador devuelve el servicio a ese estado después de cerrar, esa entrada tardía no cuenta (lo mismo hace el campo `hitos` de la vista del administrador). La consulta de tiempo está en [`consultas/01-telemetria.sql`](consultas/01-telemetria.sql) (sección 2); la sección 1 cuenta las excepciones por inspección. No es una métrica en vivo: el repo no tiene sistema de métricas.

## Hallazgo y corrección: FK `lavaderos.usuario_id` (HU33)

Al probar la eliminación de cuentas con una final cerrada (condición D21), `iniciar_eliminacion` respondía `ESQUEMA_NO_LISTO`. La causa **no era de la HU18**: una FK `lavaderos.usuario_id → auth.users` (`ON DELETE NO ACTION`), creada después de la migración 2 de HU33, hacía que `fk_que_bloquean_auth()` devolviera `["lavaderos.usuario_id"]`. Mientras existiera, **ninguna cuenta podía eliminarse** en la base compartida.

Con la autorización de la dueña de HU33 se quitó esa FK (la columna queda como `uuid`, con sus datos intactos) en un commit propio: `supabase/migrations/20261021000150_hu33_c_quitar_fk_lavaderos.sql`, ejecutada el 2026-10-21; `npm run test:hu33` sigue en 107/107. Detalle en [`resultado-migracion-hu33-lavaderos.md`](resultado-migracion-hu33-lavaderos.md) y aviso 8 de [`avisos-equipo.md`](avisos-equipo.md).

## Qué se agregó

| Capa | Qué |
|---|---|
| Base | Tabla `inspeccion_excepciones`; funciones `hu18_registrar_excepcion`, `hu18_retirar_excepcion`, `hu18_cerrar_inspeccion_final`, `hu18_comparativo_final`; triggers (entre ellos `hu18_inspeccion_final_antes_update`, D21); bloque `ES425`. Migraciones A, B y C en `supabase/migrations/2026102100*` (+ la de HU33). |
| Backend | `InspeccionesModule`: 10 rutas bajo `servicios/:id/inspeccion-final`; la inspección inicial se parametriza por tipo con valores por defecto idénticos; la precondición del candado en `servicios`. |
| App | Pantalla `inspeccion-final/[servicioId]`; guía de la foto inicial; selector de excepción; lista y resumen de la final; tarjeta del conductor y botón de entrega. |
| Pruebas | Unitarias de backend y app; `prueba-ejecutable.sql` (56 claves); `npm run test:hu18` (integración); [`pruebas-manuales.md`](pruebas-manuales.md). |

## Cómo verificar

| Qué | Cómo | Esperado |
|---|---|---|
| Backend | `npm run build` y las pruebas en `backend/` (`vitest run`, `tsc --noEmit`, `oxlint src/ test/`) | Todo en verde, sin errores nuevos |
| App | En `frontend/`: `tsc --noEmit`, `vitest run`, `expo lint` | Todo en verde, lint en 0 |
| Base | `sql/A-verificar.sql`, `sql/B-verificar.sql`, `sql/C-verificar.sql` (solo lectura) | `todo_ok = true` |
| Base | `sql/prueba-ejecutable.sql` (se revierte sola) | `ok = true`, 56 claves, sin faltantes ni fallos |
| Integración | `npm run test:hu18 -- --prueba-en-seco`, luego `-- --confirmo --con-eliminacion` ([`guia-integracion.md`](guia-integracion.md)) | 27/27 en seco; completa 54/54 con `C` aplicada |
| Manual | [`pruebas-manuales.md`](pruebas-manuales.md) (M-01 a M-22, iPhone y Android) | Tabla de resultados (T40, de Sofía) |
| Resultados ya obtenidos | [`resultado-migracion-B.md`](resultado-migracion-B.md), [`resultado-migracion-C.md`](resultado-migracion-C.md), [`resultado-integracion.md`](resultado-integracion.md) | — |

## Documentos de la HU

[`requirements.md`](requirements.md) (D1–D21, RH18-xx, CA-xx) · [`design.md`](design.md) · [`tasks.md`](tasks.md) · [`diagnostico.md`](diagnostico.md) · [`avisos-equipo.md`](avisos-equipo.md) · [`nota-credilondon.md`](nota-credilondon.md) · `sql/` y `consultas/`.
