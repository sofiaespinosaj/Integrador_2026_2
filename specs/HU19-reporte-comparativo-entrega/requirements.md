# HU19 — Requisitos (Fase 2)

**HU19 (ampliada, Product Backlog v2.3, Must Have):** como cliente y conductor, queremos un reporte comparativo automatizado por IA entre el estado inicial y el final del vehículo, que el conductor audite y el cliente valide al recibirlo, para prevenir disputas y dejar constancia de la entrega del vehículo.

Esta historia **absorbe lo que antes era la HU20 de retorno y validación**. En el backlog vigente la HU20 es «Registro de Lavadero Aliado y Catálogo de Servicios» (migración `20261022000000_hu20_registro_lavadero.sql`, que no se toca). **Todo lo de esta historia se llama «HU19»**: migraciones, specs, ramas y SQLSTATE `H19xx`.

**Versión:** 3 (2026-10-23). Basada en [diagnostico.md](diagnostico.md) y en las decisiones de Sofía del 2026-10-23 (D1–D17, sección 2).

### Registro de cambios

| Versión | Cambios |
|---|---|
| 1 | Primera versión. |
| 3 | Alcance de la IA **por cuenta** con `COMPARATIVO_IA_CLIENTES_PERMITIDOS` (RH19-31b, RH19-34, CA 4 y 42); la decisión es por servicio al crear el reporte y reutiliza `ia_apagada`. El criterio 32 (sin respuesta) queda solo como prueba unitaria con reloj inyectado. |
| 2 | Aprobada con ajustes. (a) FK `reporte_inicial_id` y `hallazgo_inicial_id` **sin acción de borrado** (NO ACTION) y CHECK de un solo sentido; prueba de borrado en cascada (RH19-83, CA 41). (b) **La lectura (`GET`) no crea el reporte**: solo el barrido y el `POST` de la app (RH19-10). (c) `hu19_senal_cobro` añade `entregado_por_bypass` (RH19-54, CA 37). (d) Migraciones: marcas de tiempo verificadas contra las ramas remotas y md5 vigente por consulta previa (design §9). (e) **Cambio de D1:** la IA SÍ se usará en dev y demo con el proveedor `VISION_*` actual sin esperar a Kavantic; la respuesta de Kavantic y los textos legales pasan a ser condición previa de **uso con datos de usuarios reales** (regla de proceso, no bloqueo de código); la calibración pasa a ser la primera tarea de 19-A tras el puerto y el adaptador; se redactan, sin editar `legal/`, el párrafo para los textos legales y el aviso en pantalla (RH19-34, RH19-35, RH19-76). (f) Umbrales de calibración los fija Sofía tras los primeros casos reales; `motivo_resolucion` queda como punto de revisión legal. Preguntas P1, P2, P3 resueltas en sí. |
 Notación: EARS («cuando… el sistema…»). Estado de cada requisito: **Falta** (todo lo de HU19 es nuevo) o **Hecho** (lo que HU18/HU15/HU11-12 ya cubren). Se implementa en dos bloques: **19-A** (reporte comparativo + auditoría del conductor) y **19-B** (consulta y validación del cliente, GPS de regreso y entrega).

---

## 1. Contexto y alcance

1. Cuando el conductor cierra la **inspección final** (HU18), el sistema genera un **reporte comparativo** por ángulo entre las fotos iniciales y las finales. Con la IA encendida lo propone un modelo de visión; con la IA apagada o caída lo arma el conductor a mano (modo manual).
2. El reporte es **borrador** hasta que el **conductor** lo audita, corrige y confirma. Recién entonces lo ve el **cliente**, junto al reporte inicial aceptado, y lo **valida** (con o sin observaciones) o **registra su desacuerdo**, que se escala al administrador.
3. El servicio **no puede pasar a `vehiculo_entregado`** (rol conductor) sin reporte validado por el cliente o resuelto por el administrador. Lo ejecuta el conductor.
4. **GPS de regreso:** ya funciona en `en_camino_regreso` (HU11/HU12); HU19 solo exige comprobarlo (prueba manual obligatoria, §8).
5. **El alcance termina en `vehiculo_entregado`.** El cierre a `servicio_finalizado` es de HU22, tras el pago de HU21 (ver §3 y la sección «Contrato con HU21» de [design.md](design.md)).
6. **La IA nunca da el veredicto final de un daño.** Todo lo que el cliente ve fue confirmado por una persona.
7. **Supuestos de modelo:** se reutilizan `inspecciones`, `inspeccion_fotos`, `inspeccion_excepciones`, `hu18_comparativo_final` y `reportes_estado_inicial`/`reporte_hallazgos` **sin cambiar su esquema**. Tablas nuevas con FK `on delete cascade` y sin FK a `auth.users` (regla HU33).

---

## 2. Decisiones del equipo (Sofía, 2026-10-23)

