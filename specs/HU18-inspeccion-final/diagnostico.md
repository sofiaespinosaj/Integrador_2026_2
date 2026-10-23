# HU18 — Diagnóstico (Fase 0)

> Nota (2026-10-21): fotografía del repo ANTES de crear la rama `feature/HU18-fotos-finales` (ya creada desde develop `3e1c87b`). Spec principal: [requirements.md](requirements.md).

Fecha: 2026-10-21. Solo lectura del repo: no se tocó código, base de datos, specs ni migraciones, y no se corrió build. **No se consultó la BD compartida**: no se sabe qué migraciones están ejecutadas allí (los encabezados dicen «NO EJECUTADA — la ejecuta Sofía»).

HU18 (versión ajustada por el equipo): «Como conductor, quiero tomar las fotografías finales del vehículo desde los mismos ángulos de la inspección inicial, para poder comparar cómo se entregó el vehículo y cómo quedó después del lavado.»

- Captura guiada que replica las tomas de la inspección inicial.
- Verificación humana obligatoria: el conductor repite, reemplaza y confirma antes de cerrar el conjunto final.
- Comparación, porcentaje de coincidencia, nuevos daños y consulta del cliente antes de la firma: HU19. Validación del cliente y entrega: HU20.
- **Decisión del equipo: el kilometraje queda FUERA de la HU18** (en la inspección inicial no se registra, no hay base de comparación). Sin lectura de km, sin OCR de odómetro, sin validación de km. El tablero se replica como una toma más.

## 1. Estado de git

