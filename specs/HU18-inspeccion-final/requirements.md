# HU18 — Requisitos (Fase 1)

**HU18 (versión ajustada por el equipo, Must Have):** como conductor, quiero tomar las fotografías finales del vehículo desde los mismos ángulos de la inspección inicial, para poder comparar cómo se entregó el vehículo y cómo quedó después del lavado.

**Versión:** 3 (2026-10-21)

### Registro de cambios

| Versión | Cambios |
|---|---|
| 1 | Primera versión: índice de 19 secciones, decisiones D1–D14, 29 criterios de aceptación. |
| 2 | Aprobada con ajustes. (a) Motivos de excepción: se quita `elemento_inexistente` y se añade `iluminacion_insuficiente` (sección 9). (b) **D15** tope de 3 excepciones activas (RH18-47 a RH18-49, CA-30 a CA-32). (c) **D16** excepciones que no se borran, con estado `activa`\|`retirada` (RH18-41, RH18-43, CA-33, CA-34). (d) **D17** a **D20** (sin inicial, sin conexión, sin geovalla con riesgo aceptado, bypass del admin y HU19). (e) Preguntas resueltas movidas a una tabla; las cuestiones de HU20 en otra. Corrección de la tabla de la sección 11 (foto inicial para el admin). Diagnóstico unificado en esta carpeta: [diagnostico.md](diagnostico.md). Nuevos requisitos RH18-07, RH18-59, RH18-73, RH18-74, RH18-89 y criterios CA-30 a CA-39. |
| 3 | Derivada de `design.md` v2. **D21** (inmutabilidad total de la final cerrada con una excepción acotada para `anonimizar_cuenta`; RH18-67, RH18-68, CA-40, CA-41). RH18-48 reescrito: el tope cuenta solo excepciones activas **efectivas** (de ángulos sin toma confirmada), con el mismo criterio en SQL de registro, SQL de cierre, respuesta temprana y vista; CA-30, CA-31 y CA-34 ajustados. RH18-56 y CA-22/CA-26: el botón de entrega **falla cerrado** si no se puede comprobar la inspección final («No se pudo comprobar la inspección final»). RH18-62 y RH18-52 sin cambio de fondo. La migración C ya no falla por servicios en `en_camino_regreso`: la compuerta es la consulta previa de solo lectura (RH18-59, RNF-01). Fila HU33 en la frontera (sección 3). |
**Estado:** v3, derivada de la aprobación de `design.md` con ajustes; pendiente de tu aprobación final. Basado en [diagnostico.md](diagnostico.md) (2026-10-21), en [design.md](design.md) v2 y en las decisiones D1–D21 de la sección 2. Notación: EARS («el sistema …») y criterios Dado/Cuando/Entonces con forma de verificación. La columna **Estado** dice si ya existe: **Hecho**, **Parcial** o **Falta**. La columna **Decisión** traza cada requisito a una decisión D#. Los identificadores `RH18-xx` no chocan con `RF-xx` (HU13) ni `RH15-xx` (HU15).

## 1. Contexto y alcance

1. Esta HU permite al conductor tomar, revisar y cerrar la **inspección final** del vehículo (tabla `inspecciones`, `tipo='final'`) desde los mismos ángulos que la inspección inicial, con **verificación humana obligatoria**.
2. **No usa IA.** Basta la validación de calidad de imagen de HU13 más la revisión del conductor.
3. **No hay kilometraje**: en la inspección inicial no se registra, así que no hay base de comparación.
4. **Dentro de alcance:** captura guiada de la inspección final; foto inicial del mismo ángulo como guía al lado de la cámara; excepciones con motivo de lista cerrada; cierre de la inspección final; candado ES425 hacia `vehiculo_entregado`; vista de solo lectura para el admin; corrección del texto del aviso de HU17; actualización documental del backlog.
5. **Fuera de alcance:** ver sección 17.
6. **Supuestos de modelo:** se reutilizan `inspecciones` e `inspeccion_fotos` (HU13) sin cambiar su esquema; las excepciones necesitan una tabla nueva (se define en `design.md`); el emparejamiento inicial↔final no tiene tabla propia (D12).
7. **Hallazgos del diagnóstico que condicionan esta spec:** el código de HU13 está fijo a `tipo='inicial'` y a `inspeccion_inicial` (`supabase-inspecciones.repositorio.ts:113,123`, `reglas-captura.ts:8`); los triggers de HU13 no distinguen tipo ni estado del servicio; `ES425` no figura en el repo (los SQLSTATE `ES` en uso son 400, 404, 409, 422, 423, 424 y 500).

## 2. Decisiones del equipo