| ID | Decisión | Efecto |
|---|---|---|
| **D1** | Proveedor externo: la IA va **apagada por defecto** (`DANOS_IA_ACTIVA=false`); encenderla depende **solo del `.env`**, sin cambios de código. Las pruebas usan el detector simulado; nunca llamadas reales por defecto. Antes de activarla debe cumplirse una **tarea de calibración del prompt nuevo con casos reales** (como HU15), que es la **primera tarea de 19-A** tras el puerto y el adaptador. **Cambio (2026-10-23):** la IA **sí se usará en desarrollo y demostración** con el proveedor `VISION_*` actual, sin esperar a Kavantic. La respuesta de Kavantic y los textos legales son **condición previa de uso con datos de usuarios reales** (regla de proceso): mientras estén pendientes, la IA se usa **solo con fotos de prueba y cuentas propias**. | RH19-30 a RH19-35, RH19-76 |
| **D2** | **Modo manual: sí.** El reporte existe sin IA (apagada, falla o tope excedido); el conductor marca por ángulo «igual» o registra la diferencia; `generado_por='manual'`; el cliente ve «Revisado por tu conductor, sin análisis automático». | RH19-12, RH19-36 |
| **D3** | **Puerto nuevo `ComparadorEstadoVehiculo`**: 1 llamada por ángulo con 2 imágenes, topes propios, reutilizando el cliente HTTP y la configuración `VISION_*`. No se reutiliza `danos-v4` ni su cruce por celda. | RH19-14, RH19-30 |
| **D4** | **Porcentaje = ángulos sin cambios / ángulos comparables**, calculado tras la auditoría, siempre con la cobertura; sin porcentaje si no hay ángulos comparables. Se guarda aparte el porcentaje crudo de la IA para medir correcciones. | RH19-20 a RH19-23 |
| **D5** | **Preexistente** = cruce por ángulo con el reporte inicial **aceptado**, confirmado por el conductor (`hallazgo_inicial_id`); la IA nunca lo declara. Sin reporte aceptado (bypass del administrador): advertencia «sin base de preexistentes». Los hallazgos aceptados con `no_coincide` cuentan, marcados «el cliente tenía observaciones». | RH19-24 a RH19-27 |
| **D6** | **Desacuerdo:** escala al administrador, bloquea la entrega, **una sola ronda**, comentario obligatorio. El silencio no es aceptación. Riesgo operativo documentado: el conductor queda esperando al administrador, que resuelve con motivo ≥ 10 caracteres. | RH19-45 a RH19-48, R2 |
| **D7** | **Entrega:** la ejecuta el conductor tras `validado_cliente` o `resuelto_admin`. Sin transición automática. | RH19-50 |
| **D8** | **Candado ES426** en migración propia, **de última**, tras desplegar el backend; con bypass del administrador con motivo. Avisos a HU09, HU15, HU18 y HU22 en `avisos-equipo.md`. | RH19-51 a RH19-55 |
| **D9** | **Texto libre permitido (≤ 500)** y extensión de `anonimizar_cuenta` como hizo HU15-D, con guard de md5 propio y reversa. HU33 es de Sofía: no hay a quién avisar. | RH19-80 a RH19-82 |
| **D10** | **Plazo** igual que HU15: «sin respuesta» se calcula al leer (24 h desde la confirmación), sin cambio de estado y sin aceptación automática. | RH19-49 |
| **D11** | **Disparo** al cerrar la final: idempotente, asíncrono, enganchado **desde el módulo nuevo** sin editar archivos de la inspección final (respeta CA-5 y CA-25 de HU18). | RH19-10, RH19-11 |
| **D12** | Numeración: todo es «HU19». No se toca `docs/backlog/product-backlog.md` (es la v1; la fuente de verdad es el `.docx` del equipo). | §0 |
| **D13** | **Dos PR secuenciales**: 19-A en `feature/HU19-reporte-comparativo-entrega`; 19-B en una rama derivada una vez mergeado 19-A (`feature/HU19-b-validacion-entrega`). | design §9 |
| **D14** | **PDF fuera de alcance.** Se registra como mejora en el [README](README.md). | §17 |
| **D15** | Integración: Sofía abre Docker, recrea el contenedor y corre las pruebas de integración; Claude **no las ejecuta**. Queda la tarea de baseline de integración en `tasks.md`. | §16 |
| **D16** | Historias vecinas: **HU21** (Natalia, pasarela de pago) depende de HU19: el cobro solo se habilita cuando el cliente aprueba el reporte final y se confirma la entrega. **HU22** (Natalia, cierre automático a `servicio_finalizado`) depende de HU21. | §3 |
| **D17** | **Contrato con HU21** (señales exactas y cómo consultarlas) definido en `design.md`; HU19 no implementa nada de pago. | design §12 |

**Propuestas de diseño confirmadas por Sofía en la revisión de la Fase 2:** P1 interruptor propio `COMPARATIVO_IA_ACTIVA` y marca `COMPARATIVO_PROMPT_CALIBRADO` (RH19-31, RH19-32); P2 disparo con barrido periódico más `POST` de la app, **sin crear en la lectura** (RH19-10); P3 `anonimizar_cuenta` en el bloque 19-A, no en 19-B (RH19-80).

---

## 3. Frontera con otras HU

| HU | Relación |
|---|---|
| **HU11/HU12** (GPS) | Ya cubren `en_camino_regreso`. HU19 no cambia código de GPS; solo prueba manual (RH19-60). |
| **HU13** (inspección) | No se toca. HU19 lee tomas por la función de HU18. La revisión de contenido (`revisaContenido`) de las finales **sigue apagada** (CA-5). |
| **HU15** (reporte inicial) | Se **lee** el reporte aceptado para la lista de preexistentes. Se reutilizan piezas puras (saneador, bandas, `TIPOS_DANO`, límite por usuario, notificaciones). El patrón de estados, candados y funciones es el de HU15. Se amplía el CHECK de `notificaciones.tipo` y se extiende `anonimizar_cuenta`. |
| **HU18** (inspección final) | Entrega la final cerrada, las excepciones y `hu18_comparativo_final`. HU19 **no edita** archivos de la inspección final. ES426 se suma a ES425. |
| **HU21** (pago, Natalia) | Consume dos señales de HU19 (design §12). HU19 no implementa pago. |
| **HU22** (cierre a `servicio_finalizado`, Natalia) | Fuera de alcance. Depende de HU21. |
| **HU23** (chat) | Sin cambios: `vehiculo_entregado` sigue activo (`reglas-chat.ts:4-14`). |
| **HU26** (panel admin) | HU19 deja los datos y una lectura por servicio; **no** construye el panel. |
| **HU33** (cuenta) | Se extiende `anonimizar_cuenta`. |
| **HU14, HU22** | No se tocan. |

---

## 4. Modelo (resumen; detalle en design §2)

| Entidad | Contenido |
|---|---|
| `reportes_comparativos` | Uno por servicio. Estado, modo (`ia`\|`manual`), enlace a la final, a la inicial y al reporte inicial aceptado (o nulo), porcentajes, cobertura, confirmación del conductor, respuesta del cliente, escalado y resolución. |
| `comparativo_angulos` | Una fila por ángulo evaluado: `resultado` (de `hu18_comparativo_final`), fotos, motivo de la excepción, estado del análisis de IA, marca del conductor. |
| `comparativo_diferencias` | Una por diferencia: lo que dijo la IA (inmutable), lo que quedó tras la auditoría, categoría, enlace al hallazgo inicial, comentarios. |

Estados del reporte: `generando` → `borrador_ia` \| `borrador_manual` → `confirmado_conductor` → `validado_cliente` \| `con_desacuerdo` → `resuelto_admin`.

---

## 5. Requisitos funcionales — 19-A

### 5.1 Generación (D2, D3, D11)

| ID | Requisito | Estado |
|---|---|---|
| RH19-01 | **Cuando** exista una inspección final **cerrada** de un servicio en `en_camino_regreso` y aún no haya reporte comparativo, el sistema **creará uno** (idempotente: uno solo por servicio). | Falta |
| RH19-02 | El sistema obtendrá los ángulos con `hu18_comparativo_final` (13 ángulos de la plantilla v1) y guardará, por ángulo, `resultado`, `foto_inicial_id`, `foto_final_id` y `excepcion_motivo` como **instantánea** al crear el reporte. | Falta |
| RH19-03 | **Si `hu18_comparativo_final` no devuelve filas** (final no cerrada o inexistente, p. ej. bypass del administrador), el sistema **no creará reporte** y la vista dirá «Sin comparación». Nunca fallará. | Falta |
| RH19-04 | Solo los ángulos `comparable` se comparan. Los `no_comparable` muestran el motivo de la excepción (lista cerrada de HU18) y los `sin_base_inicial` se indican como tales. **El sistema no inventará una comparación donde falta un lado.** | Falta |
| RH19-05 | Cuando la IA esté activa, el reporte nace `generando`; cuando no, nace `borrador_manual` con `motivo_manual` (`ia_apagada`, `fallo_proveedor`, `tiempo_agotado`, `tope_excedido`, `salida_invalida`). | Falta |
| RH19-06 | El análisis de IA corre **fuera de la petición**, con reclamo y vencimiento (lease) en la base, hasta 3 intentos y retoma solo los ángulos pendientes. **El servicio nunca se bloquea por la IA.** | Falta |
| RH19-07 | Si un ángulo falla tras los intentos, el reporte queda `borrador_ia` con `analisis_parcial=true` y ese ángulo se marca `fallido` para que el conductor lo resuelva a mano. Si fallan todos, pasa a `borrador_manual`. | Falta |
| RH19-08 | Cuando la IA esté apagada, el sistema **no enviará fotos a nadie** ni consultará un proveedor. | Falta |
| RH19-09 | La creación **no cambia** el estado del servicio ni escribe en `inspecciones`, `inspeccion_fotos` ni `inspeccion_excepciones`. | Falta |
| RH19-10 | El reporte se crea por **dos caminos idempotentes, ambos del módulo nuevo**: (a) un barrido periódico de servicios en `en_camino_regreso` con final cerrada y sin reporte; (b) el `POST` del conductor desde la app al abrir el reporte. **El `GET` nunca crea el reporte** (sin reporte responde 404 `REPORTE_NO_ENCONTRADO`); a lo sumo retoma el análisis de un reporte ya existente en `generando` con reclamo vencido. No se edita `cerrar-inspeccion-final.use-case.ts` ni ningún archivo propio de la inspección final. | Falta |
| RH19-11 | El barrido y el análisis sobreviven a un reinicio del backend: se retoman al arrancar y por el barrido. | Falta |
| RH19-12 | En modo manual el conductor marca cada ángulo comparable como «igual» o registra una o más diferencias (tipo del enum de HU15, comentario opcional). | Falta |

