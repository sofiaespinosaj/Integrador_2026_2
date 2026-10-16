# HU13 — Requisitos (Fase 1)

**HU13 (Must Have).** Como conductor, quiero tomar fotografías guiadas desde ángulos definidos antes de mover el vehículo, para documentar el estado físico de la unidad.

Base: `diagnostico.md` (adendas §8 y §10). Estado de cada requisito: **Falta** (no existe), **Parcial** (existe algo reutilizable) o **Hecho**.

## 0. Alcance y honestidad sobre la «visión por computadora»

- La calidad se mide con **métricas clásicas y deterministas** (nitidez, exposición, resolución, orientación). **No se entrena ni se usa ningún modelo de IA ni servicio externo.**
- La app **no verifica** que en la foto de «trasera» realmente se vea la trasera. El encuadre lo guía la silueta y lo confirma el conductor.
- **Fuera de alcance** (solo ganchos): kilometraje desde el tablero (HU14), detección de daños y reporte (HU15), aceptación del cliente y candado hacia `en_camino_lavadero` (HU15), fotos finales y comparación (HU18/HU19), fotos del lavado (HU16/HU17), chat y push (HU23), pantalla de administración.
- Esta HU **no cambia** la matriz de HU09 ni `cambiar_estado_servicio`, ni toca `legal/`.

## 1. Plantilla de ángulos

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-01 | La plantilla de ángulos **será un dato** versionado (identificador estable, etiqueta en español, instrucción corta, obligatorio/opcional, silueta, orden y **orientación esperada: `apaisada`, `vertical` o `cualquiera`**), no condicionales dispersos. La orientación se evalúa por ángulo; **no existe una regla global de relación de aspecto**. | Falta |
| RF-02 | La plantilla inicial **incluirá** 13 ángulos con estos identificadores: `frontal` («Frente»), `trasera`, `lateral_izquierdo`, `lateral_derecho`, `capo`, `tablero`, `rueda_delantera_izquierda`, `rueda_delantera_derecha`, `rueda_trasera_izquierda`, `rueda_trasera_derecha` (**obligatorios**: 10) y `asientos`, `baul`, `habitaculo` (**opcionales**: 3). Orientación esperada propuesta: `apaisada` en frente, trasera, laterales, capó, tablero y habitáculo; `cualquiera` en ruedas, asientos y baúl. La lista y las orientaciones finales son decisión de Credilondon. | Falta |
| RF-03 | Cada ángulo **será aplicable** a `inicial` y `final` (la HU18 reutiliza la misma plantilla). El identificador del ángulo y el tipo de inspección **formarán parte del modelo** desde ya. | Falta |
| RF-04 | La plantilla **tendrá un número de versión** que se guardará en la inspección (`version_plantilla`), para que cambios futuros no reinterpreten inspecciones viejas. | Falta |
| RF-05 | El backend **validará** el identificador del ángulo contra la plantilla. **No habrá CHECK en la base** sobre `angulo`. Un ángulo desconocido responde 400. | Falta |


## 2. Quién y cuándo puede capturar

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-06 | **Cuando** el servicio esté en `inspeccion_inicial` **y** quien pide sea el conductor asignado, el sistema **permitirá** iniciar (o retomar) la inspección `inicial`. | Falta |
| RF-07 | **Si** el servicio no está en `inspeccion_inicial`, **o** quien pide no es su conductor asignado, **entonces** el sistema **rechazará** capturar. Ajeno o inexistente → **404** (nunca 403). Estado incorrecto → 409 con mensaje en español. | Falta |
| RF-08 | El botón «Iniciar inspección» **llamará** a `POST /servicios/:id/transicion` (`en_camino_recogida → inspeccion_inicial`). **No** se modifica la matriz ni `cambiar_estado_servicio`. Las políticas pendientes bloquean **solo** esta transición (reglas globales). | Parcial (endpoint existe; la app no lo usa) |
| RF-09 | Captura, confirmación y cierre de una inspección **ya iniciada** **llevarán** `@PermitePoliticasPendientes()` para no dejar el vehículo del cliente a medias. El `EstadoCuentaGuard` **seguirá aplicando**. | Falta |
| RF-10 | La app **no ofrecerá** llegar a `en_camino_recogida` (no existe ese botón; fuera de esta HU). Para pruebas, el admin mueve el servicio. | Hecho (fuera de alcance) |