| ID | Decisión | Justificación |
|---|---|---|
| **D1** | Alcance: captura guiada de la inspección **final** con verificación humana obligatoria del conductor. El kilometraje queda fuera. Sin OCR ni lectura de km; no se toca nada de HU14. | La inspección inicial no registra km: no hay base de comparación. La verificación humana viene del backlog de la HU. |
| **D2** | Comparación, porcentaje de coincidencia, detección de nuevos daños y vista del cliente antes de la firma son de **HU19**. Validación del cliente y entrega son de **HU20**. HU18 **no usa IA**: basta la calidad de HU13 más la revisión humana. | Evita gastar proveedor y datos personales donde no aporta; deja la IA acotada a HU19. |
| **D3** | Momento de captura: al llegar el conductor al sitio de entrega, con el servicio en `en_camino_regreso`. Se registra una inspección `tipo='final'` (el enum ya existe; `UNIQUE(servicio_id, tipo)`), reutilizando la plantilla v1. **No se crea ningún estado nuevo.** *(Si el equipo cambiara a la opción A, la captura sería en `lavado_terminado` y el candado iría hacia `en_camino_regreso`.)* | Capta el estado en el que se entrega el vehículo, incluido lo ocurrido en el traslado. |
| **D4** | Candado: el conductor no pasa de `en_camino_regreso` a `vehiculo_entregado` sin la inspección final **cerrada**. Dos capas, como el ES424: precondición en el backend y bloque atómico en `cambiar_estado_servicio` con código nuevo **ES425**. El admin lo salta con motivo (≥ 10 caracteres). | Mismo patrón ya probado en HU15; la capa de base cierra la carrera que la precondición del backend no cubre. |
| **D5** | Cierre: se exigen las 10 obligatorias y las opcionales (`asientos`, `baul`, `habitaculo`) que tengan foto inicial confirmada. Cualquier ángulo exigido admite una excepción registrada en vez de foto. | Solo se puede comparar lo que se fotografió al inicio; lo no comparable no debe bloquear al conductor. |
| **D6** | Excepciones con motivo de **lista cerrada**, sin texto libre. Se guardan con ángulo, motivo, actor y timestamp. Las ven el admin y el cliente, y HU19 las trata como «no comparable». El conductor puede cerrar con excepciones sin aprobación del admin. Se registra el número de excepciones por inspección en un log (sin datos personales) y se consulta con SQL; el repo no tiene sistema de métricas. Tope: D15. Estados y retiro: D16. Visibilidad (confirmada): el cliente las ve solo en la vista de HU19; en HU18 recibe 403. Lista de motivos: sección 9. | Sin texto libre no hay datos personales nuevos ni que anonimizar; el registro deja evidencia de qué no se pudo comparar. |
| **D7** | Guía al repetir: la foto inicial del mismo ángulo se muestra **al lado** de la cámara (miniatura ampliable), por URL firmada corta, solo al conductor asignado, desde un endpoint ligado a la inspección final. La superposición con transparencia queda fuera. | Ayuda a replicar el encuadre sin complejidad de superposición. |
| **D8** | No se crea notificación de servidor nueva. Solo se corrige el texto de HU17 del aviso de `lavado_terminado`: «Revisa las fotografías finales…» pasa a «Revisa la evidencia del lavado». Los avisos del reporte final son de HU19. | El texto actual choca con el nombre de las fotos de HU18 y promete algo que HU17 no entrega. |
| **D9** | Vista admin: la inspección final es de **solo lectura**, igual que la inicial. | Coherencia con HU13; el admin no escribe evidencia. |
| **D10** | Terminología fija en spec y UI: «**evidencias del lavado**» (HU16/17, tabla `evidencias_lavado`) es distinta de «**inspección final / fotos finales**» (HU18, tabla `inspecciones`). La foto «vehículo terminado» que exige `finalizar-lavado` **no** es parte de la inspección final. | Evita confundir al conductor, al cliente y al equipo. |
| **D11** | Inmutabilidad: la inspección final cerrada no se modifica, ni sus fotos ni sus excepciones. Se borra solo por la cascada de borrado del servicio, como HU13/HU15. Los triggers de HU13 hoy no distinguen tipo ni estado del servicio: se define qué cambia (si algo) y se exigen pruebas de no regresión sobre lo inicial. | Es evidencia para disputas. |
| **D12** | El dato que HU18 deja listo para HU19 es la inspección final cerrada con sus tomas vigentes confirmadas y sus excepciones. El emparejamiento se deriva por `(servicio, ángulo)` uniendo inicial y final, **sin tabla nueva**. | Evita duplicar datos y que diverjan. |
| **D13** | Privacidad: bucket privado, solo JPEG, sin EXIF/GPS, URL firmada de 180 s, sin nombre con placa ni ángulo. El plazo de retención queda fuera de HU18 y se lista como pendiente legal. Las fotos finales siguen la misma política que las iniciales. | Coherencia con HU13; el plazo es decisión legal. |
| **D14** | Actualizar la fila HU18 de `docs/backlog/product-backlog.md` (quitar «lectura del kilometraje final» y «la IA elabora el reporte») es una **tarea documental de esta HU**. El cambio debe comunicarse a Credilondon y a la profesora. | El backlog hoy contradice la versión ajustada. |
| **D15** | **Tope:** máximo **3 excepciones activas** por inspección final. Es una constante **provisional**, marcada como tal igual que `UMBRALES_PROVISIONALES`, en un solo lugar del backend. Se aplica en la base al registrar la excepción, de nuevo dentro del cierre atómico, y también en el backend. Superado el tope: 409 con mensaje claro. Si el conductor necesita más, el admin usa el bypass con motivo de D4; **no se crea endpoint nuevo**. Consecuencia: una final no puede cerrar con todo en excepciones (hay 10 obligatorias; con tope 3 hacen falta al menos 7 fotos confirmadas). | Evita que las excepciones sustituyan a las fotos; el número es una primera estimación, por eso es provisional y se puede ajustar sin cambiar el diseño. Reutiliza el bypass que ya existe. |
| **D16** | **Excepciones retiradas:** las excepciones **no se borran nunca**. Tienen estado `activa`\|`retirada`, con `retirada_at` y actor del retiro. Índice único parcial por (inspección, ángulo) solo para las activas. Retirar o sustituir solo es posible con la inspección en curso. | Conserva el rastro de lo que el conductor intentó justificar y permite repetir el ángulo; es coherente con la inmutabilidad de D11. |
| **D17** | Se exigen **siempre las 10 obligatorias**, exista o no inspección inicial cerrada. Sin inicial: sin miniatura guía y todo ángulo queda `sin_base_inicial` en la vista de la sección 14. | No dejar a los servicios antiguos sin evidencia final y no bloquear la entrega por un dato que HU18 no controla; HU19 decide qué hacer con «sin base». |
| **D18** | **Sin conexión** la inspección se puede consultar pero **no cerrar ni registrar excepciones**. No hay cola local. La subida de tomas sigue con `subirConReintento`. | Cerrar y justificar son decisiones que deben quedar confirmadas por el servidor; una cola local añadiría estados difíciles de auditar. |
| **D19** | **Sin geovalla:** basta el estado `en_camino_regreso` para capturar. **Riesgo aceptado y documentado:** el conductor podría tomar las fotos antes de llegar al sitio. Mitigación: el tiempo entre la entrada a `en_camino_regreso` (`historial_estados`) y `cerrada_at` de la final queda consultable para el admin. | No existe un estado de llegada en el regreso y el único geofence (50 m) es del lavadero; la mitigación deja evidencia sin bloquear al conductor. |
| **D20** | Si el admin salta el candado (D4), el servicio llega a `vehiculo_entregado` sin inspección final cerrada: la vista de la sección 14 **no devuelve nada** y **HU19 debe tratar ese caso como «sin comparación», sin fallar**. | El bypass es una salida legítima; HU19 no puede asumir que siempre hay final. |
| **D21** | **Inmutabilidad total de la final cerrada:** un trigger propio `hu18_inspeccion_final_antes_update` bloquea cualquier cambio de la fila de una inspección final cerrada, con **una única excepción acotada** para la anonimización de cuentas (HU33): poner en NULL `correcciones_cliente` y/o `observaciones_conductor`, sin tocar nada más (o no cambiar ningún valor). No se modifica ningún objeto de HU13 ni de HU33. Se verificó en el código (`design.md` §2.6) que esa es la **única** ruta legítima que actualiza una inspección cerrada. | D11 exige inmutabilidad y HU13 solo protege sus propias columnas (deja editables las de IA, km y aceptación). `anonimizar_cuenta` actualiza esas dos columnas en todas las inspecciones del servicio sin filtrar por tipo ni estado, así que una regla general la rompería y la eliminación de una cuenta con un servicio entregado fallaría. |
## 3. Frontera con otras HU

| HU | Qué aporta a HU18 | Qué NO se toca |
|---|---|---|
| **HU13** | Esquema `inspecciones` / `inspeccion_fotos`, plantilla v1, `hu13_registrar_toma`, `hu13_cerrar_inspeccion`, validador de calidad, bucket `inspecciones-fotos`, componentes de captura y revisión. | La inspección **inicial**: comportamiento, rutas, tablas y pruebas. Los cambios a código compartido se limitan a parametrizar por tipo, sin alterar lo inicial (RH18-60). |
| **HU15** | Patrón del candado (precondición + bloque en `cambiar_estado_servicio` + ES424) y de la inmutabilidad. | Reporte inicial, tablas `reportes_estado_inicial` / `reporte_hallazgos`, ES424, infraestructura de IA y `DANOS_IA_ACTIVA`. |
| **HU16** | Estados `en_lavadero` … `lavado_terminado`; bucket `evidencias_lavado`. | Evidencias del lavado, `finalizar-lavado` y su foto «vehículo terminado». |
| **HU17** | Visor y avisos locales del cliente. | Todo, salvo el texto del aviso de `lavado_terminado` (D8). |
| **HU19** | Recibe la inspección final cerrada, sus tomas vigentes y sus excepciones (D12). | Comparación, porcentaje, nuevos daños, prompt nuevo, vista y avisos del cliente. |
| **HU20** | Recibe un servicio que solo llega a `vehiculo_entregado` con la inspección final cerrada. | Validación del cliente, firma, entrega, GPS del regreso, `servicio_finalizado`. |
| **HU09** | Matriz y motor de transiciones. | La matriz `transiciones_estado`. Sí cambia `cambiar_estado_servicio` (un bloque, D4). |
| **HU33** | `anonimizar_cuenta`, que pone en NULL `correcciones_cliente` y `observaciones_conductor` de las inspecciones de la cuenta. | `anonimizar_cuenta` no se modifica; el trigger de D21 la exceptúa de forma acotada. |

## 4. Modelo de la inspección final

| Concepto | Valor |
|---|---|
| Cabecera | Fila de `inspecciones` con `tipo='final'`; una por servicio (`UNIQUE(servicio_id, tipo)`). |
| Estados de la cabecera | `en_curso` → `cerrada` (los de HU13). |
| Tomas | `inspeccion_fotos` con los estados de HU13: `subida` → `confirmada` / `reemplazada` / `descartada`. |
| Excepciones | Tabla nueva (`design.md` §2): una **activa** por ángulo, motivo de lista cerrada (sección 9), estado `activa`\|`retirada` y nunca se borran (D15, D16). |
| Estado del servicio para capturar | `en_camino_regreso` (D3). |

## 5. Requisitos funcionales

Los requisitos se agrupan por tema; las secciones siguientes (6 a 14) completan el detalle. Cada fila lleva su decisión D#.