### 5.2 Puerto de comparación (D3)

| ID | Requisito | Estado |
|---|---|---|
| RH19-14 | El sistema tendrá un puerto `ComparadorEstadoVehiculo` con una operación por ángulo que recibe **dos imágenes** (A = inicial, B = final) y devuelve el texto crudo del modelo o una causa de fallo. Un adaptador compatible con OpenAI reutiliza el cliente HTTP y `VISION_*`; un adaptador simulado sirve para las pruebas. | Falta |
| RH19-15 | El prompt será **fijo del servidor**, con versión propia (`comparativo-v1`) guardada en el reporte. Las imágenes y su texto se tratan como datos, nunca como instrucciones. | Falta |
| RH19-16 | Lo que se envía por llamada: el prompt, las etiquetas «A» y «B» y las dos imágenes ya limpias (sin EXIF/GPS, lado largo ≤ 1 600 px). **Sin** ángulos en texto libre, ids, rutas, placa ni datos del cliente. | Falta |
| RH19-17 | La salida del modelo es **dato no confiable**: se valida con un esquema estricto (`{"diferencias":[{"tipo","confianza","descripcion"}]}`), se descarta lo que no encaja sin tumbar el resto, se sanea y recorta la descripción a 140, y se aplican topes (10 por ángulo, 60 por reporte). «Cero diferencias» es un resultado válido. | Falta |
| RH19-18 | Topes propios de costo por servicio (llamadas y tokens), independientes de los del reporte inicial; configurables con `COMPARATIVO_*` validadas al arrancar. Al superarlos no se llama más y los ángulos pendientes pasan a manual. | Falta |
| RH19-19 | Trazabilidad por reporte: proveedor, modelo, versión de prompt, llamadas, tokens y hash de cada respuesta. **No se guarda la respuesta cruda, ni imágenes, ni recortes**: solo texto estructurado. | Falta |

### 5.3 Porcentaje de coincidencia (D4)

| ID | Requisito | Estado |
|---|---|---|
| RH19-20 | **Definición:** `porcentaje = (C − N) / C × 100`, con **C** = ángulos `comparable` y **N** = ángulos comparables con al menos una diferencia confirmada de categoría «posible daño nuevo» o «alteración de pintura». Las preexistentes no restan. | Falta |
| RH19-21 | Se calcula **al confirmar el conductor** sobre lo auditado (`porcentaje_final`). El **porcentaje crudo de la IA** (`porcentaje_ia`: ángulos comparables con ≥ 1 diferencia propuesta) se guarda aparte y no se muestra al cliente. En modo manual `porcentaje_ia` es nulo. | Falta |
| RH19-22 | Se muestra siempre con la **cobertura** (`C / ángulos exigidos`, donde exigidos = comparables + no comparables) y con los ángulos no comparados. Si `C = 0` **no hay porcentaje** («No se pudo comparar»); nunca 0 % ni 100 %. | Falta |
| RH19-23 | La app explica al usuario, en una frase: «De los N ángulos que pudimos comparar, M quedaron igual que cuando recibimos tu vehículo.» Mientras es borrador, el conductor ve el porcentaje como **provisional** y el cliente no ve ninguno. | Falta |

### 5.4 Clasificación y preexistentes (D5)

| ID | Requisito | Estado |
|---|---|---|
| RH19-24 | Cada diferencia final tiene una **categoría**: `preexistente` (si tiene `hallazgo_inicial_id`), si no `alteracion_pintura` (tipo final `alteracion_pintura`), si no `dano_nuevo`. «Intacto» es un ángulo comparable sin diferencias confirmadas; se **deriva**, no lo declara la IA. | Falta |
| RH19-25 | `hallazgo_inicial_id` solo puede apuntar a un hallazgo `confirmado` o `agregado_a_mano` del **reporte inicial `aceptado` de este servicio** cuya foto sea del **mismo ángulo**. La IA no puede fijarlo; solo el conductor al auditar. El servidor puede **sugerir** coincidencias por ángulo y tipo, marcadas como sugerencia. | Falta |
| RH19-26 | Los hallazgos preexistentes con `no_coincide = true` en el reporte inicial se muestran marcados «el cliente tenía observaciones». | Falta |
| RH19-27 | Si el servicio no tiene reporte inicial aceptado, el reporte comparativo lleva `sin_base_preexistentes = true`, muestra la advertencia «Sin base de preexistentes» y no ofrece enlazar. | Falta |

### 5.5 Auditoría del conductor (trazabilidad)

| ID | Requisito | Estado |
|---|---|---|
| RH19-28 | Solo el **conductor asignado** audita, y solo mientras el reporte es borrador. Por diferencia: confirmar, corregir el tipo, descartar o reabrir. Puede agregar a mano una diferencia en cualquier ángulo comparable. | Falta |
| RH19-29 | Se conserva siempre el **valor de la IA** (`tipo_ia`, `confianza`, `descripcion_ia`, inmutables) junto al valor corregido (`tipo_final`), con **autor y hora del servidor** (`corregido_por`, `corregido_at`). Nada se borra. | Falta |
| RH19-36 | Cada ángulo comparable necesita una marca del conductor («igual» o con diferencias confirmadas) para poder confirmar el reporte; la IA no marca «igual» sola. La app ofrece un botón «Confirmar los N ángulos sin diferencias» que registra autor y hora. | Falta |
| RH19-37 | No se puede confirmar el reporte con una diferencia `propuesta` ni con un ángulo comparable sin marca (H1905). Al confirmar se calculan porcentajes y cobertura y se fijan `confirmado_por` y `confirmado_at`. | Falta |
| RH19-38 | Una vez `confirmado_conductor` el reporte y sus diferencias **no cambian** (salvo la respuesta del cliente y la resolución del administrador, 19-B). | Falta |
| RH19-39 | El conductor ve la **confianza como banda** («baja/media/alta», provisional) y nunca el número; el cliente no la ve. | Falta |