**Criterios.**
- *Dado* un servicio en `inspeccion_inicial`, *cuando* su conductor asignado sube una foto del ángulo `frontal`, *entonces* se guarda y responde `{ aceptable, problemas[] }`.
- *Dado* un servicio en `en_camino_recogida`, *cuando* el conductor intenta subir una foto, *entonces* 409 «La inspección solo se puede hacer cuando el servicio está en inspección inicial».
- *Dado* un servicio de otro conductor o un id inexistente, *cuando* se pide cualquier operación, *entonces* 404 con el mismo cuerpo en ambos casos.

## 3. Validación del archivo

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-11 | **Solo se aceptará JPEG**; el tipo se determinará por la **firma `FF D8 FF`** comprobada a mano (no por extensión ni `Content-Type`). Otro tipo → 415. | Falta |
| RF-12 | El tamaño máximo **será 5 MB** y el número de campos del formulario **estará acotado**, fijados en el interceptor de subida. Excederlo → 413. | Falta |
| RF-13 | **Si** el archivo no se puede decodificar o supera los límites de resolución/memoria del decodificador (**6 MP** y 160 MB, un solo valor en `umbrales-calidad.ts`; exactamente 6 MP se acepta y más se rechaza por la cabecera, antes de decodificar), **entonces** el sistema lo **rechazará** (422 `FOTO_FUERA_DE_LIMITES`) sin guardarlo. | Falta |
| RF-14 | **Antes de guardar**, el servidor **eliminará** los segmentos APP1/EXIF del JPEG recorriendo sus segmentos, **sin recodificar**, para no depender de la app. | Falta |
| RF-15 | La app **comprimirá** la foto (JPEG, lado largo máx. ~1600 px) y **quitará** el EXIF antes de subir. | Parcial (`expo-image-manipulator` ya instalado y usado en HU03) |
| RF-15b | La app **aplicará la rotación a los píxeles** antes de subir (captura con `skipProcessing: false` y re-codificación con `manipulateAsync`), de modo que el JPEG llegue **sin etiqueta de orientación EXIF** y con los píxeles en el sentido correcto. El servidor **mide los píxeles tal cual llegan**. **Si** el JPEG trae una orientación EXIF distinta de «normal» (≠ 1), **entonces** el servidor lo **rechazará** (422, falla dura «La foto llegó girada. Vuelve a tomarla.»), porque quitar la etiqueta sin girar los píxeles dejaría la foto mal orientada para siempre. Verificado en el código: `expo-image-manipulator` en iOS corrige la orientación (`ImageFixOrientationTransformer`); en Android su código no la trata explícitamente, por lo que se confirma con prueba manual en celular y con la defensa del servidor. | Falta |

## 4. Calidad de imagen (métricas clásicas)

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-16 | El backend **medirá** por toma: **nitidez**, **exposición** (% de píxeles muy oscuros y muy claros), **resolución** (lado largo y corto) y **orientación** (relación ancho/alto frente a la orientación esperada del ángulo). La nitidez se mide sobre una imagen en gris reducida a un **tamaño de trabajo fijo** (lado largo 1024 px, porque la varianza del Laplaciano depende de la resolución) y **por zonas**: se divide en teselas, se calcula la varianza del Laplaciano de cada una y la métrica es un **percentil alto** de esas varianzas (no una sola varianza global), para que un capó liso blanco o negro bien enfocado no se marque como borroso. | Falta |
| RF-17 | Los umbrales **vivirán en un solo lugar** (configuración del módulo de calidad) y serán **provisionales** hasta calibrar con ~30 fotos reales aportadas por la titular (fuera del repositorio). | Falta |
| RF-18 | El resultado **será** `{ aceptable: boolean, problemas: string[] }` con textos en español claros. Las métricas se **guardan** en `metricas` (jsonb). | Falta |
| RF-19 | Habrá **fallas duras**: archivo no JPEG, corrupto o fuera de los límites del decodificador, demasiado grande, JPEG con orientación EXIF ≠ normal o resolución muy baja. Una falla dura **se rechaza sin guardar nada** (ni fila ni objeto) y el conductor debe repetir. Las demás son **advertencias**: la toma se guarda con `aceptable = false` y se puede confirmar con registro. | Falta |
| RF-20 | El decodificador **no se ejecutará sin tope** de concurrencia si la medición lo requiere (se define tras medir el costo con fotos de 1600–1920 px). | Falta |