- Rama actual: `develop`. **No existe rama de HU18** (ni local ni remota). Pendiente crearla (p. ej. `feature/HU18-fotos-finales`).
- Último commit de develop: `3e1c87b` «Merge pull request #37 … HU17-customer-photowash» (2026-10-20).
- HU15 (#35), HU16 (#36) y HU17 (#37) integradas.
- Cambios sin commit previos: `.gitignore` y `tsconfig.json` modificados; `.agents/` y `skills-lock.json` sin seguimiento.
- No hay carpetas de specs de HU16 ni HU17 en `specs/`.

## 2. Estado de las dependencias

| Dependencia | Estado | Evidencia |
|---|---|---|
| HU13: modelo y captura de la inspección | ✅ | `inspecciones` e `inspeccion_fotos`, migraciones A–D; `backend/src/inspecciones/`; `frontend/src/features/inspeccion/`; `app/inspeccion/[servicioId].tsx` |
| HU13: soporte de inspección **final** | ⚠️ parcial | El enum `inspecciones.tipo` ya tiene `inicial\|final`, con `UNIQUE(servicio_id, tipo)`. El código está fijo a «inicial» (ver 2.a) |
| HU15: línea base inmutable | ✅ | Triggers HU13 y HU15 (ver 2.b) |
| HU15: infraestructura de IA | ✅ | Reutilizable para HU19, no para HU18 (ver 2.b) |
| HU16: llegada, lavado, evidencias | ✅ | `transicion-servicio.controller.ts`; no añadió estados |
| HU17: cliente ve evidencias y avisos | ✅ | `ListarEvidenciasClienteUseCase`, `SeccionAvanceLavado`, `NotificacionesLavadoContext` |
| Candado `lavado_terminado → en_camino_regreso` | ❌ | No existe |
| Kilometraje | ❌ | Sin código (ver 2.g) |

### 2.a HU13 — inspección inicial

Plantilla en `backend/src/inspecciones/domain/plantilla-angulos.ts`, `VERSION_PLANTILLA = 1`:

| Orden | id | Obligatorio | Orientación |
|---|---|---|---|
| 1 | `frontal` | sí | apaisada |
| 2 | `trasera` | sí | apaisada |
| 3 | `lateral_izquierdo` | sí | apaisada |
| 4 | `lateral_derecho` | sí | apaisada |
| 5 | `capo` | sí | apaisada |
| 6 | `rueda_delantera_izquierda` | sí | cualquiera |
| 7 | `rueda_delantera_derecha` | sí | cualquiera |
| 8 | `rueda_trasera_izquierda` | sí | cualquiera |
| 9 | `rueda_trasera_derecha` | sí | cualquiera |
| 10 | `tablero` | sí | apaisada |
| 11 | `asientos` | no | cualquiera |
| 12 | `baul` | no | cualquiera |
| 13 | `habitaculo` | no | apaisada |

10 obligatorias y 3 opcionales. Tablero y habitáculo existen; el tablero es una toma normal.

- **Almacenamiento**: bucket privado `inspecciones-fotos` (solo JPEG, 5 MB), ruta `{inspeccionId}/{uuid}.jpg`, sin placa ni ángulo en el nombre. Se sube la versión limpia (sin EXIF/GPS). Lectura por URL firmada de 180 s. Sin políticas de `storage.objects` para usuarios de la app.
- **Tomas**: estados `subida → confirmada | reemplazada | descartada`; hasta 8 intentos por ángulo (repetir crea fila nueva); subida idempotente por `claveToma`; 20 subidas/min por conductor. Funciones `hu13_registrar_toma` y `hu13_cerrar_inspeccion`.
- **Cierre**: exige las 10 obligatorias confirmadas; después inspección y fotos no cambian.
- **Calidad** (`umbrales-calidad.ts`): nitidez por teselas, exposición, resolución (advertencia 1280 px, falla dura 800 px), orientación por ángulo. Falla dura no guarda nada; las advertencias se aceptan de forma explícita. `UMBRALES_PROVISIONALES = true`.
- **Pantalla**: reutilizables `CapturaAngulo` (cámara, silueta, linterna), `RevisionToma`, `ListaAngulos`, `ResumenInspeccion`, `useSubirToma`, `subirConReintento`.
- **Fijo a «inicial» hoy**:
  - `supabase-inspecciones.repositorio.ts:113,123` usa `tipo: 'inicial'`.
  - `reglas-captura.ts:8`: `ESTADO_SERVICIO_CAPTURA = 'inspeccion_inicial'`.
  - Rutas `servicios/:id/inspeccion` solo del tipo inicial.
  - `accionesDeTarjeta` decide botones por estado del servicio.
  - Los triggers HU13 **no** distinguen tipo ni estado del servicio.

### 2.b HU15 — línea base e IA

- **Línea base inmutable**: inspección cerrada no cambia estado, cierre ni versión, y sus fotos tampoco. Reporte `aceptado` es terminal (H1502); solo se permite marcar «visto» una vez y poner en NULL el comentario (anonimización). Nadie borra fotos ni reportes, ni con la llave de servicio; solo la cascada de borrado de servicio.
- **Candado ES424**: dentro de `cambiar_estado_servicio` (md5 `665474b64b768d8cf14ca31db1d02ed2`), solo rol `conductor` hacia `en_camino_lavadero`. El admin lo salta con motivo (≥ 10 caracteres) y puede corregir estados entre los hitos 2 y 10. Capa duplicada en backend: `PrecondicionReporteAceptado`.
- **IA reutilizable para HU19**: puerto `DetectorDanos`, adaptador compatible con OpenAI, `configuracion-danos.ts` (`DANOS_IA_ACTIVA` + `VISION_BASE_URL/MODEL/API_KEY`, apagada por defecto), límites (6 llamadas, 40 000 tokens por servicio, 3 intentos, 60 s), lotes, validador de salida, saneador de texto, celdas 3×3, procesador asíncrono con reclamo/lease, trazabilidad (proveedor, modelo, versión de prompt, hash).
- **No aplica**: el prompt `danos-v4` detecta daños en un solo conjunto, no compara (HU19 necesita uno nuevo); las tablas `reportes_estado_inicial` y `reporte_hallazgos` son del reporte inicial.
- **Para HU18 no hace falta nada de esto.**

### 2.c Máquina de estados (HU09, HU16, HU17)

- HU16 y HU17 **no añadieron estados**. Enum de 12 valores (guarda de la migración HU09-2 y `matriz-transiciones.ts`).
- 10 hitos, en orden: `solicitado`, `conductor_asignado`, `en_camino_recogida`, `inspeccion_inicial`, `en_camino_lavadero`, `en_lavadero`, `lavado_en_proceso`, `lavado_terminado`, `en_camino_regreso`, `vehiculo_entregado`; luego `servicio_finalizado` y `cancelado`.
- **Quién transiciona**: conductor asignado, de a un paso del hito 2 al 10; admin asigna (1→2), finaliza (10→11), cancela desde 1–3 y corrige entre 2–10 con motivo; `sistema` solo finaliza.
- **Estado al llegar a las fotos finales**: `lavado_terminado`, vía `POST /servicios/:id/finalizar-lavado`.
- **Candado hacia `en_camino_regreso`**: no existe. La app muestra «Iniciar Ruta de Regreso» desde `lavado_terminado`. El único registrado en `PRECONDICIONES_TRANSICION` es el del reporte aceptado.
- **HU17**: publica las evidencias con `publicado=true` (`GET /servicios/:id/evidencias`, URL firmada). Los avisos al cliente son locales (la app deduce el cambio de estado y guarda en SecureStore), no del servidor.
- **No confundir con HU18**:
  - `finalizar-lavado` exige **una** foto «vehículo terminado» en `evidencias_lavado` (otro bucket, admite video y 50 MB, el cliente la ve).
  - El aviso HU17 de `lavado_terminado` dice «Revisa las fotografías finales del resultado»: choca con el nombre de las fotos de HU18.

### 2.d GPS (HU11/HU12)

- Backend: rastreo permitido hasta `en_camino_regreso` (`ESTADOS_RASTREO_PERMITIDO`); existe chequeo de desvío de corredor para ese estado; el cliente ve el mapa en `MapaSeguimientoCliente`.
- **Sin verificar**: si la app del conductor emite posiciones de forma continua en ese tramo (solo vi un punto registrado al cambiar de hito). Es tema de HU20.

### 2.e Timestamps (HU09)

El trigger `registrar_cambio_estado` inserta en `historial_estados` en cada cambio: `clock_timestamp()`, actor, rol y motivo. La app no escribe ahí; el admin solo lee.

### 2.f Notificaciones

- **Servidor (HU15)**: tabla `notificaciones` con Realtime y RLS por usuario. El CHECK de `tipo` admite solo `reporte_enviado`, `reporte_no_aceptado`, `reporte_aceptado`; un tipo nuevo exige migración.
- **Cliente (HU17)**: avisos locales solo para `lavado_en_proceso` y `lavado_terminado`.
- No hay push real (sin `expo-notifications`). Los recordatorios de `reporte-inicial/recordatorio.ts` son del lado de la app.

### 2.g Kilometraje — «fuera de alcance por decisión del equipo»

- Sin código de OCR ni de lectura de km.
- `kilometraje_reportado` aparece como campo de `servicios` en fixtures de pruebas e2e y en un comentario de la migración HU09.
- Los comentarios de las migraciones HU13 mencionan columnas de IA, km y aceptación en `inspecciones` («de HU14/15/19»); no se vieron sus nombres exactos.
- El texto legal lista «kilometraje» entre los datos de inspecciones.
- **La fila HU18 de `docs/backlog/product-backlog.md` sigue pidiendo «lectura del kilometraje final» y que «la IA elabore el reporte»**: desactualizada frente a la versión del equipo.

## 3. Huecos y decisiones

### Dónde encaja HU18

- Sin estado nuevo: se reutiliza `lavado_terminado` y se crea una inspección `tipo='final'` (el enum ya existe).
- **Candado nuevo**: el conductor no pasa de `lavado_terminado` a `en_camino_regreso` sin la inspección final cerrada. Mismo patrón que HU15: precondición en backend más bloque en `cambiar_estado_servicio` con código nuevo (p. ej. ES425). Vuelve a modificar una función compartida de HU09 (avisar a HU09/HU15).
- Alternativa: capturar al llegar a `en_camino_regreso` y poner el candado hacia `vehiculo_entregado`.

### Frontera HU18 / HU19

- **HU18 deja**: inspección final cerrada con tomas confirmadas por el conductor, más las excepciones registradas.
- El emparejamiento se deriva uniendo por `(servicio, angulo)` las tomas vigentes confirmadas de la inspección inicial y de la final; no requiere tabla nueva.
- **HU19**: comparación, porcentaje de coincidencia, nuevos daños, prompt nuevo, vista del cliente. **HU20**: validación del cliente y entrega.

### Ángulo inicial que no se puede repetir

- Los 10 obligatorios siempre tienen foto inicial (el cierre lo exige). Solo `asientos`, `baul` y `habitaculo` pueden no tener base.
- Hoy no existe forma de registrar una excepción: haría falta tabla o columna nueva, con motivo de lista cerrada y texto libre opcional (el texto libre entra al alcance de privacidad y anonimización).

### Calidad de las tomas finales

- El mismo validador sirve sin cambios (incluida la orientación por ángulo). No hace falta IA propia: calidad más verificación humana cubren el alcance.
- Confirmar / repetir / reemplazar ya está hecho. Falta decidir si el cierre exige los 10 obligatorios o solo los que tienen base inicial.
- Revisión de contenido «¿es un vehículo?» opcional, apagada por defecto (`VISION_ACTIVA`, HU13).

### Guía al repetir una toma

Hoy solo existe la silueta genérica. **No existe** mostrar ni superponer la foto inicial. Existe un endpoint de URL firmada para el conductor, pero atado a la inspección inicial de `servicios/:id/inspeccion`; habría que exponer las fotos iniciales por ángulo a la inspección final.

### Privacidad

- EXIF/GPS ya se eliminan.
- Una foto puede mostrar placa, personas o pertenencias (sobre todo interior y tablero). El prompt de HU15 ignora placas, pero no hay desenfoque ni detección de personas.
- **Retención**: el módulo `retencion` solo borra biométricos (HU32). Las fotos de inspección no tienen purga; en la política de datos «Inspecciones, evidencias y chat» tiene `[PLAZO]` sin definir.
- `DANOS_IA_ACTIVA` apagada por defecto: HU18 no depende de ella, HU19 sí.

## 4. Propuesta de alcance

| | Dentro de HU18 | Fuera |
|---|---|---|
| Datos | Inspección `final`, reutilizando la plantilla v1 | Kilometraje, OCR, porcentaje de coincidencia |
| Captura | Tomas guiadas por ángulo, calidad, repetir, reemplazar, confirmar | Detección de nuevos daños (HU19) |
| Verificación | Revisión humana del conjunto antes de cerrar | Vista del cliente antes de la firma (HU19) |
| Estado | Candado `lavado_terminado → en_camino_regreso` | Validación del cliente y entrega (HU20) |
| Excepciones | Registro de ángulos sin base | |
| Guía | Foto inicial como referencia al repetir (si se aprueba) | |
| Aviso | El que se acuerde en la pregunta 8 | |

## 5. Preguntas abiertas

1. ¿Se crea `feature/HU18-fotos-finales` desde develop?
2. ¿Dónde se toman las fotos finales? **(A)** En `lavado_terminado`, en el lavadero, con candado hacia `en_camino_regreso` (recomendada, por «cómo quedó después del lavado»). **(B)** Al llegar a `en_camino_regreso`, con candado hacia `vehiculo_entregado`; capta daños del traslado.
3. ¿Se acepta tocar de nuevo `cambiar_estado_servicio` (código nuevo, p. ej. ES425) y avisar a HU09/HU15, o solo precondición en backend? Esta última es «no atómica» según el propio código.
4. ¿Se muestra la foto inicial como guía al repetir? ¿Al lado o superpuesta con transparencia?
5. ¿La inspección final exige los 10 obligatorios, o solo los que tienen foto inicial?
6. Motivos de excepción para ángulos sin base o no repetibles: ¿lista cerrada? ¿texto libre? (si hay texto libre, entra en la anonimización).
7. Si el conductor deja un obligatorio sin repetir, ¿puede cerrar con excepción registrada, o solo el admin con motivo?
8. ¿Aviso al cliente en HU18? El actual «¡Lavado completado!… Revisa las fotografías finales» ya promete algo. ¿Se ajusta el texto o se pospone todo aviso a HU19?
9. ¿Qué pasa en HU19 si `DANOS_IA_ACTIVA` sigue apagada: comparación manual o sin comparación? Afecta el dato que HU18 deja listo.
10. ¿Se define ahora el plazo de retención de las fotos de inspección, o queda como pendiente legal fuera de HU18?
11. ¿Se actualiza la fila HU18 del backlog para quitar el km y «la IA elabora el reporte»?
12. ¿La inspección final se muestra al admin en solo lectura, como la inicial?

## 6. Borrador del índice de `requirements.md` (solo títulos)

1. Contexto y alcance
2. Decisiones del equipo (km fuera de alcance, verificación humana obligatoria)
3. Frontera con HU13, HU15, HU16, HU17, HU19 y HU20
4. Inspección final: modelo y estados de las tomas
5. Plantilla de ángulos y emparejamiento con la inspección inicial
6. Captura guiada y guía con la foto inicial
7. Calidad de imagen
8. Verificación humana y cierre de la inspección final
9. Excepciones: ángulos sin base o no repetibles
10. Máquina de estados y candado hacia `en_camino_regreso`
11. Permisos y accesos por rol
12. Notificaciones
13. Privacidad, almacenamiento y retención
14. Dato que queda listo para HU19
15. Errores y mensajes
16. Requisitos no funcionales: rendimiento, concurrencia y límites
17. Fuera de alcance
18. Criterios de aceptación
19. Preguntas abiertas y riesgos