### 5.6 IA: activación y calibración (D1)

| ID | Requisito | Estado |
|---|---|---|
| RH19-30 | La IA de HU19 estará **apagada por defecto**. | Falta |
| RH19-31 | **(P1)** La IA de HU19 solo se activa con `DANOS_IA_ACTIVA=true`, `VISION_*` completas y https, **`COMPARATIVO_IA_ACTIVA=true`** y `COMPARATIVO_PROMPT_CALIBRADO` igual a la versión de prompt vigente. Faltando cualquiera, el comparador queda inactivo y todo reporte nace manual; se registra un **código** (nunca valores). Encender la IA no exige tocar código. | Falta |
| RH19-31b | **Alcance por cuenta:** la variable `COMPARATIVO_IA_CLIENTES_PERMITIDOS` (ids de cliente separados por coma) decide **por servicio, al crear el reporte**, si se usa la IA: vacía o ausente ⇒ a ningún servicio; con ids ⇒ solo si el cliente del servicio está en la lista; `*` ⇒ a todos. El resultado (junto con la activación de RH19-31) es el `p_ia_activa` de `hu19_crear_reporte`; si no está permitido, el reporte nace `borrador_manual` con `motivo_manual='ia_apagada'` (**no se agregan motivos ni se cambia el esquema**). El barrido y el `POST` aplican la **misma** regla. Ningún log, aviso ni error contiene los ids (solo códigos y conteos). | Falta |
| RH19-32 | Una **tarea de calibración**, la **primera de 19-A tras el puerto y el adaptador**, corre el prompt nuevo contra casos reales de pares (fotos de prueba de cuentas propias, fuera del repositorio) y emite un veredicto. Sin veredicto aprobado no se pone `COMPARATIVO_PROMPT_CALIBRADO`. Los umbrales los **fija Sofía tras los primeros casos reales**; los valores de partida del script (≥ 70 % de diferencias reales detectadas, ≤ 10 % de pares sin cambios con falso positivo, ≥ 95 % de respuestas válidas) son provisionales. El veredicto de privacidad del proveedor se informa pero **no bloquea** el uso con datos de prueba (RH19-34). | Falta |
| RH19-33 | Las pruebas automáticas usan **solo el detector simulado**. Ninguna prueba ni script llama al proveedor sin un indicador explícito y la confirmación de Sofía. | Falta |
| RH19-34 | **Regla de proceso (no bloqueo de código):** la respuesta escrita de Kavantic (retención, entrenamiento, país, contrato) y la actualización del aviso de privacidad y la política de datos son **condición previa de uso con datos de usuarios reales**, gestionadas por Sofía. Mientras estén pendientes, la IA se usa **solo con fotos de prueba y cuentas propias** (desarrollo y demostración). El código no verifica esta condición: la IA se enciende solo con el `.env` (RH19-31) y se limita por cuenta con `COMPARATIVO_IA_CLIENTES_PERMITIDOS` (RH19-31b). **El valor `*` es el paso explícito que levanta esta regla de proceso y se usa solo después de la respuesta de Kavantic y de los textos legales.** | Pendiente (Sofía) |
| RH19-35 | Con el reporte generado por IA, la app del conductor y la del cliente muestran un aviso de que existe análisis automatizado revisado por una persona. El texto propuesto se redacta en un archivo de la spec (RH19-76); el texto final queda sujeto a **[REVISIÓN LEGAL]**. | Falta |

---

## 6. Requisitos funcionales — 19-B

### 6.1 Consulta del cliente

| ID | Requisito | Estado |
|---|---|---|
| RH19-40 | El cliente dueño del servicio ve el reporte **desde `confirmado_conductor`**, nunca antes. Antes de eso la respuesta es la misma que «no existe reporte» (404). | Falta |
| RH19-41 | La vista del cliente muestra: modo (IA revisada / «Revisado por tu conductor, sin análisis automático»), porcentaje con explicación y cobertura, y por ángulo las dos fotos (URL firmada de 180 s), las diferencias **confirmadas** con su categoría, y los ángulos no comparables con su motivo. **No** muestra borradores, diferencias descartadas, `tipo_ia`, confianza ni banda. | Falta |
| RH19-42 | Junto al comparativo se ofrece el **reporte inicial aceptado** (el mismo mecanismo de HU15). | Falta |
| RH19-43 | El cliente no tiene acceso a la inspección final por las rutas de HU18 (403); solo ve las fotos por el reporte comparativo confirmado. | Falta |
| RH19-44 | Cuando el conductor confirme, el cliente recibe una notificación (`comparativo_confirmado`). | Falta |

### 6.2 Validación del cliente y desacuerdo (D6, D10)

| ID | Requisito | Estado |
|---|---|---|
| RH19-45 | El cliente responde **una sola vez**, en una operación atómica e idempotente: **validar** (con o sin observaciones, comentario ≤ 500 y marcas por diferencia) o **no estoy de acuerdo** (comentario obligatorio). La base fija usuario y hora. | Falta |
| RH19-46 | Validar deja `validado_cliente` y notifica al conductor. | Falta |
| RH19-47 | No estar de acuerdo deja `con_desacuerdo`, fija `escalado_at` y notifica al conductor. **No hay segunda ronda ni ajuste**: el conductor no puede modificar nada. Solo el administrador sale del estado. | Falta |
| RH19-48 | El **administrador resuelve** con un motivo de ≥ 10 y ≤ 500 caracteres; el reporte pasa a `resuelto_admin` con autor y hora, y se notifica a cliente y conductor. El administrador **no valida por el cliente**: queda `resuelto_admin`, distinto de `validado_cliente`. | Falta |
| RH19-49 | «Sin respuesta» se calcula **al leer** (24 h desde `confirmado_at`, constante en un solo lugar), sin cambiar de estado. **El silencio no es aceptación**: no hay validación automática. | Falta |

### 6.3 Entrega (D7, D8)