**Tabla de casos de calidad** (valores **provisionales**, se calibrarán; «px» = lado largo/corto de la imagen subida):

| Caso | Condición provisional | Tipo | Texto al conductor | `aceptable` |
|---|---|---|---|---|
| Nítida y bien expuesta | nitidez ≥ 60 (percentil 95 provisional de las varianzas por tesela, tamaño de trabajo 1024 px); oscuros ≤ 40 %; claros ≤ 25 %; lado largo ≥ 1280 px; orientación acorde con el ángulo | — | (sin problemas) | true |
| Borrosa (también con textura) | nitidez < 60 (incluye una imagen cuyo detalle nítido ocupa menos del 5 % de las teselas: limitación conocida, a revisar en la calibración) | Advertencia | «Se ve borrosa. Sostén firme el celular y repite.» | false |
| Oscura | píxeles con luminancia < 20 en > 40 % | Advertencia | «Está muy oscura. Busca más luz o enciende el flash.» | false |
| Quemada (contraluz) | píxeles con luminancia > 235 en > 25 % | Advertencia | «Tiene demasiada luz o contraluz. Cambia el ángulo.» | false |
| Pequeña | **lado largo** entre 800 y 1279 px | Advertencia | «Acércate un poco o toma la foto con más resolución.» | false |
| Muy pequeña | **lado largo** < 800 px | **Falla dura** | «La foto es muy pequeña. Vuelve a tomarla.» | false |
| Orientación incorrecta | según la **orientación esperada del ángulo**: `apaisada` y ancho/alto < 1,1; `vertical` y ancho/alto > 1/1,1; `cualquiera` nunca falla | Advertencia | «Gira el celular en horizontal.» o «Gira el celular en vertical.» | false |
| Superficie lisa nítida o con un borde nítido aislado (capó bien enfocado) | pocas teselas con borde; el percentil alto sigue superando el umbral por un borde, un reflejo o un emblema | — | (no debe marcarse borrosa) | true |
| Sin detalle (superficie lisa y sin ningún borde, o tapada) | máxima varianza de teselas < 1 (sin nada que enfocar) | Advertencia | «No se distingue detalle. Acércate o muestra otra parte.» | false |
| Orientación EXIF presente (≠ normal) | etiqueta de orientación ≠ 1 en el JPEG | **Falla dura** (422) | «La foto llegó girada. Vuelve a tomarla.» | false |
| Archivo corrupto | no decodifica | **Falla dura** | «No pudimos leer la foto. Vuelve a tomarla.» | false |
| No es imagen | firma ≠ `FF D8 FF` | **Falla dura** (415) | «El archivo no es una foto válida.» | false |
| Demasiado grande | > 5 MB | **Falla dura** (413) | «La foto pesa demasiado. Vuelve a tomarla.» | false |

Pruebas de **bordes** de cada umbral (justo debajo, igual y justo encima) con imágenes sintéticas generadas por código; **sin fotos reales en el repositorio**. Las pruebas de nitidez incluyen **superficie lisa nítida** (no debe marcarse borrosa), **borrosa con textura** (debe marcarse) y **borde nítido aislado** sobre fondo liso. Una prueba con un **JPEG sintético con orientación EXIF y GPS** comprueba que se rechaza si la orientación es ≠ 1 y que, con orientación normal, se guarda sin el segmento EXIF. En la **calibración** con las fotos de la titular se incluirán carros de **colores lisos**.

## 5. Confirmación humana y cierre

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-21 | **Cuando** una toma sea aceptable, el conductor podrá **confirmarla** («Se ve clara»); se guardan `confirmada_por` y `confirmada_at` (hora del servidor). | Falta |
| RF-22 | **Cuando** una toma tenga advertencias (no fallas duras), el conductor podrá confirmarla **solo con confirmación explícita**; se guarda `con_advertencias = true` y los `problemas`. | Falta |
| RF-23 | **Si** la toma tiene falla dura, **entonces** el sistema **no la guardará** (RF-19), por lo que nunca habrá una foto con falla dura que confirmar. | Falta |
| RF-24 | Mientras la inspección esté **en curso**, el conductor podrá **repetir** la toma de un ángulo, esté confirmada o no: se crea una **nueva fila** con `intento + 1` y la vigente pasa a `reemplazada` (el historial se conserva). Una toma no confirmada también puede **descartarse**. Al cerrar, las tomas subidas sin confirmar pasan a `descartada`. | Falta |
| RF-25 | **Cuando** todos los ángulos obligatorios estén confirmados, el conductor podrá **cerrar** la inspección: `estado = cerrada`, `cerrada_por`, `cerrada_at` (servidor). Con obligatorios pendientes → 409 con la lista de los que faltan. | Falta |
| RF-26 | Una inspección **cerrada** no admite más fotos ni reemplazos. **Reabrir** solo con intervención del administrador (fuera de esta HU). | Falta |
| RF-27 | El cierre de la HU13 **no equivale** a la confirmación del reporte de IA (HU15); **no se reutilizan** `confirmado_conductor_at`, `aceptado_cliente_at` ni columnas de IA/kilometraje. | Falta |

