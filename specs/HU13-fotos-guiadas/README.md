# HU13 — Fotografías guiadas de la inspección inicial

Como conductor, quiero tomar fotos guiadas del vehículo antes de moverlo, con una revisión de calidad en el momento, para dejar evidencia de su estado al recogerlo. **Rama:** `feature/HU13-fotos-guiadas`.

- **Estado:** entrega 1 (datos y backend) **cerrada y verificada**; entrega 2 (app) **hecha, falta la prueba manual con un vehículo (T52)**; entrega 3 (calibración de umbrales, T60–T62) **pendiente de las fotos reales**; este README es T63.
- **Documentos:** [diagnostico.md](diagnostico.md) · [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md) · [avisos-equipo.md](avisos-equipo.md) · [resultado-migraciones.md](resultado-migraciones.md) · [resultado-test-hu13.md](resultado-test-hu13.md) · [sql/](sql/).
- **Cambia la base compartida:** migraciones A, B, C y D **ya ejecutadas** (ver «Base de datos»). `legal/` no se tocó.

## Qué hace

El conductor asignado abre **«Nueva Inspección»** en su panel cuando el servicio está en `en_camino_recogida` (se ofrece «Iniciar inspección», que usa la transición de HU09) o ya en `inspeccion_inicial`. La app muestra la lista de ángulos con su avance; por cada uno el conductor toma la foto con una silueta de guía, la app la prepara, el backend la mide y la guarda, y el conductor la **confirma** («Se ve clara») o la repite. Un ángulo confirmado queda marcado como «hecho» y solo se rehace con el botón «Repetir». Cuando los obligatorios están confirmados, **cierra** la inspección. El avance vive en la base: al reabrir la pantalla se retoma sin duplicar tomas. En la cámara hay un botón **«Linterna»** (enciende la luz del celular; se apaga sola mientras se prepara o sube la foto) y, en los ángulos apaisados con el celular en vertical, un aviso para **girar el celular a horizontal** que explica cómo activar el giro de la pantalla en iPhone o Android (la app no puede leer ese ajuste del sistema).

## Plantilla de ángulos

Es un **dato versionado** (`VERSION_PLANTILLA = 1`, `backend/src/inspecciones/domain/plantilla-angulos.ts`) que el backend entrega a la app; la app no guarda copia. Son **13 ángulos: 10 obligatorios y 3 opcionales**, dibujados con 8 siluetas.

| Obligatorios | Opcionales |
|---|---|
| frontal, trasera, lateral izquierdo, lateral derecho, capó, las 4 ruedas, tablero | asientos, baúl, habitáculo |

La lista y la orientación esperada de cada ángulo son una **propuesta**; la decisión final es de Credilondon. Cambiarla exige subir `VERSION_PLANTILLA` (la inspección guarda con qué versión se cerró). La HU18 (fotos finales) reutiliza la misma lista.

## Cómo valida la calidad (y por qué no usa IA entrenada)

El backend decodifica el JPEG con `jpeg-js@0.4.4` y mide **métricas clásicas y deterministas**: nitidez (varianza del Laplaciano por teselas, percentil alto), exposición (fracción de píxeles muy oscuros o muy claros), resolución (lado largo) y orientación según el ángulo. No usa un modelo entrenado porque: el resultado debe ser **explicable y reproducible** (el conductor ve por qué se avisa), no hay datos etiquetados para entrenar, y evita un proveedor externo y el envío de fotos de clientes a terceros. El proveedor de visión/OCR para HU15 sigue sin decidirse y es independiente de esta HU.

- **Fallas duras** (no se guarda nada): archivo no JPEG, ilegible, fuera de límites, muy pequeño, girado.
- **Advertencias** (se guarda, y el conductor debe aceptarlas de forma explícita para confirmar): borrosa, oscura, quemada, resolución baja, orientación, sin detalle.
- Antes de decodificar se **limpia** el JPEG (sin EXIF/IPTC/comentarios): lo que se mide es exactamente lo que se guarda.
- Límites: 5 MB, **6 MP**, 6000 px por lado, 160 MB de memoria del decodificador.

### Revisión de contenido con visión (¿es un vehículo?)

Las métricas clásicas no saben QUÉ hay en la foto: un teclado nítido y bien iluminado pasaba. Por eso, después de las métricas de calidad, el backend le pregunta a un modelo de visión del proveedor (servicio de Kavanti, API compatible con OpenAI, modelo `deepseek-v4.1-flash`) si la foto es de un vehículo o de una parte de él. Si responde que NO, la toma se guarda con la advertencia aceptable **`NO_ES_VEHICULO`** («No parece un vehículo. Toma la foto del carro.»): no bloquea, igual que los demás avisos.