| ID | Requisito | Estado |
|---|---|---|
| RH19-50 | El **conductor** ejecuta `en_camino_regreso → vehiculo_entregado` con el botón existente, que se habilita solo con la final cerrada (HU18) **y** el reporte en `validado_cliente` o `resuelto_admin`. Si la app no puede comprobarlo, queda deshabilitado (falla cerrado). | Falta |
| RH19-51 | **Capa 1 (backend):** nueva precondición `PrecondicionReporteComparativoValidado`, solo rol `conductor` y destino `vehiculo_entregado`, falla cerrado, mensaje 409 claro. Convive con `PrecondicionInspeccionFinalCerrada`. | Falta |
| RH19-52 | **Capa 2 (base):** bloque `ES426` (hint `reporte_comparativo_no_validado`) en `cambiar_estado_servicio`, tras ES425, solo `conductor` + `vehiculo_entregado`. Todo lo demás de la función queda literal. | Falta |
| RH19-53 | **La matriz de transiciones no cambia** (86 filas: admin 77, conductor 8, sistema 1). | Falta |
| RH19-54 | **Bypass del administrador** (instructivo, sin pantalla): conserva la transición `en_camino_regreso → vehiculo_entregado` con motivo ≥ 10 caracteres. El servicio queda sin reporte validado; `cobro_habilitado` sigue **estricto** (falso) y la señal de cobro expone `entregado_por_bypass` para que HU21 decida (design §12). | Falta |
| RH19-55 | La migración del candado va **sola, de última**, con guard por md5 (acepta el de HU18-C `3f92d5c3a909d5547f0c92fdc49bd372` y el nuevo), verificar y reversa que restaura el cuerpo de HU18-C. Se ejecuta **después de desplegar el backend** y con la integración en verde. | Falta |
| RH19-56 | Al entregar, el GPS deja de mostrarse al cliente solo (HU12) y el chat sigue activo hasta `servicio_finalizado` (HU23). No se cambia ninguno. | Hecho |

---

## 7. Acceso por rol (matriz de seguridad)

| Operación | Conductor asignado | Conductor ajeno | Cliente dueño | Cliente ajeno | Administrador |
|---|---|---|---|---|---|
| Crear / retomar el reporte | ✔ | 404 | 403 | 404 | 403 |
| Ver reporte (borrador) | ✔ completo | 404 | **404** | 404 | ✔ lectura completa |
| Ver reporte (≥ `confirmado_conductor`) | ✔ completo | 404 | ✔ vista recortada | 404 | ✔ lectura completa |
| Auditar, agregar, marcar ángulo, confirmar | ✔ (solo borrador) | 404 | 403 | 404 | 403 |
| Validar / no estar de acuerdo | 403 | 404 | ✔ (solo `confirmado_conductor`) | 404 | 403 |
| Resolver desacuerdo | 403 | 404 | 403 | 404 | ✔ (solo `con_desacuerdo`) |
| URL firmada de foto del reporte | ✔ | 404 | ✔ (solo ≥ `confirmado_conductor`) | 404 | ✔ |

- **Conductor ajeno y servicio inexistente: el mismo 404 con el mismo cuerpo.** Servicio ajeno del cliente: igual. El orden es siempre: ajeno o inexistente → 404; rol equivocado sobre su propio servicio → 403; estado equivocado → 409.
- Actor, rol y usuario salen **siempre del token**. El administrador ve cualquier servicio y solo escribe en «resolver».
- Las tablas nuevas tienen RLS **sin políticas**: ni `anon` ni `authenticated` leen ni escriben; todo pasa por el backend (service role) con vistas recortadas por rol.

---

## 8. GPS de regreso (RH19-60 a RH19-62)

| ID | Requisito | Estado |
|---|---|---|
| RH19-60 | **Prueba manual obligatoria (M-xx):** con el servicio en `en_camino_regreso`, mientras el conductor toma y cierra la inspección final, el cliente sigue viendo el movimiento del conductor en el mapa. Se documenta qué observar y cómo comprobarlo en `tasks.md`. | Falta (verificación) |
| RH19-61 | Si la prueba demuestra que la ubicación **deja de enviarse** en la pantalla de la inspección final, se corregirá con el menor cambio posible y se avisará al equipo; si no, no se toca código de GPS. | Condicional |
| RH19-62 | Cuando el servicio pasa a `vehiculo_entregado`, el cliente deja de ver al conductor en el mapa (comportamiento actual de HU12). | Hecho |

---

## 9. Pantallas

| Pantalla | Contenido |
|---|---|
| **Conductor** `reporte-comparativo/[servicioId]` | Estado y modo; porcentaje provisional y cobertura; por ángulo, el par de fotos (ampliables), las diferencias con banda de confianza, botones confirmar / corregir / descartar / agregar / «igual»; advertencias (sin base de preexistentes, análisis parcial); «Confirmar reporte»; estados posteriores (esperando al cliente, desacuerdo escalado, validado). Reemplaza el modal «Próximamente… (HU19)» de `PanelConductor.tsx:286`. |
| **Cliente** `servicios/[id]/reporte-final` | Reporte confirmado con explicación del porcentaje, cobertura, pares de fotos, diferencias por categoría, acceso al reporte inicial, «Validar», «Validar con observaciones», «No estoy de acuerdo» (comentario obligatorio). |
| **Administrador** (solo lectura, por API) | `GET` del reporte completo por servicio (con confianza y valores de IA) y consulta SQL de métricas (design §10). La acción «resolver» es un `POST`; **no hay pantalla** de administración (HU26). |
| **Tarjeta del conductor** | El botón «Confirmar Entrega del Vehículo» se habilita con las dos condiciones (RH19-50). |

---

## 10. Privacidad, almacenamiento y retención

| ID | Requisito |
|---|---|
| RH19-70 | Las fotos se leen del bucket privado `inspecciones-fotos` y se envían al proveedor **solo** si la IA está activada (RH19-31). Lo enviado es el mínimo de RH19-16. |
| RH19-71 | Solo se guarda **texto estructurado** (tipo, confianza, descripción ≤ 140, comentarios). Sin recortes, sin imágenes nuevas, sin respuesta cruda. |
| RH19-72 | Los logs llevan **solo códigos** (`COMPARATIVO_*`): nunca fotos, llaves, URL, ids de personas ni la respuesta del modelo. Las URL firmadas no se guardan ni se registran. |
| RH19-73 | Límites por usuario en memoria (lectura, escritura, fotos), como HU15; se documenta que no se comparten entre instancias. |
| RH19-74 | La **retención** de los reportes y sus fotos sigue **pendiente legal** (`[PLAZO]`); HU19 no define plazo ni purga. |
| RH19-75 | Los textos legales (aviso de privacidad y política de datos) deben mencionar el proveedor de análisis antes del **uso con datos de usuarios reales** (RH19-34). |
| RH19-76 | Se redacta, **en un archivo de la spec y sin editar `legal/`**, (a) el párrafo propuesto para el aviso de privacidad y la política de datos sobre el proveedor de análisis de imágenes (datos enviados: las dos fotos del par sin EXIF ni GPS, sin datos del cliente; finalidad; que una persona revisa el resultado), marcado **[REVISIÓN LEGAL]**, y (b) el texto del aviso en pantalla (RH19-35). |

---

## 11. Anonimización y eliminación de cuenta (D9)

| ID | Requisito | Estado |
|---|---|---|
| RH19-80 | `anonimizar_cuenta` pondrá en NULL los textos libres de HU19 escritos por la persona: comentarios del conductor en diferencias (por `autor_id`/`corregido_por`), comentario general y por diferencia del cliente. El reporte y las diferencias **se conservan** sin vínculo a la identidad. | Falta |
| RH19-81 | Los candados de las tablas dejan pasar **solo** esos `UPDATE` (poner NULL), también en estados terminales, igual que HU15-D. | Falta |
| RH19-82 | La migración lleva **guard de md5 propio** de `anonimizar_cuenta`, verificar y reversa; el md5 vigente se obtiene con una consulta previa de solo lectura. El `motivo_resolucion` del administrador **no** se anonimiza (evidencia de la resolución); como es texto libre de un administrador, se anota como **punto para la [REVISIÓN LEGAL]**. | Falta |
| RH19-83 | Ninguna FK de las tablas nuevas apunta a `auth.users` (regla HU33). Las FK hacia filas de HU15 (`reporte_inicial_id`, `hallazgo_inicial_id`) son **sin acción de borrado (NO ACTION)**: nunca generan un `UPDATE` sobre filas posiblemente terminales. **El borrado de un servicio por cascada** (con su reporte comparativo validado, su reporte inicial y sus hallazgos) **funciona y se confirma con una prueba**, no se asume. | Falta |