**Criterios.**
- *Dado* una foto borrosa, *cuando* el conductor pulsa «Confirmar», *entonces* la app pide confirmación explícita («Se ve borrosa, ¿usar de todas formas?») y, al aceptar, se registra `con_advertencias = true`.
- *Dado* 9 de 10 obligatorios confirmados, *cuando* cierra, *entonces* 409 «Faltan: Trasera».
- *Dado* una inspección cerrada, *cuando* se sube otra foto, *entonces* 409.

## 6. Evidencia inalterable e idempotencia

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-28 | Una foto **confirmada** no podrá modificarse (campos de evidencia) ni borrarse, **ni siquiera con la llave de servicio**; solo cambiará a `reemplazada` por el flujo previsto. Lo garantiza un **trigger** en la base. **El candado no rompe el `ON DELETE CASCADE`**: borrar un servicio (o una inspección) con fotos confirmadas debe seguir funcionando (limpieza de `test:hu13`, `probar-flujo-hu33.mjs` y futuras limpiezas); un `DELETE` directo sobre una foto o una inspección sí falla. También queda bloqueado el `TRUNCATE`. | Falta |
| RF-29 | Habrá **un único registro vigente** por (`inspeccion_id`, `angulo`) (índice único parcial) con intentos ordenados. | Falta |
| RF-30 | Cada toma llevará una **clave generada por la app (UUID)**, guardada con **restricción única** (`inspeccion_fotos.clave_toma`). Reintentar la misma subida con la misma clave **no duplica** la toma y responde el resultado ya guardado; una clave nueva es una toma nueva. | Falta |
| RF-31 | La hora de cada foto, confirmación y cierre **la pone el servidor**; la app no usa el reloj del teléfono en estas pantallas. | Falta |
| RF-32 | Retomar tras abandonar a mitad **reanudará** desde el avance guardado, sin duplicar tomas. | Falta |

## 7. Almacenamiento privado y acceso

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-33 | Las fotos **vivirán en un bucket privado nuevo**, sin políticas de subida para usuarios; el backend sube con la llave de servicio. | Falta |
| RF-34 | `inspeccion_fotos.foto_url` **guardará la ruta opaca** del bucket (documentada con `COMMENT ON COLUMN`), **nunca una URL**. Los nombres de objeto serán identificadores opacos (sin placa ni nombre). | Falta |
| RF-35 | La lectura **será por URL firmada de vida corta** emitida por el backend, solo al conductor asignado o al administrador. | Falta |
| RF-36 | **Sin datos personales** (placas, rutas, nombres de archivo) en logs ni mensajes de error. | Falta |
| RF-37 | Los objetos del bucket **no se borran** con el `ON DELETE CASCADE` de `servicios`: se documenta el riesgo de huérfanos y se propone tarea de limpieza (retención = decisión de negocio). | Falta |

## 8. Seguridad de las tablas (cierre del hueco existente)

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-38 | `anon` y `authenticated` **no tendrán** INSERT/UPDATE/DELETE/TRUNCATE sobre `inspecciones` ni `inspeccion_fotos`. | Falta |
| RF-39 | Se **eliminarán** las políticas de escritura de `authenticated` (`participantes_actualizan_inspeccion`, `conductor_sube_fotos`) y la de lectura de participantes (`participantes_ven_fotos`); toda escritura va por el backend. | Falta |
| RF-40 | `SELECT` solo para el conductor asignado del servicio y el administrador. **El cliente no ve nada**. `admin_todo` pasa a solo `SELECT`. | Falta |
| RF-41 | La migración **traerá verificación** (JSON `todo_ok`: token de cliente y de otro conductor no leen ni escriben) y **reversa**, y dejará funcionando `probar-flujo-hu33.mjs` sin editarlo. | Falta |