### 5.1 Apertura y modelo (secciones 4 y 5 del índice)

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-01 | **Cuando** el conductor asignado abra la inspección final de un servicio en `en_camino_regreso`, el sistema **creará o retomará** (idempotente) una inspección `tipo='final'` y devolverá el avance, sin duplicar tomas. | Falta | D3 |
| RH18-02 | El sistema **no creará ningún estado de servicio nuevo**; la captura solo se permite con el servicio en `en_camino_regreso`. | Falta | D3 |
| RH18-03 | Habrá **una sola inspección final por servicio**, garantizada por `UNIQUE(servicio_id, tipo)`. | Hecho (restricción existente) | D3 |
| RH18-04 | La inspección final usará la **plantilla v1** de ángulos sin cambiar su contenido ni su versión. El tablero se replica como una toma más. | Hecho (plantilla) / Falta (uso) | D1, D3 |
| RH18-05 | El sistema **no registrará ni leerá kilometraje**, no hará OCR y no tocará nada de HU14. Si existe algún campo de km, queda sin uso y **fuera de alcance por decisión del equipo**: existe `kilometraje_reportado` en `servicios` (fixtures de pruebas e2e y comentario de la migración HU09) y `kilometraje_ia` y `kilometraje_confirmado` en `inspecciones` (diagnóstico de HU13, §88; también `porcentaje_coincidencia`, de HU19). HU18 no los lee ni los escribe. El trigger de D21 los protege en una final cerrada igual que a las demás columnas. | Hecho (no existe código) | D1 |
| RH18-06 | Las rutas de la inspección final serán **propias y separadas** de las de la inicial (nombre exacto en `design.md`). El actor sale siempre del token. | Falta | D3, D7 |
| RH18-07 | El sistema **no exigirá geovalla** para capturar: basta el servicio en `en_camino_regreso`. Riesgo aceptado: las fotos podrían tomarse antes de llegar; ver mitigación en RH18-89. | Falta | D19 |

### 5.2 Captura y calidad

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-10 | El conductor podrá subir una toma por ángulo con las reglas de HU13: máximo 8 intentos por ángulo, idempotencia por `claveToma`, 20 subidas por minuto por conductor. | Parcial (HU13 tipo inicial) | D2 |
| RH18-11 | Cada toma pasa por la **misma validación de calidad** de HU13 (nitidez, exposición, resolución, orientación por ángulo). Una falla dura no guarda nada; los avisos se aceptan de forma explícita y quedan registrados. | Parcial | D2 |
| RH18-12 | El sistema **no llamará a ningún proveedor de IA** en la inspección final. La revisión de contenido «¿es un vehículo?» de HU13 solo aplica si ya está encendida por `VISION_ACTIVA`, sin cambio de comportamiento. | Parcial | D2 |
| RH18-13 | La foto subida será la **versión limpia** (sin EXIF/GPS), JPEG, con ruta opaca `{inspeccionId}/{uuid}.jpg` en el bucket `inspecciones-fotos`. | Parcial | D13 |
| RH18-14 | Repetir una toma crea una fila nueva y deja la anterior como `reemplazada` (HU13); una toma confirmada solo se reemplaza con otra toma. | Parcial | D11 |
| RH18-15 | La app **reutilizará** `CapturaAngulo`, `RevisionToma`, `ListaAngulos`, `ResumenInspeccion`, `useSubirToma` y `subirConReintento` con el menor cambio posible. | Parcial | D1, D3 |

### 5.3 Guía con la foto inicial

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-20 | **Al** capturar o repetir un ángulo de la final, la app mostrará **al lado** de la cámara la foto inicial del mismo ángulo como **miniatura ampliable**. | Falta | D7 |
| RH18-21 | La foto inicial se entregará por **URL firmada de 180 s**, solo al **conductor asignado**, desde un endpoint **ligado a la inspección final** (no por la ruta de la inicial). | Falta | D7, D13 |
| RH18-22 | El endpoint devolverá solo la toma **vigente confirmada** de la inspección inicial para el ángulo pedido. Si no hay (ángulo sin foto inicial, o servicio sin inspección inicial cerrada), responderá `disponible: false` sin error de servidor y la app no muestra miniatura (D17). | Falta | D5, D7 |
| RH18-23 | La respuesta con la URL **no se guarda ni se registra** en logs. Un conductor no asignado, o un servicio ajeno o inexistente, recibe el mismo 404 sin ninguna URL; cliente y rol desconocido reciben 403. | Falta | D7, D13 |
| RH18-24 | La **superposición con transparencia** no se implementa. | — (fuera de alcance) | D7 |

### 5.4 Verificación humana y cierre

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-30 | El conductor **audita cada toma** antes de confirmarla: puede repetir, reemplazar o confirmar. Una toma solo cuenta para el cierre si está `confirmada`. | Parcial | D1, D2 |
| RH18-31 | Antes de cerrar, la app mostrará un **resumen del conjunto** (cada ángulo con su toma confirmada o su excepción) y el cierre exigirá una acción explícita del conductor. | Parcial (`ResumenInspeccion`) | D1 |
| RH18-32 | **Ángulos exigidos para cerrar:** los 10 obligatorios de la plantilla, más los opcionales (`asientos`, `baul`, `habitaculo`) que tengan toma inicial vigente confirmada. **Las 10 obligatorias se exigen siempre**, exista o no inspección inicial cerrada; sin inicial no hay opcionales exigidos. | Falta | D5, D17 |
| RH18-33 | Cada ángulo exigido se satisface con **una toma confirmada** o con **una excepción registrada**. Ninguno puede faltar. | Falta | D5, D6 |
| RH18-34 | Un ángulo opcional **sin** foto inicial confirmada **no se exige** y no admite excepción (no hay nada que comparar). Si el conductor igualmente lo fotografía, la toma se guarda pero no se exige ni se empareja. | Falta | D5 |
| RH18-35 | El cierre será **atómico**: el sistema comprobará toma confirmada o excepción para cada ángulo exigido **dentro de la misma transacción** que cierra la inspección, con la inspección bloqueada. Descarta las tomas pendientes (`subida`). Repetir el cierre sobre una inspección cerrada es idempotente. | Falta | D5, D11 |
| RH18-36 | Quién cierra y la hora de cierre los fija el servidor (token y reloj de la base); la app no usa el reloj del teléfono. | Parcial | D11 |
| RH18-37 | Al cerrar, el sistema **registrará un log sin datos personales** con el código de evento y el **número de excepciones** de esa inspección. | Falta | D6 |

### 5.5 Excepciones

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-40 | Para un ángulo exigido, el conductor podrá **registrar una excepción en vez de una foto**, eligiendo un motivo de la **lista cerrada** de la sección 9. No hay texto libre. | Falta | D5, D6 |
| RH18-41 | Cada excepción guarda **ángulo, motivo, actor (token) y timestamp del servidor**. Una excepción **activa** por ángulo e inspección (índice único parcial). Estado `activa`\|`retirada`; al retirarla se guardan `retirada_at` (servidor) y el actor del retiro. **Nunca se borra** una excepción. | Falta | D6, D16 |
| RH18-42 | Un motivo fuera de la lista se **rechaza** con 400; el sistema no acepta texto libre en ningún campo de la excepción. | Falta | D6 |
| RH18-43 | **Mientras** la inspección esté en curso, el conductor podrá **retirar** una excepción activa (pasa a `retirada`, con `retirada_at` y actor) o **sustituirla por una toma**: si el ángulo queda con una toma confirmada, el cierre marca la excepción como `retirada` (actor = quien cierra) y deja de contar. Registrar una excepción en un ángulo que ya tiene toma confirmada se rechaza (409). Con la inspección **cerrada**, registrar o retirar falla. | Falta | D6, D11, D16 |
| RH18-44 | El conductor **cierra con excepciones sin aprobación del admin**. | Falta | D6 |
| RH18-45 | HU19 debe tratar los ángulos con excepción como **«no comparable»**. HU18 deja el dato listo y no calcula nada. | Falta | D6, D12 |
| RH18-46 | **Visibilidad:** las ve el admin (solo lectura). El cliente las ve únicamente a través de la vista de HU19; **en HU18 el cliente no ve nada de la inspección final** (CA-14). (Confirmado por el equipo.) | Falta | D6, D9 |
| RH18-47 | El tope de excepciones activas por inspección final es una **constante provisional** (valor inicial **3**), marcada como provisional igual que `UMBRALES_PROVISIONALES`, definida en **un solo lugar** del backend. | Falta | D15 |
| RH18-48 | El tope se aplica en **tres puntos con un mismo criterio de conteo**: cuenta solo las excepciones activas **efectivas**, es decir las de ángulos que **no** tienen una toma confirmada (las que sí la tienen ya fueron sustituidas por una foto y se retiran al cerrar). (1) El backend responde 409 con mensaje claro y `code` estable antes de llamar a la base, y el campo `excepcionesActivas` de la vista usa el mismo conteo; (2) la función de la base que registra la excepción lo comprueba con la inspección bloqueada; (3) la función de cierre atómico lo vuelve a comprobar. Dos registros simultáneos no pueden superarlo. Además, el tope configurado debe ser **menor que el número de obligatorias**, para que una final nunca cierre sin fotos. | Falta | D15 |
| RH18-49 | Si el conductor necesita más excepciones que el tope, **no hay endpoint nuevo**: el admin usa el bypass con motivo (RH18-53). Consecuencia: una final **no puede cerrar con todo en excepciones** (las 10 obligatorias exigen al menos 7 fotos confirmadas con el tope inicial). | Falta | D15, D4 |