---

## 12. Telemetría y administración (sin panel)

| ID | Requisito |
|---|---|
| RH19-90 | Se guardan, sin construir pantalla: `confianza` por diferencia de IA, conteo de diferencias por ángulo, `porcentaje_ia` y `porcentaje_final`, correcciones del conductor (`tipo_ia` ≠ `tipo_final`, descartadas, agregadas a mano), desacuerdos del cliente y modo del reporte. |
| RH19-91 | `consultas/01-telemetria.sql` (solo lectura) entrega las métricas por reporte y agregadas; el `GET` del administrador entrega el detalle de un servicio. La integración con HU26 queda para su dueña. |

---

## 13. Errores y mensajes

Códigos de backend (en el filtro de errores del módulo, mensajes en español, sin datos internos): `REPORTE_NO_ENCONTRADO` 404 · `NO_ENCONTRADO` 404 (mismo cuerpo para ajeno e inexistente) · `PROHIBIDO` 403 · `SIN_COMPARACION` 409 (final no cerrada o sin ángulos) · `REPORTE_GENERANDO` 409 · `REPORTE_NO_ADMITE_CAMBIOS` 409 · `QUEDAN_SIN_AUDITAR` 409 (lista qué falta) · `REPORTE_NO_PENDIENTE` 409 · `DESACUERDO_SIN_COMENTARIO` 400 · `MOTIVO_CORTO` 400 · `DATOS_INVALIDOS` 400 · `DEMASIADAS_PETICIONES` 429 (con espera) · `REPORTE_NO_VALIDADO` 409 (candado de entrega).

SQLSTATE nuevos (rango propio, sin chocar con H1301-H1303, H1501-H1510 ni H1802-H1810): `H1901`–`H1910` (design §3) y `ES426`.

---

## 14. Requisitos no funcionales

- **RNF-01 Concurrencia:** una operación de dos usuarios a la vez (conductor audita mientras el barrido crea, doble toque en «Validar», dos instancias del backend) no duplica ni corrompe: filas bloqueadas con `for update`, índices únicos y respuestas idempotentes.
- **RNF-02 Rendimiento:** crear el reporte no espera a la IA; una pantalla abre con una petición; las URL firmadas se piden por foto a demanda.
- **RNF-03 Sin dependencias nuevas** en la app (RNF-02/03 de HU18).
- **RNF-04 No regresión:** HU13, HU15, HU18 y HU09 se comportan igual; las suites completas siguen en verde. Matriz de 86 filas intacta.
- **RNF-05 Reglas de código:** nada de IA, visión ni red dentro de archivos de la inspección final (CA-5); el término «fotos finales» solo para la inspección final (CA-25).
- **RNF-06 Pruebas:** las suites completas corren **solas** (nada en paralelo), regla escrita en `tasks.md`.

---

## 15. Fuera de alcance

- HU14 (kilometraje/OCR), **HU21 (pago)** y **HU22 (cierre a `servicio_finalizado`)**.
- **PDF descargable** del reporte (D14): mejora futura registrada en el [README](README.md).
- Pantalla o panel de administración y métricas globales (HU26).
- Segunda ronda de ajuste tras un desacuerdo, validación automática por vencimiento y cualquier transición automática a `vehiculo_entregado`.
- Detección de «daños desaparecidos» o de mejoras (solo diferencias que aparecen en la final).
- Localización precisa del daño (zona/celda): no se guarda ni se cruza.
- Recortes, anotaciones sobre la imagen y máscara de placas.
- Plazo de retención y purga de fotos y reportes (pendiente legal).
- Notificaciones push con la app cerrada (siguen siendo en tiempo real con la app abierta).
- Cambios en HU13, HU15 y HU18 salvo los estrictamente necesarios; si alguno hiciera falta se documenta en `avisos-equipo.md`.
- Activar la IA en producción y la respuesta de Kavantic (Sofía).

---

## 16. Criterios de aceptación (Dado / Cuando / Entonces)

**V** = verificación: **U** unitaria, **I** integración (la ejecuta Sofía), **SQL** prueba SQL (la ejecuta Sofía), **M** manual en Expo Go. **BL-n** = criterio n del backlog v2.3 (lista en §17).

### 19-A