## 9. Tabla de acceso a las fotos

`E1` = servicio antes de `inspeccion_inicial`; `E2` = en `inspeccion_inicial`; `E3` = después. «404» = ajeno o inexistente.

| Rol | Operación | E1 | E2 (en curso) | E2 (inspección cerrada) | E3 |
|---|---|---|---|---|---|
| **Conductor asignado** | Subir | 409 | ✔ (200/201) | 409 | 409 |
| | Listar / ver (URL firmada) | ✔ (vacío) | ✔ | ✔ | ✔ |
| | Confirmar | 409 | ✔ (falla dura → 422) | 409 | 409 |
| | Cerrar | 409 | ✔ si obligatorios completos; si no 409 | 409 | 409 |
| | Borrar | ✘ (sin ruta; sin permiso en la base) | descartar solo **no confirmada** | ✘ | ✘ |
| **Otro conductor** o servicio inexistente | Cualquiera | 404 (mismo cuerpo) | 404 | 404 | 404 |
| **Cliente (dueño u otro)** | Cualquiera | **403 por rol** (`RolesGuard`) | 403 | 403 | 403 (la HU15 abrirá su lectura) |
| **Administrador** | Subir / confirmar / cerrar / borrar | **403** (sin permiso de escritura) | 403 | 403 | 403 |
| | Listar / ver | ✔ (solo lectura) | ✔ | ✔ | ✔ |
| **Anónimo** | Cualquiera | 401 | 401 | 401 | 401 |
| **Acceso directo a la base** (token de usuario) | INSERT/UPDATE/DELETE | ✘ | ✘ | ✘ | ✘ |
| | SELECT | solo conductor asignado y admin | idem | idem | idem |

Aclaraciones: el 404 solo aplica a un conductor; un rol que no es conductor ni admin recibe 403 antes de llegar al caso de uso, y el admin sin permiso de escritura también 403. «cuenta eliminada o desactivada» → aplica el `EstadoCuentaGuard`. «Descartar» solo cambia el estado de una toma **no confirmada** a `descartada`; no borra la fila.

## 10. Pantalla del conductor

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-42 | **Cuando** el servicio activo esté en `en_camino_recogida` o `inspeccion_inicial`, el panel **ofrecerá** «Iniciar inspección» / «Continuar inspección». | Falta |
| RF-43 | La app **mostrará** la lista de ángulos con avance (pendiente / tomada / confirmada / con advertencia) y marcará obligatorios y opcionales. | Falta |
| RF-44 | La **vista de captura** mostrará la silueta superpuesta (vistas de React Native, genéricas y originales, **sin dependencias nuevas**) y la instrucción corta; reutilizará `expo-camera`. | Parcial (`CamaraTarjeta` como patrón) |
| RF-45 | La **revisión** permitirá ver, repetir o confirmar; el **resumen final** permitirá cerrar. | Falta |
| RF-46 | Estados de **carga, error, sin conexión y reintento** visibles; progreso de subida; la foto local no se pierde si la app pasa a segundo plano. | Falta |
| RF-47 | Interfaz: `tipografia` y tokens de `core/ui/tema.ts` (sin hexadecimales), safe area, **nunca `NaN`/`undefined`/`null`**, sin mostrar el rol, todo en español, objetivos táctiles ≥ 44 dp, texto grande y ~320 dp, alto contraste y uso a una mano. | Falta |
| RF-48 | El modal «Próximamente… (HU18)» y «con IA» **se reemplazan** por texto fiel: «captura guiada con revisión de calidad», sin prometer IA entrenada. | Falta |

## 11. Privacidad y cuenta eliminada

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-49 | La app **quitará** el EXIF y el servidor **también** (RF-14); la ubicación y hora relevantes las pone el servidor. | Falta |
| RF-50 | Al anonimizar una cuenta (HU33), las fotos del servicio **se conservan** sin vínculo a la identidad (decisión de negocio; no se cambia HU33). | Pendiente de negocio |
| RF-51 | El **plazo de conservación** y el texto de consentimiento/aviso son **decisión de Credilondon y de la titular**; no se toca `legal/`. | Pendiente de negocio |

## 12. Coexistencia