### 5.6 Máquina de estados y candado

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-50 | **Cuando** el rol `conductor` pida `en_camino_regreso → vehiculo_entregado` sin una inspección final **cerrada** para el servicio, el backend responderá 409 con mensaje claro, **antes** de llamar a la base. | Falta | D4 |
| RH18-51 | `cambiar_estado_servicio` incluirá un bloque nuevo, **solo para el rol `conductor` y el destino `vehiculo_entregado`**, que exige una inspección `tipo='final'` en estado `cerrada`; si no, error `ES425` con `hint = 'inspeccion_final_no_cerrada'`. | Falta | D4 |
| RH18-52 | El bloque va **dentro de la misma transacción** que comprueba la matriz y hace el `UPDATE` (atómico). No cambia la matriz `transiciones_estado`. Todo lo demás de la función queda literal. | Falta | D4 |
| RH18-53 | El **admin** conserva su transición con motivo (≥ 10 caracteres), que queda en `historial_estados`. El rol `sistema` no se afecta. | Hecho (matriz) / Falta (prueba) | D4 |
| RH18-54 | La función conserva su comportamiento **idempotente**: repetir la transición hacia `vehiculo_entregado` en un servicio ya entregado responde «idempotente» y no re-evalúa el candado. | Falta | D4 |
| RH18-55 | `ES425` **no choca** con ningún SQLSTATE en uso. Verificado en el repo (en uso: ES400, ES404, ES409, ES422, ES423, ES424, ES500); se vuelve a verificar contra la base antes de cualquier migración. | Parcial | D4 |
| RH18-56 | La app **bloqueará** el botón «Confirmar Entrega del Vehículo» mientras la inspección final no esté cerrada, mostrándolo deshabilitado con el motivo y llevando a la inspección final. **Falla cerrado:** si la app no puede consultar el avance de la inspección final (error de red o de carga, o comprobación en curso), el botón queda **deshabilitado** con el motivo «No se pudo comprobar la inspección final» y una acción para reintentar. Nunca se asume «cerrada» por falta de datos. | Falta | D4, D18 |
| RH18-57 | **Advertencia obligatoria:** este cambio **vuelve a modificar una función compartida de HU09** (`cambiar_estado_servicio`, hoy con md5 `665474b64b768d8cf14ca31db1d02ed2` tras HU15-C). Debe avisarse al equipo y a quien tenga HU09 antes de ejecutarla, y la migración llevará guardia por md5. | Falta | D4 |
| RH18-58 | La precondición del backend se registra en `PRECONDICIONES_TRANSICION` con `destino = 'vehiculo_entregado'`, **falla cerrado** (si no puede comprobar, la transición no ocurre) y solo aplica al rol `conductor`. | Falta | D4 |
| RH18-59 | **Antes de ejecutar** la migración del candado, Sofía ejecuta una consulta de **SOLO LECTURA** sobre los servicios en `en_camino_regreso` (y comprueba que `ES425` está libre y el md5 vigente de `cambiar_estado_servicio`). Si hay servicios en ese estado, se terminan antes o se usa el bypass del admin (D4). | Falta | D4, D19 |

### 5.7 Coexistencia, no regresión e inmutabilidad

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-60 | **No regresión de lo inicial:** toda la suite actual de la inspección inicial (backend, base y app) sigue pasando sin editarse; las rutas, estados y mensajes de la inicial no cambian. | Falta | D11 |
| RH18-61 | La parametrización por tipo del repositorio y de las reglas de captura (`tipo` y estado del servicio exigido) tendrá **valor por defecto idéntico al actual** (`inicial` / `inspeccion_inicial`). | Falta | D11 |
| RH18-62 | `design.md` definirá **qué cambia en los triggers y funciones de HU13**. Verificado en `design.md` §2.4: ninguno de `inspeccion_fotos`/`inspecciones` ni de `hu13_registrar_toma` (no distinguen tipo ni estado del servicio); sí una función de cierre que considere excepciones y una tabla nueva con sus propios candados. Cualquier cambio a un objeto de HU13 exige prueba de no regresión sobre lo inicial. | Falta | D11 |
| RH18-63 | Una inspección final **cerrada** no cambia: ni su estado, cierre o versión, ni sus fotos, ni sus excepciones. Inserciones, cambios y borrados directos fallan, también con la llave de servicio. | Falta | D11 |
| RH18-64 | La inspección final **solo se borra por la cascada** de borrado del servicio (HU33); un `DELETE` o `TRUNCATE` directo falla. | Falta | D11 |
| RH18-65 | Tras cerrar la final, **nada de la inicial cambia**. HU18 solo lee la inicial. | Falta | D11 |
| RH18-66 | La inspección inicial y su reporte aceptado siguen siendo línea base inmutable (HU13/HU15); HU18 no los modifica. | Hecho | D11 |
| RH18-67 | Una inspección final **cerrada** no admitirá ninguna modificación de su fila en `inspecciones` (ni las columnas de HU13 ni las de IA, km y aceptación), mediante un trigger propio de HU18 que **no modifica** el de HU13. **Única excepción, explícita y acotada:** una actualización que solo ponga en NULL `correcciones_cliente` y/u `observaciones_conductor` (la de `anonimizar_cuenta`) y no cambie nada más, o que no cambie ningún valor. | Falta | D11, D21 |
| RH18-68 | `anonimizar_cuenta` (HU33 y su versión de HU15-D) debe seguir funcionando **sin editarse** cuando un servicio de la cuenta tiene una inspección final cerrada; esto se prueba en `prueba-ejecutable.sql` y en el paso de eliminación de cuenta del script de integración. | Falta | D21 |

### 5.8 Dato listo para HU19

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-70 | HU18 garantiza a HU19, **solo lectura y sin tabla de emparejamiento**, la consulta o vista descrita en la sección 14. | Falta | D12 |
| RH18-71 | Para cada ángulo de la plantilla el resultado distingue: `comparable` (toma inicial vigente confirmada y toma final vigente confirmada), `no_comparable` (excepción registrada) y `sin_base_inicial` (la inicial no tiene toma para ese ángulo). | Falta | D6, D12 |
| RH18-72 | La consulta solo devuelve datos cuando la inspección final está **cerrada**. | Falta | D11, D12 |
| RH18-73 | **Dirigido a HU19.** Si el admin saltó el candado (D4) y el servicio llegó a `vehiculo_entregado` sin inspección final cerrada, la consulta no devuelve filas; HU19 debe tratarlo como **«sin comparación»** sin fallar. | Falta | D20, D12 |
| RH18-74 | Si el servicio **no tiene inspección inicial cerrada**, la consulta devuelve todos los ángulos de la final cerrada como `sin_base_inicial` (no falla ni oculta la final). | Falta | D17, D12 |