1. **Creación.** Dada una final cerrada con el servicio en `en_camino_regreso`, cuando corre el barrido o el conductor abre el reporte con el `POST`, entonces existe un único reporte comparativo del servicio; repetir no duplica; un `GET` sin reporte responde 404 y **no crea nada**. (RH19-01, RH19-10; BL-1; **U**, **SQL**, **I**)
2. **Sin final.** Dado un servicio sin final cerrada (bypass), cuando se pide el reporte, entonces no se crea nada y la respuesta es «Sin comparación», sin error. (RH19-03; **U**, **SQL**)
3. **Emparejamiento.** Dados 13 ángulos con casos comparable, excepción y sin base, cuando se crea el reporte, entonces cada ángulo guarda su `resultado` y solo los `comparable` se envían a comparar; los demás nunca se tratan como «sin cambios». (RH19-02, RH19-04; BL-1; **U**, **SQL**)
4. **IA apagada o fuera de alcance.** Dado `DANOS_IA_ACTIVA` distinto de `true` (o cualquiera de los interruptores de RH19-31 sin cumplirse), o un cliente que no está en `COMPARATIVO_IA_CLIENTES_PERMITIDOS`, cuando se crea el reporte, entonces nace `borrador_manual` con `motivo_manual='ia_apagada'` y no hay ninguna llamada de red. (RH19-05, RH19-08, RH19-31; BL-3, BL-4; **U**)
5. **Análisis con detector simulado.** Dado el comparador simulado con diferencias en 2 ángulos y 0 en el resto, cuando se procesa, entonces el reporte queda `borrador_ia`, las diferencias nacen `propuesta` con su confianza, y `porcentaje_ia` se calcula. (RH19-06, RH19-21; BL-2, BL-3; **U**, **SQL**)
6. **Falla parcial y tope.** Dado un ángulo que falla 3 veces o un tope de tokens excedido, cuando termina el análisis, entonces el ángulo queda `fallido` o pasa a manual, el reporte conserva lo ya detectado y el servicio no se bloquea. (RH19-07, RH19-18; **U**)
7. **Salida hostil.** Dada una respuesta con JSON ilegible, tipos fuera del enum, texto con instrucciones, descripciones largas o miles de elementos, cuando se valida, entonces se descarta lo inválido, se sanea el texto, se aplican topes y no se obedece ninguna instrucción. (RH19-17; **U**)
8. **Privacidad del envío.** Dado el adaptador real con un cliente HTTP simulado, cuando compara un par, entonces el cuerpo contiene solo el prompt, «A», «B» y dos imágenes, sin ids, rutas, ángulos en texto ni datos del cliente; los logs solo llevan códigos. (RH19-16, RH19-72; **U**)
9. **Auditoría.** Dado un reporte `borrador_ia`, cuando el conductor confirma, corrige, descarta o agrega diferencias, entonces `tipo_ia`, `confianza` y `descripcion_ia` no cambian y quedan `tipo_final`, autor y hora del servidor. (RH19-28, RH19-29; BL-4; **U**, **SQL**)
10. **Bloqueo de la auditoría.** Dado un reporte `generando`, `confirmado_conductor` o posterior, cuando el conductor intenta auditar, entonces recibe 409 y nada cambia. (RH19-38; **U**, **SQL**)
11. **Confirmar exige todo auditado.** Dada una diferencia `propuesta` o un ángulo comparable sin marca, cuando se confirma el reporte, entonces se rechaza (H1905) con la lista de lo que falta; con todo resuelto, pasa a `confirmado_conductor` con autor y hora. (RH19-36, RH19-37; BL-4; **U**, **SQL**)
12. **Modo manual completo.** Dado un reporte `borrador_manual`, cuando el conductor marca ángulos «igual» y registra una diferencia, entonces puede confirmar y el reporte queda `generado_por='manual'`. (RH19-12, D2; BL-4; **U**, **SQL**, **M**)
13. **Porcentaje.** Dados 10 ángulos comparables con 2 con diferencias confirmadas (1 de ellas preexistente), cuando se confirma, entonces `porcentaje_final = 90 %` y la cobertura se calcula contra los ángulos exigidos; con 0 comparables no hay porcentaje. (RH19-20, RH19-22; BL-3; **U**, **SQL**)
14. **Clasificación.** Dada una diferencia con `hallazgo_inicial_id`, otra de tipo `alteracion_pintura` y otra `rayon` sin enlace, cuando se confirma, entonces su categoría es preexistente, alteración de pintura y posible daño nuevo respectivamente. (RH19-24; BL-2; **U**, **SQL**)
15. **Enlace válido.** Dado un `hallazgo_inicial_id` de otro servicio, de otro ángulo, descartado o de un reporte no aceptado, cuando el conductor intenta enlazarlo, entonces se rechaza (H1909). (RH19-25; **SQL**)
16. **Sin base de preexistentes.** Dado un servicio sin reporte inicial aceptado, cuando se crea el reporte, entonces `sin_base_preexistentes = true` y la vista muestra la advertencia. (RH19-27; **U**, **SQL**)
17. **Acceso del conductor.** Dado un conductor ajeno o un servicio inexistente, cuando llama a cualquier ruta, entonces recibe 404 con el mismo cuerpo y ninguna URL; el cliente recibe 403 en las rutas del conductor. (§7; **U**, **I**)
18. **Admin solo lectura.** Dado un administrador, cuando intenta auditar o confirmar, entonces recibe 403; sí puede leer el reporte completo. (§7; **U**, **I**)
19. **Candados de la base.** Dado cualquier cliente de la base con la llave de servicio, cuando intenta borrar, vaciar o editar los campos inmutables de reportes y diferencias, entonces la base lo rechaza. (RH19-29, RH19-38; **SQL**)
20. **Anonimización.** Dada una cuenta con comentarios en reportes comparativos (incluso `confirmado`/`validado`), cuando se ejecuta `anonimizar_cuenta`, entonces esos textos quedan en NULL y el resto se conserva; el borrado de un servicio por cascada funciona. (RH19-80 a RH19-83; **SQL**, **I**)
21. **No regresión.** Dado el uso normal de HU13, HU15 y HU18, cuando HU19 está desplegada, entonces ninguna de sus pruebas cambia de resultado y la matriz sigue en 86 filas. (RNF-04; **U**, **I**)
22. **Reglas de código.** Dados los archivos de la inspección final, cuando se corren las reglas de CA-5 y CA-25, entonces siguen en verde. (RNF-05; **U**)
23. **Calibración.** Dada la tarea de calibración, cuando se ejecuta en seco, entonces no hace llamadas; con la confirmación explícita y casos reales fuera del repo, emite un veredicto con métricas y privacidad. (RH19-32, RH19-33; **U**)
24. **Pantalla del conductor.** Dado un reporte en cada estado, cuando se abre la pantalla, entonces muestra el par de fotos, las diferencias, el porcentaje provisional y solo las acciones que ese estado permite. (§9; **U**, **M**)

### 19-B