| ID | Requisito (EARS) | Estado |
|---|---|---|
| RF-52 | **HU09**: sin cambios a la matriz ni a `cambiar_estado_servicio`. **HU25/HU29**: cambios mínimos al panel (`PanelConductor.tsx`, `ModuloInspeccionIA.tsx`, `PanelConductor.fuente.test.ts`), a avisar al responsable. **HU33**: `probar-flujo-hu33.mjs` sigue pasando sin editarlo. **HU15/HU18**: consumirán `inspecciones`/`inspeccion_fotos` sin cambiar el modelo. | Falta |
| RF-53 | `evidencias_lavado` (HU16/HU17) **no se toca**; se anota en el README que su política `conductor_gestiona_evidencias` es `ALL` y permite borrar. | Falta |
| RF-54 | **Limitación conocida y documentada:** la HU13 **no impide** pasar a `en_camino_lavadero` sin una inspección cerrada. Ese candado (reporte aceptado por el cliente) es de la **HU15**. Debe constar en este documento, en `design.md` y en el README. | Falta |
| RF-55 | **Límite de subidas por usuario (no por IP):** un conductor podrá subir como máximo **20 fotos por minuto**; el exceso responde **429 `DEMASIADAS_SUBIDAS`** con `Retry-After`. Además, el **máximo de 8 intentos por ángulo** se valida dentro de la función de la base (409 `DEMASIADOS_INTENTOS`). | Falta |
| RF-56 | **Pertenencia y errores:** el `fotoId` de `url`, `confirmar` y `descartar` debe pertenecer a la inspección del servicio `:id` (si no, **404 `NO_ENCONTRADO`** con el mismo cuerpo); una `claveToma` que llega con otro ángulo u otra inspección responde **409 `CLAVE_TOMA_NO_VALIDA`**; confirmar una toma ya confirmada es **idempotente (200)**; ningún error de la base (incluido `23505`) responde 500. | Falta |
| RF-57 | **Metadatos:** además de quitar `APP1`, `APP13` y `COM`, el servidor **corta todo lo posterior al marcador `EOI`** y comprueba que el JPEG resultante sigue decodificando; lo que se guarda son exactamente esos bytes. | Falta |
| RF-58 | **Compensación de Storage:** si la subida a Storage funciona y el registro en la base falla, el backend **borra el objeto**; si el borrado falla, **avisa** (`HUERFANO_PENDIENTE`, sin rutas) para la limpieza de huérfanos. | Falta |

## 13. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-01 | Las migraciones son **compatibles hacia atrás** (columnas nuevas nulables o con default; sin tocar columnas de IA), con **verificación (`todo_ok`) y reversa**, en LF; md5 de funciones sin `\r`; marcas de tiempo posteriores a `20261012000000`. |
| RNF-02 | **Una sola dependencia nueva: `jpeg-js`**, con versión exacta, previo informe de licencia, mantenimiento y `npm audit`, y límites de resolución y memoria. Ninguna más en el backend ni en la app. |
| RNF-03 | Compatible con **Expo Go**; sin módulos nativos nuevos. |
| RNF-04 | Sin datos personales en logs; nombres de archivo opacos; sin llaves en el repositorio. |
| RNF-05 | **No empeorar la línea base** (diagnóstico §9): app tsc 0 errores / 964 pruebas ok y 3 fallas ajenas / lint 9 errores y 17 advertencias; backend tsc 0 / 2029 ok / oxlint 0 errores y 5 advertencias / e2e 382 ok y 2 fallas ajenas. |
| RNF-06 | Sin modelos de IA ni servicios externos de visión. |
| RNF-07 | Fixtures **generados por código** (nítidas, borrosas, oscuras, quemadas, pequeñas, con EXIF/GPS); ninguna foto real en el repositorio. |
| RNF-08 | Espacio estimado: 8–24 MB por servicio (10–16 fotos × 0,8–1,5 MB); avisar si el plan de Storage no alcanza. |

## 14. Entregas propuestas

1. **E1** — migración (extensión de tablas, bucket, permisos y candado) + backend de subida, validación y cierre, con pruebas; botón «Iniciar inspección».
2. **E2** — captura guiada en la app, revisión y confirmación.
3. **E3** — calibración de umbrales con las fotos de la titular, README y cierre.

## 15. Pendientes de negocio

Lista final de ángulos (Credilondon) · plazo de conservación · uso como evidencia y consentimiento · destino de las fotos al anonimizar · limpieza de objetos huérfanos.