### 5.9 Acceso, seguridad y privacidad

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-80 | **Escritura** (abrir, subir, confirmar, descartar, registrar o retirar excepción, cerrar): solo el conductor asignado; ajeno o servicio inexistente → 404 con el mismo cuerpo; cliente y admin → 403. | Falta | D9 |
| RH18-81 | **Lectura** de la inspección final y de sus URLs: conductor asignado y admin. El **cliente recibe 403** y no ve nada en HU18. | Falta | D6, D9 |
| RH18-82 | El admin ve la inspección final en **solo lectura**, igual que la inicial. Las políticas de lectura de la base cubren las filas `tipo='final'` y la tabla de excepciones. | Falta | D9 |
| RH18-83 | Cada endpoint exige sesión, `EstadoCuentaGuard` (HU33) y el guard de políticas (HU32); las operaciones sobre una inspección ya iniciada llevan `@PermitePoliticasPendientes()` como en HU13. | Falta | D3 |
| RH18-84 | Se valida que servicio, inspección y toma correspondan entre sí y al usuario, con el id de la URL **y** contra la base; no se confía en ids del cuerpo. | Falta | D3 |
| RH18-85 | **Privacidad:** bucket privado, solo JPEG, sin EXIF/GPS, URL firmada de 180 s, sin nombre con placa ni ángulo. Las fotos finales siguen **la misma política que las iniciales**. | Parcial | D13 |
| RH18-86 | Las excepciones no contienen datos personales (sin texto libre), por lo que no requieren cambios en `anonimizar_cuenta`; el `actor` queda sin FK a `auth.users` (regla HU33). | Falta | D6 |
| RH18-87 | **Sin datos personales ni rutas ni URLs en logs.** Solo códigos y conteos. | Falta | D13 |
| RH18-88 | **Retención:** el plazo de las fotos de inspección (iniciales y finales) **no se define en HU18**; queda como pendiente legal (`[PLAZO]` en la política de datos). | — (fuera de alcance) | D13 |
| RH18-89 | **Mitigación del riesgo aceptado D19:** el admin podrá consultar, por servicio, la hora de entrada a `en_camino_regreso` (`historial_estados.created_at`), la hora de cierre de la final (`inspecciones.cerrada_at`) y su diferencia, por consulta SQL y en la lectura admin de RH18-96. | Falta | D19 |

### 5.10 Pantallas

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-90 | **Conductor:** lista de ángulos con avance de la inspección final, captura con la foto inicial al lado, revisión de la toma, registro de excepción, resumen y cierre. | Falta | D1, D5, D7 |
| RH18-91 | La tarjeta del servicio en `en_camino_regreso` ofrecerá «Iniciar inspección final» / «Continuar inspección final» / «Revisar y cerrar inspección final» según el avance; con la final cerrada, un sello «Inspección final completa» y la entrega habilitada. | Falta | D3, D4 |
| RH18-92 | **Terminología fija en la UI** (D10): «inspección final» y «fotos finales» para HU18; «evidencias del lavado» para HU16/17. El texto «vehículo terminado» no aparece en la inspección final. | Falta | D10 |
| RH18-93 | Estados de **carga, error, sin conexión y vacío**; nunca `NaN`, `undefined` ni `null`; todo en español; objetivos táctiles ≥ 44 dp; ~320 dp y texto grande sin desbordes; tokens de `core/ui/tema.ts`; etiquetas accesibles que empiezan por el texto visible. | Falta | D1 |
| RH18-94 | **Fechas y horas las pone el servidor**; la app no usa el reloj del teléfono. | Falta | D11 |
| RH18-95 | **Sin conexión (D18):** la inspección final se puede **consultar** (la última vista cargada sigue visible), pero **no se puede cerrar ni registrar o retirar excepciones**: esas operaciones muestran el error de conexión y no se encolan. **No hay cola local.** La subida de tomas sigue usando `subirConReintento` con la misma `claveToma`. Si no se puede consultar el avance de la final, el botón de entrega queda deshabilitado (RH18-56). | Parcial | D18 |
| RH18-96 | **Vista admin:** el administrador consulta la inspección final en solo lectura (fotos por URL firmada de 180 s y excepciones). La forma (endpoint existente parametrizado o nuevo) se define en `design.md`. | Falta | D9 |

### 5.11 Aviso y documentación

| ID | Requisito | Estado | Decisión |
|---|---|---|---|
| RH18-100 | **No se crea notificación de servidor nueva** (la tabla `notificaciones` y su CHECK de `tipo` no se tocan). | Hecho | D8 |
| RH18-101 | El texto del aviso de HU17 para `lavado_terminado` pasa de «El lavado de tu vehículo ha finalizado. Revisa las fotografías finales del resultado.» a «… Revisa la evidencia del lavado.». Está en tres sitios: `NotificacionesLavadoContext.tsx:244`, `notificacionesLavado.ts:30` y `notificacionesLavado.ts:67`, más sus pruebas. Cambio mínimo, sin tocar la lógica; se comunica a quien hizo HU17. | Falta | D8, D10 |
| RH18-102 | Los avisos del reporte final (cliente y conductor) **no** se crean en HU18; son de HU19. | — (fuera de alcance) | D8 |
| RH18-103 | **Tarea documental:** actualizar la fila HU18 de `docs/backlog/product-backlog.md` (quitar «lectura del kilometraje final» y «la IA elabore el reporte»). **No se hace en esta fase.** El cambio se comunica a Credilondon y a la profesora. | Falta (tarea registrada) | D14 |

## 6. Captura guiada y guía con la foto inicial

La experiencia replica la inspección inicial (lista de ángulos → captura → revisión → lista → cierre), con tres diferencias: se abre desde el estado `en_camino_regreso`; la captura muestra la foto inicial del ángulo al lado; y existe la acción de excepción. Requisitos: RH18-15, RH18-20 a RH18-24, RH18-90 y RH18-91 (D1, D3, D7).

## 7. Calidad de imagen

Se aplica el validador de HU13 sin cambios (RH18-11), incluida la orientación por ángulo de la plantilla. Los umbrales siguen marcados provisionales (`UMBRALES_PROVISIONALES = true`); calibrarlos no es parte de HU18. (D2)

## 8. Verificación humana y cierre

Ver RH18-30 a RH18-37. El cierre exige para cada ángulo exigido una toma confirmada o una excepción, dentro de una sola transacción. (D1, D5, D11)

## 9. Excepciones: lista cerrada de motivos

Lista final (D6, ajuste de la v2):

| Código | Texto para el conductor | Cuándo aplica |
|---|---|---|
| `espacio_insuficiente` | No hay espacio para ubicarme frente a este ángulo | Vehículo pegado a una pared u otro vehículo |
| `acceso_bloqueado` | No puedo acceder a esta parte del vehículo | Baúl o interior cerrado, con carga, o sin llaves |
| `condiciones_inseguras` | Hay condiciones inseguras para fotografiar | Lluvia fuerte, tráfico o zona insegura para el conductor |
| `iluminacion_insuficiente` | No hay luz suficiente para una foto clara | Penumbra, noche o sombra que impide una foto nítida |
| `falla_del_dispositivo` | Falla técnica del teléfono o de la cámara | Cámara, almacenamiento o conexión que impide la toma |

**Justificación:** (1) son causas **operativas observables**, no valoraciones; (2) **no contienen datos personales**, así que no amplían el alcance de privacidad ni de anonimización; (3) son pocas y distintas, para que el dato sea útil a HU19 y a la reclamación; (4) no hay motivo «otro» porque sería un texto libre disfrazado y vaciaría el control. Los códigos se validan en el servidor y en la base. (D6)

**Motivo retirado en la v2: `elemento_inexistente`.** No puede darse: todo ángulo exigido o es obligatorio (la plantilla v1 lo da por presente en cualquier vehículo; si un vehículo realmente no tiene baúl, ese ángulo no es obligatorio) o es un opcional **que tiene foto inicial confirmada**, es decir, el elemento existía al inicio. Un ángulo sin foto inicial no es exigido y por tanto no admite excepción (RH18-34). **`iluminacion_insuficiente`** cubre la causa operativa real que quedaba sin motivo (entrega de noche o en un lugar oscuro). El tope de excepciones es D15.

## 10. Máquina de estados y candado hacia `vehiculo_entregado`

Ver RH18-50 a RH18-58. Resumen: precondición en el backend más bloque `ES425` en `cambiar_estado_servicio`; el admin lo salta con motivo; no cambia la matriz ni se crea un estado nuevo. Esta HU **vuelve a modificar una función compartida de HU09**: hay que **avisar al equipo y a quien tenga HU09** antes de ejecutar la migración. (D3, D4)

## 11. Permisos y accesos por rol

| Operación | Conductor asignado | Conductor ajeno / servicio inexistente | Admin | Cliente |
|---|---|---|---|---|
| Abrir, subir, confirmar, descartar, excepción, cerrar | ✅ | 404 | 403 | 403 |
| Leer inspección final y excepciones | ✅ | 404 | ✅ (solo lectura) | 403 |
| URL firmada de una toma final | ✅ | 404 | ✅ | 403 |
| URL firmada de la foto inicial (guía) | ✅ | 404 | 403 (el admin lee la foto inicial por la ruta actual de la inicial; no se añade al endpoint de la final) | 403 |
| Transición a `vehiculo_entregado` | ✅ si la final está cerrada (si no, 409 / ES425) | 404 | ✅ con motivo ≥ 10 | — |