- **Es una ayuda, no un candado.** Si el servicio está apagado, caído, tarda más de 12 s o responde algo ilegible, la foto sigue su curso sin esta revisión (y solo se registra un código, nunca la llave, la foto ni la respuesta).
- **Qué se envía:** la foto ya LIMPIA (sin EXIF ni GPS) de lado largo máximo 1600 px, codificada en la petición; nada más (ni ids, ni placa escrita, ni datos del cliente). Una falla dura de calidad no envía nada.
- **Configuración** (solo en el backend, `backend/.env`; ver `.env.example`): `VISION_BASE_URL`, `VISION_MODEL`, `VISION_API_KEY`. Sin esas tres, o con `VISION_ACTIVA=false`, queda apagada. La llave NO va en el repositorio ni en la app.
- **Medido el 2026-10-15:** 18 de 18 fotos de carros de internet reconocidas como vehículo, y un teclado dibujado como no vehículo; 1,3 a 8 s por foto (~3 s en promedio), que se suman a la subida.
- **Límites:** reconoce el tipo de objeto, no el ángulo ni el daño; un modelo puede equivocarse (por ejemplo, con un carro muy de cerca o una foto con texto que intente engañarlo), por eso solo avisa. Las fotos salen a un servicio fuera de Colombia (región `ap-southeast-1`): el consentimiento y el aviso de privacidad (RF-51) y si el proveedor guarda o reutiliza las imágenes siguen **pendientes de Credilondon y de la titular**.
- **Para `test:hu13`:** sus imágenes sintéticas no son carros, así que con la revisión activa saldrían con `NO_ES_VEHICULO`. Arranca el backend de la prueba con `VISION_ACTIVA=false`.

### Costo medido de decodificar

Medido con JPEG sintéticos de lo que sube la app (Intel Core i5-10300H, Node 22): el análisis cuesta **108–230 ms (p50) y 122–273 ms (p95)**, ~80 % en la decodificación (JavaScript puro), y bloquea el hilo principal 115–238 ms. Por eso el análisis corre en un **pool de 2 `worker_threads`** (límite de memoria por trabajador, 20 s de tiempo máximo): el bucle de eventos no se bloquea más de 50 ms. Detalle en `design.md` §6.6. Un servidor real puede ser más lento.

### Umbrales y cómo recalibrar

Todos los números viven en `backend/src/inspecciones/domain/umbrales-calidad.ts` (`UMBRALES_CALIDAD`). **Hoy son provisionales** (`UMBRALES_PROVISIONALES = true`). Calibración parcial del 2026-10-15 con 30 fotos (19 de internet, 11 de celular): las 7 fotos buenas de celular, incluidos un carro beige y uno plateado, no dieron falsos avisos de nitidez; `nitidezMin` subió de 60 a **150** con desenfoque simulado, porque no había fotos realmente borrosas. Falta confirmarlo con fotos movidas de verdad y calibrar exposición y resolución con fotos de cámara. El análisis clásico **no** detecta mal encuadre, inclinación ni fotos nocturnas bien iluminadas. Limitación conocida: un carro de color liso puede pasar como nítido, y uno muy blanco o muy negro puede dar avisos de exposición.

Para recalibrar:

1. Reúne fotos reales **fuera del repositorio**, con nombres `buena_*.jpg` y `mala_*.jpg` (incluye carros blancos, negros, plateados y fotos a contraluz).
2. Con el backend compilado, desde `backend/`: `node scripts/calibrar-calidad-hu13.mjs <carpeta> [--orientacion=apaisada|vertical|cualquiera]`.
3. El script reduce cada foto como lo hace la app (lado largo 1600, JPEG 0,8), la mide con el **mismo validador del backend** y muestra métricas, veredicto y si coincide con tu etiqueta. Es **solo lectura**: no copia, sube ni escribe nada, y se niega a leer una carpeta dentro del repositorio.
4. Si las buenas y las malas se separan, propone un `nitidezMin` (media geométrica entre la peor buena y la mejor mala). Revísalo a mano antes de adoptarlo, ajusta `umbrales-calidad.ts` y las pruebas de bordes, y quita «provisional» solo de lo calibrado.

## Endpoints

Módulo `InspeccionesModule`, rutas bajo `/servicios/:id/inspeccion` (`:id` = servicio). Escrituras: conductor asignado. Lecturas: conductor asignado y admin. Cliente → 403; otro conductor o servicio inexistente → el mismo 404. Contratos y códigos de error completos en `design.md` §7.

| Ruta | Qué hace |
|---|---|
| `POST /` | Abre o retoma la inspección (idempotente) |
| `GET /` | Plantilla y avance por ángulo |
| `POST /fotos` | Sube una toma (`file`, `angulo`, `claveToma`); misma `claveToma` = reintento sin duplicar |
| `POST /fotos/:fotoId/confirmar` | «Se ve clara» (con advertencias exige `aceptoAdvertencias: true`) |
| `POST /fotos/:fotoId/descartar` | Descarta una toma sin confirmar |
| `POST /cerrar` | Cierra si los obligatorios están confirmados |
| `GET /fotos/:fotoId/url` | URL firmada de 180 s |

Límites: máximo **8 intentos por ángulo** (validado dentro de la función de la base) y **20 subidas por minuto por conductor**.

## Base de datos

Se **extienden** `inspecciones` e `inspeccion_fotos` (no se crean tablas nuevas ni se tocan las columnas de IA y kilometraje de HU14/15/19). Migraciones en `supabase/migrations/`:

| Migración | Qué hace |
|---|---|
| `…000000_hu13_a_esquema_inspeccion` | Columnas nuevas e índices en `inspecciones` e `inspeccion_fotos` |
| `…000100_hu13_b_candados` | Triggers que protegen la **evidencia incluso con la llave de servicio** (fotos confirmadas inmutables, inspección cerrada no modificable, `TRUNCATE` bloqueado) y las funciones `hu13_registrar_toma` y `hu13_cerrar_inspeccion`; las cascadas por borrado de servicio siguen funcionando |
| `…000200_hu13_c_permisos_y_politicas` | La app solo **lee** (conductor asignado y admin); el cliente deja de leer estas tablas; `anon` pierde todo privilegio sobre ellas |
| `…000300_hu13_d_bucket_privado` | Bucket privado `inspecciones-fotos`, sin políticas de usuario |

Las fotos se guardan con ruta opaca `<inspeccion_id>/<uuid>.jpg` y se leen solo por URL firmada de 180 s emitida por el backend (la llave de servicio nunca sale del backend).

## Relación con otras HU

- **HU09:** sin cambios a la matriz ni a `cambiar_estado_servicio`. «Iniciar inspección» usa su transición `en_camino_recogida → inspeccion_inicial`.
- **HU25 / HU29 (panel del conductor):** cambios mínimos a `PanelConductor.tsx` (el botón «Nueva Inspección» navega a `/inspeccion/<id>`), `ModuloInspeccionIA.tsx` (un subtítulo) y `PanelConductor.fuente.test.ts`.
- **HU33 (eliminación de cuenta):** `probar-flujo-hu33.mjs` sigue pasando sin editarlo (107/107). El borrado de un servicio sigue funcionando por cascada pese a los candados. `cuenta.controller.ts` recibió un cambio de una línea para que los límites de HU34/35 no corten esa prueba.
- **HU15:** consumirá `inspecciones` e `inspeccion_fotos` sin cambiar el modelo (lee las fotos confirmadas). **El cliente ya no lee estas tablas directamente**: la HU15 deberá abrir su lectura por backend o por una política nueva.
- **HU18 (fotos finales):** reutiliza la misma plantilla de ángulos.

## Notas y limitaciones conocidas

1. **RF-54 — sin candado hacia el lavadero.** La HU13 **NO impide** que el servicio pase a `en_camino_lavadero` sin una inspección cerrada. Ese candado (reporte aceptado por el cliente) es de la **HU15**. Hoy tampoco existe el botón de la app para llegar a `en_camino_recogida`.
2. **Observación para HU16/HU17.** La tabla `evidencias_lavado` tiene la política `conductor_gestiona_evidencias` con `ALL`, que **permite al conductor borrar** evidencias. No se tocó.
3. **Objetos huérfanos de Storage.** El `ON DELETE CASCADE` borra filas, **no objetos** del bucket: pueden quedar fotos de clientes sin fila que las referencie. Se detectan con `backend/scripts/limpiar-huerfanos-hu13.mjs`: lista los objetos sin fila (solo lectura) y, con `--confirmo`, los borra. Solo toca objetos con la forma de ruta opaca.
4. **Servicio cancelado con inspección en curso.** La inspección, sus filas y sus objetos **permanecen** (cancelar no borra evidencia) y no se cierra sola. Entra en la decisión de retención.
5. **Limitador de subidas en memoria.** Los 20 por minuto por conductor se reinician con el contenedor y no se comparten entre instancias; hoy hay una sola.
6. **Rotación de la foto.** La app re-codifica la foto sin EXIF, aplicando la rotación; que salga derecha en Android e iOS solo se confirma con la prueba manual (T52). Si la foto llega con una etiqueta EXIF de rotación distinta de 1, el servidor la rechaza con `FOTO_GIRADA`.
7. **Espacio.** ~8–24 MB por servicio; a 500 servicios al mes son ≈ 4–12 GB/mes: revisar el plan de Supabase Storage antes del piloto.

## Pendiente de Credilondon y de la titular (no es código)

- **Plazo de retención** de las fotos y qué pasa con los servicios cancelados con inspección.
- **Texto de consentimiento / aviso** al conductor y al cliente (`legal/` no se tocó).
- **Destino de las fotos al anonimizar una cuenta** (HU33): la propuesta es conservarlas sin vínculo a la identidad.
- **Lista final de ángulos** y su orientación.

## Cómo probar

Desde `backend/` (la base es **compartida**: ver las reglas en `tasks.md` antes de ejecutar nada):

- `npm run test:hu13 -- --prueba-en-seco` (solo lectura) y luego `-- --confirmo` (flujo completo con cuentas `hu13-<corrida>-N@example.com`, que limpia al terminar). Última corrida: **66/66** (`resultado-test-hu13.md`).
- `npx vitest run` (pruebas unitarias y de contrato) y `npx tsc --noEmit`, en `backend/` y `frontend/`.
- **Prueba manual en el teléfono (T52):** con un servicio en `en_camino_recogida` asignado al conductor, abrir «Nueva Inspección», tomar las fotos, comprobar la **orientación** de cada una, el estado «hecho» y «Repetir», retomar a mitad, sin red y con el permiso de cámara negado.