25. **Cliente no ve borradores.** Dado un reporte en borrador, cuando el cliente dueño lo pide, entonces recibe 404 como si no existiera. (RH19-40; BL-5; **U**, **SQL**, **I**)
26. **Vista del cliente.** Dado `confirmado_conductor`, cuando el cliente lo consulta, entonces ve porcentaje con explicación y cobertura, pares de fotos, diferencias confirmadas con categoría y los ángulos no comparables con motivo, y **no** ve `tipo_ia`, confianza, banda ni descartadas. (RH19-41; BL-5; **U**, **I**)
27. **Reporte inicial al lado.** Dado el mismo reporte, cuando el cliente lo consulta, entonces tiene acceso al reporte inicial aceptado. (RH19-42; BL-5; **M**)
28. **Validar.** Dado `confirmado_conductor`, cuando el cliente valida (con o sin observaciones), entonces queda `validado_cliente` con usuario y hora del servidor, el conductor recibe notificación y repetir devuelve el mismo resultado. (RH19-45, RH19-46; BL-6; **U**, **SQL**, **I**)
29. **Desacuerdo.** Dado `confirmado_conductor`, cuando el cliente registra desacuerdo con comentario, entonces queda `con_desacuerdo` con `escalado_at`, el conductor recibe notificación y nadie puede modificar el reporte; sin comentario recibe 400. (RH19-47; BL-7; **U**, **SQL**, **I**)
30. **Una sola ronda.** Dado `con_desacuerdo` o `validado_cliente`, cuando el cliente intenta responder otra vez con otra decisión, entonces recibe 409. (RH19-45; **SQL**)
31. **Resolución.** Dado `con_desacuerdo`, cuando el administrador resuelve con motivo de ≥ 10 caracteres, entonces queda `resuelto_admin` con autor y hora y se notifica; con motivo corto, 400; un no administrador, 403. (RH19-48; BL-7; **U**, **SQL**, **I**)
32. **Sin respuesta.** Dado un reporte `confirmado_conductor` con más de 24 h, cuando se lee, entonces se marca «sin respuesta» sin cambiar de estado ni aceptarse solo. (RH19-49; **U**)
33. **Candado en backend.** Dado el conductor y un reporte que no está en `validado_cliente` ni `resuelto_admin` (o que no existe), cuando intenta `vehiculo_entregado`, entonces recibe 409; si la comprobación falla, también (falla cerrado). El administrador con motivo pasa. (RH19-51, RH19-54; BL-8; **U**, **I**)
34. **Candado en la base.** Dado lo mismo directamente contra la función, cuando se llama como conductor, entonces ES426; con el reporte validado o resuelto pasa; la matriz sigue en 86 filas. (RH19-52, RH19-53; BL-8; **SQL**, **I**)
35. **Constancia de entrega.** Dada la entrega, cuando se completa, entonces `historial_estados` registra fecha, hora, actor y rol, y el reporte conserva su validación. (BL-8; **I**)
36. **Botón de entrega.** Dada la tarjeta del conductor, cuando falta la final, la validación o no se puede comprobar, entonces el botón está deshabilitado con el motivo; con ambas, habilitado. (RH19-50; **U**, **M**)
37. **Señales para HU21.** Dado un servicio con reporte `validado_cliente`/`resuelto_admin` y estado `vehiculo_entregado`, cuando HU21 consulta la señal de cobro, entonces `cobro_habilitado = true`; en cualquier otro caso, `false`. Dada una entrega ejecutada por el rol `admin` con motivo, entonces `entregado_por_bypass = true` (y `cobro_habilitado` sigue en `false` sin reporte validado). (design §12; **U**, **SQL**)
38. **GPS de regreso.** Dado el servicio en `en_camino_regreso` durante la inspección final, cuando el cliente mira el mapa, entonces ve moverse al conductor; tras la entrega, deja de verlo. (RH19-60, RH19-62; BL-6; **M**)
39. **Chat.** Dado `vehiculo_entregado`, cuando se abre el chat, entonces sigue activo. (RH19-56; **M**)
42. **IA por cuenta.** Dada la IA encendida, cuando `COMPARATIVO_IA_CLIENTES_PERMITIDOS` está vacía o ausente, entonces ningún servicio usa la IA; con el cliente del servicio en la lista, sí; con otro cliente, no; con `*`, todos; el barrido y el `POST` dan el mismo resultado para el mismo servicio, y ningún log contiene ids. (RH19-31b, RH19-34; **U**)
41. **Borrado en cascada.** Dado un servicio con reporte comparativo `validado_cliente`, reporte inicial `aceptado` y hallazgos enlazados, cuando se borra el servicio, entonces se borra todo sin error (sin violar la FK ni los candados). (RH19-83; **SQL**)
40. **Matriz de seguridad completa.** Dadas todas las celdas de §7, cuando se recorren, entonces cada una responde lo indicado. (§7; **I**)

---

## 17. Trazabilidad con el Product Backlog v2.3

| Criterio v2.3 (texto del equipo) | Requisitos | Criterios de aceptación |
|---|---|---|
| **BL-1** Comparación ángulo por ángulo, solo donde existen ambas | RH19-02 a RH19-04 | 3 |
| **BL-2** Clasificación: intactos, alteraciones de pintura, rayones preexistentes, posibles nuevos daños, con confianza | RH19-17, RH19-24 a RH19-27, RH19-29 | 5, 14, 15, 16 |
| **BL-3** Porcentaje de coincidencia con definición explicada | RH19-20 a RH19-23 | 5, 13 |
| **BL-4** Borrador hasta que el conductor audita, corrige o confirma; conserva IA, corrección, autor, fecha y hora | RH19-28, RH19-29, RH19-36 a RH19-38 | 9 a 12 |
| **BL-5** El cliente consulta el reporte confirmado junto al inicial | RH19-40 a RH19-44 | 25 a 27 |
| **BL-6** El cliente lo valida antes de recibir el vehículo; GPS de regreso visible | RH19-45, RH19-46, RH19-60, RH19-62 | 28, 38 |
| **BL-7** Desacuerdo con comentario escalado al administrador | RH19-47, RH19-48 | 29, 31 |
| **BL-8** Entrega bloqueada hasta validación o resolución; fecha y hora | RH19-50 a RH19-55 | 33 a 36 |
| **IA + verificación humana** | RH19-30 a RH19-37, RH19-39 | 4, 9 a 11, 23 |

---

## 18. Preguntas abiertas y riesgos

### Preguntas resueltas en la revisión de la Fase 2

1. **P1** (interruptor propio y marca de calibración): **sí**.
2. **P2** (barrido + `POST`, sin crear en la lectura): **sí**.
3. **P3** (`anonimizar_cuenta` en 19-A): **sí**.
4. **Bypass y cobro:** lo decide Natalia; queda como pregunta en el aviso a HU21.
5. **Texto legal del desacuerdo y aviso en pantalla:** **[REVISIÓN LEGAL]**.
6. **Umbrales de calibración:** los fija Sofía tras los primeros casos reales.
7. **`motivo_resolucion` sin anonimizar:** aceptado; punto para la revisión legal.

### Preguntas abiertas

- Ninguna de diseño. Pendientes externos: respuesta de Kavantic, textos legales y plazo de retención (Sofía).

### Riesgos

| # | Riesgo | Mitigación |
|---|---|---|
| R1 | La calidad del prompt nuevo no está medida: pares con luz distinta producen falsos positivos; no hay «verdad» de pares. | Apagado por defecto; tarea de calibración obligatoria antes de activar; el conductor audita todo; el cliente solo ve lo confirmado. |
| R2 | **Riesgo operativo (D6):** con un desacuerdo, el **conductor queda esperando al administrador** (con el vehículo y el cliente a la espera). No hay SLA. El panel de HU26 ya está en `develop` y, desde la auditoría de la rama, su alerta «reporte escalado» incluye los desacuerdos sin resolver del reporte comparativo. | Notificación inmediata al conductor; alerta en el panel de administración (HU26) y `escalado_at` visible por consulta; bypass del administrador con motivo como salida de emergencia; medir tiempo de resolución en la telemetría. A decidir con la operación un tiempo objetivo. |
| R3 | El administrador resuelve a favor de una parte sin ver evidencia suficiente. | El administrador lee el reporte completo (valores de IA, correcciones, fotos, comentarios) y su motivo queda en el reporte. |
| R4 | Privacidad: sin respuesta de Kavantic ni texto legal, no se puede enviar a un tercero. | Modo manual completo; condiciones de activación (RH19-31, RH19-34). |
| R5 | ES426 es la tercera modificación de `cambiar_estado_servicio`. | Bloque mínimo, md5 por guard, reversa que restaura HU18-C, migración sola y de última, avisos a HU09/HU15/HU18/HU22. |
| R6 | `anonimizar_cuenta` se toca por tercera vez. | Patrón de HU15-D, md5 propio, prueba de eliminación en la integración. |
| R7 | El barrido consulta la base periódicamente. | Consulta indexada, acotada a `en_camino_regreso`; no se apaga con la IA, porque la creación del borrador manual no depende de ella. |
| R8 | Costo de IA: 10-13 llamadas por servicio con 2 imágenes. | Topes propios por servicio, alerta mensual existente, estimación documentada en design §4. |
| R9 | Un cliente que no responde deja al conductor sin poder entregar. | «Sin respuesta» visible tras 24 h y el administrador puede resolver o usar el bypass; el silencio nunca valida. |