(D4, D6, D7, D9)

## 12. Notificaciones

No se crea ninguna notificación de servidor. Solo se corrige el texto del aviso de HU17 (RH18-101). Los avisos del reporte final son de HU19. (D8)

## 13. Privacidad, almacenamiento y retención

Ver RH18-13, RH18-85 a RH18-88. Riesgos conocidos que **no** se resuelven aquí: una foto puede mostrar placa, personas o pertenencias (sobre todo interior y tablero); no hay desenfoque ni detección. El plazo de retención es pendiente legal y hoy no existe purga de fotos de inspección. (D13)

## 14. Dato que queda listo para HU19

HU18 garantiza, para un servicio con inspección final **cerrada**, una consulta o vista de **solo lectura** con una fila por ángulo de la plantilla v1 y estas columnas lógicas (nombres definitivos en `design.md`):

| Columna lógica | Contenido |
|---|---|
| `servicio_id` | Servicio. |
| `angulo` | id del ángulo de la plantilla. |
| `foto_inicial_id` | Toma vigente `confirmada` de la inspección `inicial`, o nula. |
| `foto_final_id` | Toma vigente `confirmada` de la inspección `final`, o nula. |
| `excepcion_motivo` | Motivo de la excepción registrada para ese ángulo, o nulo. |
| `resultado` | `comparable` · `no_comparable` · `sin_base_inicial`. |

Reglas: se une por `(servicio, ángulo)` entre la inspección inicial y la final; solo cuenta la toma `vigente confirmada`; no hay tabla de emparejamiento; no devuelve nada si la final no está cerrada; solo la leen el backend (llave de servicio) y el admin. HU19 decide cómo consumirla. **Sin final cerrada o inexistente (por ejemplo, tras el bypass del admin) devuelve cero filas y HU19 lo trata como «sin comparación» (D20). Sin inicial cerrada, todos los ángulos salen `sin_base_inicial` (D17).** (D6, D12, D17, D20)

## 15. Errores y mensajes

| Situación | Respuesta |
|---|---|
| Servicio no está en `en_camino_regreso` para capturar | 409, mensaje claro |
| Inspección final ya cerrada | 409; repetir el cierre es idempotente (200) |
| Faltan ángulos exigidos al cerrar | 409 con la lista de los que faltan |
| Demasiados intentos por ángulo | 409 (regla de HU13) |
| Falla dura de calidad | 422 sin guardar nada (regla de HU13) |
| Motivo de excepción fuera de la lista | 400 |
| Se supera el tope de excepciones activas | 409 `TOPE_EXCEPCIONES`, mensaje claro (D15) |
| Excepción en un ángulo no exigido o que ya tiene toma confirmada | 409 |
| Registrar o retirar una excepción con la inspección cerrada | 409 `INSPECCION_CERRADA` |
| Cerrar o registrar excepción sin conexión | Error de conexión en la app, sin cola (D18) |
| Conductor ajeno o servicio inexistente | 404, mismo cuerpo |
| Cliente o admin en operaciones de escritura | 403 |
| Entrega sin inspección final cerrada (backend) | 409 con mensaje claro |
| Entrega sin inspección final cerrada (base) | `ES425`, `hint = inspeccion_final_no_cerrada` |

Los textos exactos y los códigos HTTP definitivos se fijan en `design.md` siguiendo `errores-inspeccion.ts`.

## 16. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-01 | Migraciones **compatibles hacia atrás**, como **archivos** con verificación y reversa, todas con el encabezado **«NO EJECUTADA — la ejecuta Sofía»**. Marcas de tiempo posteriores a `20261019000000`. Los `.sql` en LF; md5 sin `\r`. Antes de la migración que cambia `cambiar_estado_servicio`, aviso al equipo (RH18-57). La migración del candado **no falla** por servicios en `en_camino_regreso`: la compuerta es la consulta previa de solo lectura (RH18-59) y `C-verificar.sql` solo informa cuántos quedan sin final cerrada; la guardia por md5 sí se mantiene (es de seguridad). |
| RNF-02 | **Sin dependencias nuevas** sin tu aprobación. |
| RNF-03 | Compatible con **Expo Go** (iPhone y Android). |
| RNF-04 | **Sin datos personales, rutas ni llaves en logs.** |
| RNF-05 | **No empeorar la línea base** (tsc, pruebas y lint de app y backend), medida contra `develop` antes de empezar; no se arregla lo ajeno. |
| RNF-06 | Pruebas con **fixtures por código** (imágenes sintéticas); nunca fotos reales en el repositorio. Nada que escriba en la base compartida o en Storage se ejecuta sin tu confirmación. |
| RNF-07 | **Concurrencia:** dos subidas o dos cierres simultáneos de la misma inspección no duplican tomas ni cierran dos veces (bloqueo de fila, como HU13). |
| RNF-08 | **Latencia:** abrir la inspección y obtener la URL de la foto inicial no esperan a ningún servicio externo distinto de Storage. |

## 17. Fuera de alcance

- Kilometraje y OCR de odómetro, y cualquier cambio a HU14. (D1)
- Cualquier uso de IA o proveedor de visión en la inspección final. (D2)
- Comparación inicial↔final, porcentaje de coincidencia y detección de nuevos daños. (D2, HU19)
- Vista del cliente de la inspección final y avisos del reporte final. (D2, D8, HU19)
- Validación del cliente, firma, entrega y `servicio_finalizado`. (D2, HU20)
- GPS del tramo de regreso. (HU20)
- Retención y purga de fotos de inspección. (D13)
- Desenfoque de placas y detección de personas. (D13)
- Superposición con transparencia de la foto inicial. (D7)
- Calibración de umbrales de calidad.
- Texto libre en excepciones. (D6)
- Geovalla de entrega y verificación de proximidad. (D19)
- Cola local de operaciones sin conexión. (D18)
- Endpoint nuevo para saltar el tope de excepciones; se usa el bypass del admin. (D15)
- El cliente ausente en la entrega y el GPS del regreso. (HU20)

## 18. Criterios de aceptación (Dado / Cuando / Entonces)

Cada criterio indica entre paréntesis cómo se verifica: **U** = prueba unitaria, **I** = de integración (backend), **SQL** = prueba o consulta SQL (la ejecuta Sofía), **M** = manual en Expo Go.

1. **Apertura.** Dado un servicio en `en_camino_regreso` con el conductor asignado, cuando abre la inspección final, entonces existe una fila `inspecciones` con `tipo='final'` y `estado='en_curso'`; abrirla de nuevo devuelve la misma sin duplicar. (RH18-01, RH18-03; **I**, **SQL**)
2. **Estado inválido.** Dado un servicio en cualquier estado distinto de `en_camino_regreso`, cuando el conductor intenta abrir o subir una toma de la final, entonces recibe 409 y no se crea nada. (RH18-02; **U**, **I**)
3. **Captura.** Dado un ángulo de la plantilla, cuando el conductor sube una foto válida, entonces se guarda como `subida` en `inspecciones-fotos` con ruta opaca; al confirmarla pasa a `confirmada` con hora del servidor. (RH18-10, RH18-13; **I**, **M**)
4. **Calidad.** Dada una foto con falla dura (p. ej. resolución muy baja), cuando se sube, entonces no se guarda nada; con solo advertencias, confirmar exige aceptarlas de forma explícita. (RH18-11; **U**, **I**)
5. **Sin IA.** Dada la inspección final completa con `DANOS_IA_ACTIVA` y `VISION_*` definidas, cuando el conductor sube, confirma y cierra, entonces no hay ninguna llamada a un proveedor de IA. (RH18-12; **U**, **I**)
6. **Guía.** Dado un ángulo con foto inicial confirmada, cuando el conductor abre la captura, entonces ve la miniatura inicial al lado de la cámara y puede ampliarla; la URL expira a los 180 s. Sin foto inicial del ángulo, la pantalla lo indica sin error. (RH18-20 a RH18-22; **I**, **M**)
7. **(f) Conductor no asignado sin URL.** Dado un conductor que no es el asignado (o un servicio inexistente), cuando pide la URL de la foto inicial o de una toma final, entonces recibe 404 con el mismo cuerpo que un servicio inexistente y **ninguna URL**; cliente y rol desconocido reciben 403. (RH18-23, RH18-80, RH18-81; **U**, **I**)
8. **(d) Excepción con motivo de lista cerrada.** Dado un ángulo exigido, cuando el conductor registra una excepción con uno de los 5 motivos de la lista de la sección 9, entonces queda guardada con ángulo, motivo, actor y hora del servidor; con un motivo fuera de la lista o con cualquier texto libre recibe 400 y la base lo rechaza si se intenta directamente. (RH18-40 a RH18-42; **U**, **I**, **SQL**)
9. **Excepción en ángulo no exigido.** Dado un ángulo opcional sin foto inicial confirmada, cuando se intenta registrar una excepción, entonces se rechaza porque no es exigido. (RH18-34; **U**, **I**)
10. **Cierre.** Dada una final con los 10 obligatorios (y los opcionales con base inicial) cada uno con toma confirmada o excepción, cuando el conductor cierra, entonces queda `cerrada` con quien y cuándo fijados por el servidor, y se descartan las tomas pendientes. Con un ángulo exigido sin toma ni excepción responde 409 con la lista de los que faltan. (RH18-32, RH18-33, RH18-35, RH18-36; **U**, **I**, **SQL**)
11. **Cierre con excepciones.** Dada una final con algunas excepciones, cuando el conductor cierra, entonces cierra sin aprobación de nadie y el log de cierre registra el número de excepciones sin datos personales. (RH18-37, RH18-44; **I**)
12. **Cierre atómico y concurrente.** Dados dos cierres simultáneos, o una excepción retirada a la vez que se cierra, entonces solo se cierra una vez y el resultado respeta la comprobación hecha con la inspección bloqueada. (RH18-35, RNF-07; **I**, **SQL**)
13. **(e) Inmutabilidad.** Dada una inspección final `cerrada`, cuando cualquier actor, incluida la llave de servicio, intenta modificar su estado, cambiar o insertar una toma, o cambiar, retirar o añadir una excepción, o borrar la inspección, sus fotos o sus excepciones directamente, entonces la base lo rechaza. El borrado de un servicio sí borra todo por cascada. (RH18-63, RH18-64; **SQL**, **I**)
14. **(g) El cliente no ve nada.** Dado un cliente dueño del servicio, cuando intenta leer la inspección final, sus tomas, sus excepciones o cualquier URL, entonces recibe 403 y la app no muestra ninguna pantalla ni dato de la inspección final. (RH18-46, RH18-81; **I**, **M**)
15. **Vista admin.** Dado un administrador, cuando consulta una inspección final, entonces ve fotos (URL de 180 s) y excepciones en solo lectura; si intenta escribir, recibe 403. (RH18-82, RH18-96; **I**, **M**)
16. **(a) No regresión de lo inicial.** Dada la suite actual de la inspección inicial (backend, base y app), cuando se ejecuta tras los cambios de HU18, entonces pasa sin editarse; abrir, capturar, cerrar y generar el reporte inicial se comportan igual, y `hu15_crear_reporte` sigue aceptando solo `tipo='inicial'`. (RH18-60, RH18-61, RH18-65; **U**, **I**, **SQL**, **M**)
17. **Candado en el backend.** Dado un servicio en `en_camino_regreso` sin inspección final cerrada, cuando el conductor pide `vehiculo_entregado`, entonces el backend responde 409 con mensaje claro y la base no se modifica; con la final cerrada, pasa. (RH18-50, RH18-58; **U**, **I**)
18. **(b) ES425 atómico.** Dado el mismo servicio, cuando se llama a `cambiar_estado_servicio` directo con rol `conductor` y destino `vehiculo_entregado`, entonces falla con `ES425` y `hint = 'inspeccion_final_no_cerrada'`; con la final cerrada pasa. Si la inspección se cierra o no a la vez que la transición, el resultado depende de la comprobación dentro de la misma transacción. (RH18-51, RH18-52; **SQL**)
19. **(c) Bypass del admin con motivo.** Dado el mismo servicio sin final cerrada, cuando el admin pasa a `vehiculo_entregado` con motivo de ≥ 10 caracteres, entonces pasa y queda en `historial_estados`; sin motivo falla con `ES400`; el rol `sistema` y las demás transiciones no se afectan. (RH18-53; **SQL**, **I**)
20. **Idempotencia del motor.** Dado un servicio ya en `vehiculo_entregado`, cuando se repite la transición como conductor, entonces responde «idempotente» y no lanza `ES425`. (RH18-54; **SQL**) **Limitación aceptada por Sofía:** el bloque `ES425` va antes de resolver «idempotente»; si el servicio ya fue entregado por el bypass del admin sin final cerrada, un reintento del conductor recibe `ES425` en lugar de «idempotente» (igual que `ES424` en HU15). No se añade ninguna condición al bloque. La idempotencia se prueba con la final cerrada (`E44`).
21. **Matriz intacta.** Dada la migración del candado, entonces `transiciones_estado` sigue con las mismas 86 filas y su hash; el resto del cuerpo de `cambiar_estado_servicio` queda literal salvo el bloque nuevo. (RH18-52, RH18-57; **SQL**, **U**)
22. **Botón de entrega (falla cerrado).** Dada la inspección final **cerrada y comprobada**, entonces «Confirmar Entrega del Vehículo» está habilitado; dada una final **sin cerrar**, está deshabilitado con el motivo y lleva a la inspección final; dado un **error de red o de carga al consultar la final** (o la comprobación aún en curso), está deshabilitado con el motivo «No se pudo comprobar la inspección final» y una acción para reintentar. (RH18-56, RH18-91; **U**, **M**)
23. **Dato para HU19.** Dada una final cerrada, cuando se ejecuta la consulta de la sección 14, entonces devuelve una fila por ángulo con `resultado` correcto (`comparable`, `no_comparable`, `sin_base_inicial`) y no devuelve nada si la final no está cerrada. (RH18-70 a RH18-72; **SQL**)
24. **Texto del aviso.** Dado un servicio que llega a `lavado_terminado`, entonces el aviso de HU17 dice «… Revisa la evidencia del lavado.» en sus tres sitios y las pruebas de HU17 se actualizan solo en ese texto. (RH18-101; **U**)
25. **Terminología.** Dada cualquier pantalla de la inspección final, entonces no aparece «evidencias del lavado» ni «vehículo terminado», y las pantallas de HU16/17 no usan «fotos finales». (RH18-92; **U** (prueba de fuente), **M**)
26. **Sin conexión.** Dada una subida que falla por red, entonces `subirConReintento` la reintenta con la misma `claveToma` y no duplica la toma; dada una pérdida de red, cuando el conductor intenta cerrar o registrar una excepción, entonces la app muestra el error de conexión, no encola nada y la última vista cargada sigue visible; dada una pérdida de red al consultar la final desde la pantalla de entrega, entonces el botón de entrega queda deshabilitado con «No se pudo comprobar la inspección final». (RH18-95, RH18-56, D18; **U**, **M**)
27. **Privacidad en logs.** Dado cualquier fallo o cierre, entonces los logs contienen solo códigos y conteos, sin rutas, URLs ni identificadores de personas. (RH18-87; **U**)
28. **Interfaz.** Dadas ~320 dp y texto grande, entonces ningún texto se desborda, no aparecen `NaN`/`undefined`/`null` y los táctiles miden ≥ 44 dp. (RH18-93; **M**, **U**)
29. **Documentación.** Dada la fase de documentación, entonces la fila HU18 de `docs/backlog/product-backlog.md` ya no menciona km ni IA, y existe constancia de que se avisó a Credilondon y a la profesora. (RH18-103; revisión manual de la tarea; **no se hace en esta fase**)
30. **Tope de excepciones (conteo efectivo).** Dada una final con 3 excepciones activas **efectivas** (de ángulos sin toma confirmada), cuando el conductor registra una cuarta, entonces el backend responde 409 `TOPE_EXCEPCIONES` y, llamando a la función de la base directo, esta falla; dos registros simultáneos partiendo de 2 activas dejan como máximo 3. Dada una excepción registrada y luego una toma confirmada en ese ángulo, entonces se puede registrar otra excepción sin superar el tope, porque la sustituida ya no cuenta; la respuesta temprana, la función y el campo `excepcionesActivas` de la vista cuentan igual. (RH18-47, RH18-48; **U**, **I**, **SQL** (`E17`))
31. **Tope en el cierre.** Dada una final con más excepciones activas **efectivas** que el tope (insertadas directo en una prueba SQL), cuando se intenta cerrar, entonces el cierre falla y la inspección sigue en curso; las activas de ángulos con toma confirmada no cuentan. Un tope mayor o igual al número de obligatorias se rechaza. (RH18-48; **SQL**)
32. **No cierra con todo en excepciones.** Dada una final con tres excepciones y las demás obligatorias sin foto, cuando se cierra, entonces falla con la lista de los ángulos que faltan; cerrar exige al menos 7 fotos confirmadas de las 10 obligatorias. (RH18-49; **U**, **I**, **SQL**)
33. **Retiro sin borrado.** Dada una excepción activa y la inspección en curso, cuando el conductor la retira, entonces queda `retirada` con `retirada_at` del servidor y el actor, la fila sigue existiendo y puede registrarse otra activa para el mismo ángulo; con la inspección cerrada, retirar falla; un `DELETE` directo falla. (RH18-41, RH18-43; **I**, **SQL**)
34. **Sustitución por toma.** Dada una excepción activa y luego una toma confirmada del mismo ángulo, entonces la excepción no cuenta para el tope aunque siga `activa` hasta el cierre; cuando se cierra, queda `retirada` (actor = quien cierra); registrar una excepción en un ángulo con toma confirmada se rechaza. (RH18-43, RH18-48; **I**, **SQL**)
35. **Sin inspección inicial (D17).** Dado un servicio sin inspección inicial cerrada, cuando se abre la final, entonces se exigen las 10 obligatorias, la guía devuelve `disponible: false` sin error y la consulta de la sección 14 devuelve `sin_base_inicial` para todos los ángulos. (RH18-32, RH18-22, RH18-74; **I**, **SQL**)
36. **Tiempo consultable (D19).** Dado un servicio con final cerrada, cuando el admin consulta, entonces obtiene la hora de entrada a `en_camino_regreso`, `cerrada_at` y su diferencia. (RH18-89; **SQL**, **I**)
37. **Sin comparación (D20).** Dado un servicio entregado por el bypass del admin sin final cerrada, cuando se ejecuta la consulta de la sección 14, entonces devuelve cero filas sin error. (RH18-73; **SQL**)
38. **Consulta previa de solo lectura.** Dado el plan de migraciones, entonces existe la consulta de solo lectura (servicios en `en_camino_regreso`, `ES425` libre, md5 vigente) y ninguna migración del candado se ejecuta sin su resultado. (RH18-59; **SQL**, revisión)
39. **Motivos.** Dada la tabla de excepciones, entonces el `CHECK` y la validación del servidor aceptan exactamente `espacio_insuficiente`, `acceso_bloqueado`, `condiciones_inseguras`, `iluminacion_insuficiente` y `falla_del_dispositivo`, y rechazan `elemento_inexistente` y cualquier otro valor. (RH18-42; **U**, **SQL**)
40. **(e) Inmutabilidad total de la final cerrada (D21).** Dada una final cerrada, cuando se intenta cambiar cualquier columna de `inspecciones` (p. ej. `version_plantilla`, o poner un texto en `correcciones_cliente` u `observaciones_conductor`), entonces la base lo rechaza, también con la llave de servicio; una actualización que no cambia ningún valor, o que solo pone en NULL `correcciones_cliente`/`observaciones_conductor`, pasa. La misma prueba sobre una inspección **inicial** cerrada se comporta como hoy. (RH18-67; **SQL** (`E61`–`E63`))
41. **Anonimización con final cerrada.** Dada una cuenta cuyo servicio tiene una final cerrada, cuando se ejecuta `anonimizar_cuenta` sin editarla, entonces no falla, deja en NULL esos dos campos de la final y esta sigue cerrada con sus fotos y excepciones. (RH18-68; **SQL** (`E60`) y paso de eliminación con una cuenta desechable en el script de integración, que ejecuta Sofía)

## 19. Preguntas abiertas y riesgos

### Preguntas abiertas

| N.º | Pregunta | Quién | Bloquea |
|---|---|---|---|
| 1 | ¿Credilondon y la profesora confirman la lista de motivos de excepción (sección 9) y el tope provisional de 3 (D15)? Se pueden ajustar sin cambiar el diseño. | Equipo, con Credilondon | No |
| 2 | Resultado de la consulta de solo lectura de servicios en `en_camino_regreso` (RH18-59): si hay servicios en ese estado al migrar, se terminan antes o se usa el bypass. | Sofía | La ejecución de la migración del candado |

### Cuestiones para HU20 (fuera de HU18)

| Cuestión | Nota |
|---|---|
| Qué pasa si el conductor llega al sitio de entrega y el cliente no está (esperar, entrega a un tercero, escalar al admin). | HU18 no lo cubre; solo exige la final cerrada para entregar. |
| Verificar en la app del conductor que el GPS emite posiciones de forma continua en el tramo de regreso (`en_camino_regreso`). | Hoy solo se vio que se registra un punto al cambiar de hito. |

### Resueltas

| Pregunta de la v1 | Resolución | Decisión |
|---|---|---|
| 1. Tope de excepciones | 3 activas, provisional, en base y backend | D15 |
| 2. Cliente ausente | Pasa a HU20 | Cuestiones para HU20 |
| 3. Servicio sin inspección inicial cerrada | Se exigen las 10 obligatorias; todo `sin_base_inicial` | D17 |
| 4. Lista de motivos | Sin `elemento_inexistente`, con `iluminacion_insuficiente` | D6 (sección 9) |
| 5. Comportamiento sin conexión | Consultar sí; cerrar y excepciones no; sin cola | D18 |
| 6. GPS del regreso | Pasa a HU20 | Cuestiones para HU20 |
| 7. Proximidad al sitio | Sin geovalla; riesgo aceptado y mitigación consultable | D19 |
| 8. Retirar una excepción | Estado `activa`\|`retirada`, sin borrar | D16 |
| 9. Cierre con todo en excepciones | No puede cerrar | D15 |
| 10. Telemetría | Log más consulta SQL | D6, RH18-37 |
| 11. Visibilidad al cliente | Confirmado: solo en la vista de HU19; en HU18, 403 | D6, RH18-46 |
| 12. Foto inicial para el admin | Por la ruta actual de la inicial, no por el endpoint de la final | Sección 11 |
| 13. Servicios en `en_camino_regreso` al migrar | Consulta de solo lectura previa que ejecuta Sofía | RH18-59 |
| 14. Nombre de la carpeta | Una sola carpeta: `specs/HU18-inspeccion-final/` | Esta versión |

### Riesgos

| Riesgo | Efecto | Mitigación prevista |
|---|---|---|
| Parametrizar código de HU13 rompe la inspección inicial | Regresión en una HU ya integrada | Defaults idénticos (RH18-61), suite sin editar (CA-16) |
| Modificar de nuevo `cambiar_estado_servicio` | Choque con HU09/HU15 y con quien la use | Guardia por md5, aviso al equipo, reversa (RH18-57) |
| Excepciones usadas para evitar fotos | Menos evidencia comparable | Lista cerrada, registro y conteo; tope pendiente (pregunta 1) |
| Servicios en `en_camino_regreso` al migrar | Quedan bloqueados | Consulta previa de solo lectura (RH18-59) |
| Texto de HU17 en código de otra persona | Conflicto o malentendido | Cambio mínimo y aviso (RH18-101) |
| Fotos con placas, personas o pertenencias | Riesgo de privacidad | Misma política que la inicial; retención pendiente legal (D13) |
| Sin plazo de retención | Acumulación indefinida | Pendiente legal registrado (RH18-88) |
| **Fotos tomadas antes de llegar al sitio (D19, riesgo aceptado)** | La final no refleja el estado en la entrega | Sin geovalla; el tiempo entre `en_camino_regreso` y `cerrada_at` queda consultable para el admin (RH18-89) |
| Tope de excepciones provisional (D15) | Puede ser bajo o alto en la práctica | Constante en un solo lugar, marcada provisional; ajustable; el admin usa el bypass |
| Servicios antiguos o con bypass sin final (D17, D20) | HU19 sin base de comparación | La consulta devuelve `sin_base_inicial` o cero filas y HU19 lo trata como «sin comparación» |

**Detenido. Espero tu aprobación de `requirements.md` antes de pasar a `design.md`.**
