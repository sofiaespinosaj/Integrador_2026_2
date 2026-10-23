# HU19 (ampliada, absorbe HU20) — Diagnóstico (Fase 1)

Fecha: 2026-10-23. Rama `feature/HU19-reporte-comparativo-entrega`, creada desde `develop` = `origin/develop` = `6802661` (merge de HU18, PR #39). No se hizo push.

**Alcance de este documento:** solo lectura. No se creó código ni migraciones, no se tocó la base compartida y no se llamó a ningún proveedor. Lo único que se ejecutó fueron las suites unitarias locales (sección 14). Las referencias `archivo:línea` salen de lecturas hechas hoy; la salida de comandos se resume donde se indica.

**Límite de lo que pude verificar:** no tengo el Product Backlog v2.3 en el repo (ver §0.1); el texto de la historia es el de tu mensaje. Tampoco consulté qué migraciones están ejecutadas en la base compartida: los encabezados dicen «NO EJECUTADA — la ejecuta Sofía» y no hay forma de saberlo desde aquí.

---

## 0. Contradicciones entre tu mensaje, el backlog y el repo

| # | Qué | Evidencia | Consecuencia |
|---|---|---|---|
| 0.1 | `docs/backlog/product-backlog.md` es la **versión 1 (12/09)**, con HU19 y HU20 como filas separadas. HU20 pide además la transición a «Servicio finalizado», que tu mensaje saca de alcance (es de HU22). | `docs/backlog/product-backlog.md:6`, `:62`, `:63` | El backlog del repo no refleja la v2.3. Hay que actualizarlo (decisión 12). |
| 0.2 | **«HU20» ya se usa para otra historia en el repo**: «Registro de Lavadero Aliado y Catálogo de Servicios». | `supabase/migrations/20261022000000_hu20_registro_lavadero.sql:2` | Si la HU20 de la v2.3 queda absorbida, el número 20 queda ambiguo en migraciones y specs. Conviene nombrar esta HU solo «HU19» (decisión 12). |
| 0.3 | El diagnóstico de HU18 proponía capturar las finales en `lavado_terminado` (opción A). **Lo implementado las captura en `en_camino_regreso`.** | `backend/src/inspecciones/domain/tipo-inspeccion.ts:12`; `specs/HU18-inspeccion-final/README.md` («Cuando el conductor trae el vehículo de regreso…») | El orden real es: `en_camino_regreso` → final cerrada → (HU19) reporte → validación → `vehiculo_entregado`. Todo ocurre dentro de **un solo estado** del servicio (ver §9). |
| 0.4 | Tu mensaje dice «Reactivación del seguimiento GPS». **El GPS nunca se desactiva** entre `lavado_terminado` y `en_camino_regreso`; `en_camino_regreso` ya está cubierto de punta a punta. | §10 | Lo que falta de GPS es muy poco. |
| 0.5 | No puedo hacer `docker compose up -d --force-recreate backend` ni `printenv` en el contenedor: **el demonio de Docker no está corriendo** en esta máquina. | `docker ps` → «failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine»; `curl localhost:3000` y `:3100` → sin respuesta | Los `test:hu13/15/18/33` no se pudieron correr (§14). |
| 0.6 | Tu mensaje dice que `hu18_comparativo_final` «existe y debes reutilizar». Existe en SQL, pero **ningún código del backend la llama todavía** y ninguna prueba comprueba su contenido salvo SQL. | grep sin filtros (§15) | La parte de backend (repositorio, puerto, DTO) es toda nueva. |

---

## 1. Qué se puede reutilizar tal cual y qué falta

### Reutilizable

| Pieza | Dónde | Estado |
|---|---|---|
| Inspección final cerrada e inmutable | `inspecciones.tipo='final'`, trigger `hu18_inspeccion_final_antes_update` (H1809), `supabase/migrations/20261021000000_hu18_a_excepciones.sql` §4 | Listo. |
| Excepciones por ángulo (lista cerrada, nunca se borran) | `inspeccion_excepciones`, mismo archivo §1 | Listo. |
| Emparejamiento por ángulo | `hu18_comparativo_final(servicio, angulos[])`, `20261021000100_hu18_b_funciones.sql:265-296`; devuelve `foto_inicial_id`, `foto_final_id`, `excepcion_motivo`, `resultado` | Listo en SQL. **No devuelve la ruta del archivo**: hay que unirla con `inspeccion_fotos`. |
| Una sola toma `confirmada` por ángulo e inspección | índice único parcial `inspeccion_fotos_vigente_uq`, `20261013000000_hu13_a_esquema_inspeccion.sql:105-106` | Hace seguro el `limit 1` de la función. |
| Puerto de visión, adaptador compatible con OpenAI, configuración, límites, saneador, validador | `backend/src/reportes-inicial/application/detector-danos.ts`, `infrastructure/detector-danos.compatible-openai.ts`, `infrastructure/configuracion-danos.ts`, `domain/limites.ts` | Reutilizable como **patrón y piezas**, no el puerto tal cual (§3). |
| Procesador asíncrono con reclamo/lease, reintentos, tope de costo, barrido al arrancar | `application/procesador-reportes.service.ts` | Patrón reutilizable; está atado a `ReportesRepositorio` y a lotes de 5 fotos sueltas. |
| Auditoría del conductor, aceptación del cliente con correcciones, escalado, notificaciones, límite por usuario, vista recortada por rol | módulo `reportes-inicial` completo | Patrón de HU15 (§7, §8). |
| Estado de HU15 que define «preexistente» | `reportes_estado_inicial.estado='aceptado'` + `reporte_hallazgos` con `estado in ('confirmado','agregado_a_mano')` | Listo (§5). |
| Candado ES425 y su precondición en backend | `20261021000200_hu18_c_candado_es425.sql:111`, `backend/src/inspecciones/infrastructure/precondicion-inspeccion-final-cerrada.ts` | Listo; se extiende (§9). |
| Mapa del cliente y GPS del conductor en `en_camino_regreso` | §10 | Listo. |
| Chat | `backend/src/chat/domain/reglas-chat.ts:4-14` incluye `vehiculo_entregado` como activo | Listo. |

### Falta (todo nuevo)

- Tablas del reporte comparativo y de sus diferencias; funciones SQL de generación, auditoría, validación y resolución.
- Un puerto de comparación de **pares** de imágenes (§3) y su prompt, con versión.
- Lector de fotos que conozca ambas inspecciones (hoy `listarFotosConfirmadas(inspeccionId)` lee una sola).
- Casos de uso, controlador, DTO, vista por rol, notificaciones nuevas (el CHECK de `notificaciones.tipo` tiene solo los tipos de HU15: `20261018000000_hu15_e_notificaciones.sql:33` más `reporte_aceptado` de la F).
- Candado nuevo en `cambiar_estado_servicio` y su precondición en backend.
- Pantallas del conductor y del cliente; vista de lectura del administrador.
- **PDF:** no existe en el repo ningún generador de PDF para reportes (no hay dependencia ni módulo; el reporte inicial se consulta solo en pantalla, `frontend/app/(app)/servicios/[id]/reporte.tsx`). Si «reporte» implica un PDF descargable, es trabajo nuevo y no estaba en tu lista de criterios; lo trato como fuera de alcance salvo que lo pidas.

---

## 2. Emparejamiento por ángulo

**Regla vigente (HU18, `20261021000100_hu18_b_funciones.sql:265-296`):** para cada ángulo de la lista que pasa el backend, une por `(servicio, ángulo)` la toma `confirmada` de la inspección inicial cerrada y la de la final cerrada, y mira la excepción activa. Resultado:

| Caso | `resultado` | Qué debe hacer HU19 |
|---|---|---|
| Hay inicial y final, sin excepción | `comparable` | Se compara. |
| Hay excepción activa en el ángulo | `no_comparable` (con `excepcion_motivo`) | **No se llama a la IA** ni se inventa nada; se muestra «No se pudo fotografiar: <motivo>». |
| No hay foto inicial (típico: opcionales `asientos`, `baul`, `habitaculo`) | `sin_base_inicial` | No se compara. HU18 tampoco exige ese ángulo en la final (`README` de HU18: «un ángulo opcional sin foto inicial no se exige»). |
| Servicio sin final cerrada (p. ej. bypass del administrador) | **cero filas** | «Sin comparación»: el reporte no se genera, o se genera vacío en modo manual (pregunta abierta, decisión 2). No debe fallar. |
| Final sin foto y sin excepción | `no_comparable` por la rama `else` de la función | No ocurre tras el cierre (el cierre exige foto o excepción en cada ángulo exigido); se trata igual que `no_comparable`. |

**Reglas de HU19 que se derivan:**

- El numerador y el denominador del porcentaje solo cuentan ángulos `comparable` (§4). Los demás se muestran aparte, nunca como «sin cambios».
- Los 10 obligatorios siempre tienen foto inicial (`specs/HU18-inspeccion-final/diagnostico.md` §2.a: el cierre inicial exige los 10); los únicos que pueden ser `sin_base_inicial` son los 3 opcionales.
- Con el tope provisional de 3 excepciones activas (`LIMITES_EXCEPCIONES.maxActivas`), **al menos 7 de los 10 obligatorios son comparables**. Cobertura mínima garantizada: 70 % de los obligatorios.
- **Hueco real:** la función no comprueba si existe un reporte inicial **aceptado**. El conductor no puede salir de `inspeccion_inicial` sin él (ES424), pero el administrador sí (con motivo). Sin reporte aceptado no hay lista de «preexistentes» y cualquier diferencia saldría como «nueva». Hay que detectarlo y marcar el reporte comparativo como «sin base de preexistentes» (decisión 5).

---

## 3. Proveedor de visión de HU15: contrato y si admite pares

### Cómo funciona hoy

| Aspecto | Hoy | Evidencia |
|---|---|---|
| Contrato | `DetectorDanos.detectar({lote: FotoParaAnalizar[], versionPrompt})` → `{ok, textoRespuesta, tokens, tokensPrompt?}` o `{ok:false, causa}`; `FotoParaAnalizar = {alias, angulo, jpeg}` | `application/detector-danos.ts:6-31` |
| Qué se manda | Un prompt fijo (rol `system`) + por foto un texto («Photo F1 (rear of the car):») + la imagen como data URL JPEG. Sin ids, rutas ni datos del cliente. | `infrastructure/detector-danos.compatible-openai.ts:75-80` |
| Prompt | `danos-v4`: «You receive photos of a car taken before a car-wash service» → detecta daño en **un conjunto**; no compara. | `domain/prompt-danos.ts:5-30` |
| Timeout | 60 s por defecto, tope configurable 90 s (`DANOS_TIMEOUT_MS`); un solo plazo para toda la operación. | `domain/limites.ts:34`, `:96` |
| Reintentos | Dentro del adaptador: solo un reintento en 429 con espera ≤ 5 s (`compatible-openai.ts:36`, `:100`). Fuera: el procesador reclama hasta 3 veces, retoma desde el lote N. | `limites.ts` (`maxIntentos: 3`), `procesador-reportes.service.ts` |
| Tope de costo | 6 llamadas y 40 000 tokens por servicio; estimado de peor caso 1 024 tokens por imagen + 600 de prompt + 3 000 de salida. | `limites.ts:28-37`, `:56` |
| Apagado | `DANOS_IA_ACTIVA` distinto de `true`, o falta cualquiera de `VISION_BASE_URL/MODEL/API_KEY`, o la URL no es https → detector simulado inactivo; el reporte nace en modo manual y no se envía nada. | `infrastructure/configuracion-danos.ts:81-92` |
| Estado local | `DANOS_IA_ACTIVA=false` y `VISION_ACTIVA=false` en `backend/.env` (leído hoy; no pude confirmarlo dentro del contenedor, §0.5). El host configurado en `VISION_BASE_URL` es de Huawei Cloud ModelArts, región `ap-southeast-1` según el nombre del host (inferencia mía por el nombre, no verificada). | `backend/.env` (clave no leída ni copiada) |

### ¿Admite dos imágenes por ángulo?

**Técnicamente sí sin cambiar el adaptador HTTP**: el cuerpo ya es una lista de partes `text` + `image_url`; mandar [inicial, final] es poner dos. Lo que **no** sirve tal cual:

- El puerto `DetectorDanos` modela «fotos sueltas con alias» y su salida se valida con `validarSalida` (esquema `{hallazgos:[{foto,tipo,celda,confianza,descripcion}]}`), que no tiene el concepto de «diferencia entre dos fotos».
- Los lotes (`construirLotes`, 5 fotos por llamada) y los topes (6 llamadas, 40 000 tokens) están pensados para 13 fotos, no para 13 pares.
- El prompt `danos-v4` no pide comparar y su versión está fijada por un hash en `prompt-danos.spec.ts`.

### Alternativas (sin elegir todavía)

| | A. Puerto nuevo `ComparadorEstadoVehiculo` (1 llamada por ángulo con 2 imágenes) | B. Reusar `DetectorDanos` en inicial y final y diferenciar en el servidor | C. Una sola llamada con todos los pares |
|---|---|---|---|
| Idea | Prompt nuevo «compara A (antes) con B (después); lista solo lo que aparece en B y no en A». Adaptador nuevo que **reutiliza** el cliente HTTP, la configuración `VISION_*` y los límites. | Correr `danos-v4` sobre las finales (el flujo existente) y comparar listas de hallazgos contra las del reporte inicial aceptado por `(ángulo, tipo, celda)`. | Mandar hasta 26 imágenes en una petición. |
| Ventajas | La IA ve ambas fotos: puede notar un rayón nuevo aunque no estuviera en el reporte inicial. Salida con esquema propio, fácil de validar. Falla de un ángulo no tumba los demás. | Mínimo código nuevo; ya probado. | Una sola llamada. |
| Riesgos | Más código. Prompt nuevo sin calibrar (no hay «verdad» de pares). Fotos inicial/final con luz distinta producen falsos positivos. | La localización por celda es mala: en la prueba de HU15 solo 1 de 6 daños detectados quedó bien ubicado (`specs/HU15-reporte-estado-inicial/resultado-comparativa.md`, 1.ª ronda) y 5 de 9 en la 2.ª. Cruzar por celda daría «nuevo» o «preexistente» al azar. Además no detecta «desaparecidos». | Lento y frágil (HU15 ya descartó una petición con 13 fotos, `domain/lotes.ts:1-8`); un fallo pierde todo; supera con holgura el tope actual. |
| Costo (estimación mía, no medición) | Por par: 2 imágenes + ~700 de prompt + ≤ 1 000 de salida. Con el consumo real medido en HU15 (≈ 2 850 tokens por llamada de 5 fotos, ≈ 570 por foto) serían ~2 000-2 500 por par; con el supuesto del código (1 024 por foto) ~3 800; con el dato del proveedor de Anthropic (~1 500 por foto, `proveedores.md` §2) ~4 700. Para 10-13 pares: **~20 000 a ~60 000 tokens por servicio**. A los precios de `proveedores.md` §1 para DeepSeek (US$0,15 entrada / 0,60 salida por millón; Kavantic **no verificado**) serían centavos por servicio. | Casi igual al de HU15 (≈ 28 000 tokens medidos por 19 fotos). | Menor en prompt, pero con riesgo alto. |
| Topes actuales | **No alcanzan**: 40 000 tokens y 6 llamadas por servicio, compartidos con el reporte inicial si se reutilizara el mismo contador. Haría falta un conjunto de topes propio (llamadas = ángulos; tokens ≈ 80 000). | Alcanzan. | No alcanzan. |

*(Las cifras de tokens por imagen dependen del proveedor y no las medí; el procesador de HU15 ya guarda `tokens` reales por reporte para recalibrar.)*

### Sin IA activa

Con `DANOS_IA_ACTIVA=false` HU15 genera `borrador_manual` y el conductor arma el reporte a mano. Para HU19 esto es una **pregunta abierta, no resuelta aquí** (decisión 2): ¿el reporte comparativo existe igualmente en modo manual, con el conductor marcando por ángulo «igual» o «diferencia nueva»?

---

## 4. «Porcentaje de coincidencia»: definiciones medibles

Notación: **C** = ángulos `comparable`; **N** = los de C donde, después de la auditoría del conductor, queda al menos una diferencia que es «posible daño nuevo» o «alteración de pintura» confirmada.

| Def. | Fórmula | En una frase para el cliente | Ventajas | Problemas |
|---|---|---|---|---|
| **A. Ángulos sin cambios** | `(C − N) / C` | «De los 10 ángulos que pudimos comparar, 9 quedaron igual que cuando recibimos tu vehículo (90 %).» | Se explica en una frase. Es auditable: cada ángulo está en una de dos columnas. No depende de la confianza no calibrada del modelo. Se calcula sobre lo **confirmado por el conductor**. | Un rayón minúsculo y un golpe grande pesan lo mismo en el mismo ángulo. Granularidad gruesa (pasos de 1/C). |
| **B. Ponderada por confianza de la IA** | `1 − Σ(confianza de cada diferencia) / C`, acotada a [0,1] | «Estimación de cuánto se parece, ponderando qué tan segura estaba la IA.» | Usa más información. | Las confianzas **no están calibradas**: las bandas 0,4/0,75 son provisionales y la propia HU15 dice que un LLM «no está calibrado» (`domain/bandas-confianza.ts:1-5`, `PROVISIONALES = true`). Resultado decorativo. Imposible de explicar al cliente. |
| **C. Por superficie** | fracción de celdas 3×3 sin diferencias | «El 92 % de la superficie fotografiada quedó igual.» | Aparenta precisión. | La zona es **aproximada** por diseño (`prompt-danos.ts`, RH15-14 y 76); con 5 de 9 daños ubicados, el número no es defendible. |

**Recomendación: A**, con tres reglas que la hacen honesta:

1. Se calcula **sobre el reporte confirmado por el conductor**, no sobre la salida cruda de la IA. Mientras sea borrador, la app lo muestra como «provisional» al conductor y **no se muestra al cliente**.
2. Se muestra siempre junto a la **cobertura** `C / ángulos exigidos` y a los ángulos no comparados («2 ángulos no se pudieron fotografiar»). Un 100 % sobre 3 ángulos no se presenta igual que 100 % sobre 10.
3. Las diferencias clasificadas como «preexistentes» **no restan** (por definición no son cambio). El porcentaje de la IA sin auditar queda guardado aparte para medir la tasa de correcciones (§11).

Si C = 0 no hay porcentaje («No se pudo comparar»); nunca 0 % ni 100 %.

---

## 5. Mapeo de las cuatro clasificaciones

**Lo que HU15 produce hoy:** el enum cerrado `TIPOS_DANO = rayon, golpe, abolladura, pieza_faltante, alteracion_pintura` (`reportes-inicial/domain/tipos-dano.ts:4`), con CHECK idéntico en `reporte_hallazgos.tipo` (`20261016000000_hu15_a_reportes.sql`). **No hay un tipo «preexistente» ni «intacto».**

| Clasificación del backlog | Cómo sale | Fuente |
|---|---|---|
| **Intacto** | Ángulo `comparable` sin ninguna diferencia (ni nueva ni preexistente) después de la auditoría. Se **deriva**, no lo declara la IA. | Cálculo del servidor |
| **Rayón preexistente** | Hallazgo del **reporte inicial aceptado** (`estado='aceptado'`, hallazgo `confirmado` o `agregado_a_mano`, sin importar su tipo) cuya foto es de ese ángulo. La pertenencia sale de **unir** por ángulo, no de una opinión nueva de la IA. | `reporte_hallazgos.foto_id → inspeccion_fotos.angulo` de la inspección inicial |
| **Alteración de pintura** | Diferencia entre inicial y final de tipo `alteracion_pintura` (cambio de color, brillo, manchas, marcas de lavado). | IA + auditoría del conductor |
| **Posible daño nuevo** | Diferencia que aparece en la final y **no** corresponde a un preexistente: `rayon`, `golpe`, `abolladura` o `pieza_faltante`. | IA + auditoría del conductor |

Observación importante: una categoría del backlog («rayones preexistentes») se refiere al **origen** del hallazgo y las otras tres al **resultado de la comparación**; no son cuatro valores de un mismo campo. Propongo dos campos: `origen_base` (`reporte_inicial` | `nuevo`) y `tipo` (el enum de HU15, sin ampliarlo), y que «intacto» sea la ausencia de filas.

**Cómo se enlaza (propuesta):**

1. Al generar, el servidor arma por ángulo la lista de preexistentes: `reporte_hallazgos` del reporte aceptado de la inspección inicial, unidos por ángulo. Esa lista **no la decide la IA**.
2. Cada diferencia del comparativo lleva `hallazgo_inicial_id` (FK nullable a `reporte_hallazgos`). Lo pone el **conductor** al auditar («es el mismo rayón del reporte inicial»), no el modelo. Opcionalmente el servidor sugiere la coincidencia si coinciden ángulo y tipo, marcada como sugerencia.
3. Por qué no cruzar automáticamente por celda: la localización de la IA es poco fiable (§3), y un cruce erróneo ocultaría un daño nuevo como «preexistente» — el error más caro para el cliente.
4. Preguntas abiertas: (a) los hallazgos del reporte aceptado con `no_coincide = true` (el cliente dijo que no coinciden pero aceptó con observaciones) ¿cuentan como preexistentes? Recomiendo **sí, marcados «el cliente tenía observaciones»**; (b) servicio sin reporte inicial aceptado (bypass de administrador): sin preexistentes, el reporte lleva la advertencia de §2.

---

## 6. Privacidad

**Hoy:** las fotos finales **no** van al revisor de contenido de HU13 (`CONTEXTO_INSPECCION.final.revisaContenido = false`, `tipo-inspeccion.ts:12`), y hay un test que lo impide (`inspeccion-final.reglas-de-codigo.spec.ts`, CA-5: ningún archivo propio de la inspección final importa IA, visión, proveedores ni red; y el único camino con revisión es el de la inicial). La nota para Credilondon de HU18 promete «sin IA en la HU18» (`specs/HU18-inspeccion-final/nota-credilondon.md`).

**Lo que HU19 cambia:** enviar a un tercero, por cada ángulo, la foto inicial **y** la final (las dos pueden mostrar placa, personas, interior).

**Lo que dicen los documentos:**

| Documento | Qué dice | Evidencia |
|---|---|---|
| Aviso de privacidad | Lista los encargados: Supabase (EE. UU.), Didit (UE), Google, Mercado Pago y, si eres conductor, el proveedor de antecedentes. **No menciona ningún proveedor de IA/visión.** | `legal/aviso-privacidad.md:16` |
| Política de tratamiento de datos | La tabla de encargados y las transmisiones internacionales (§9) no incluyen un proveedor de visión. «Inspecciones, evidencias y chat» tiene plazo de conservación `[PLAZO]` sin definir. | `legal/politica-tratamiento-datos.md:100-112`, `:123` |
| Autorización de biométricos | Es del reconocimiento facial (Didit); no cubre fotos del vehículo. | `legal/autorizacion-biometricos.md` |
| Términos de clientes y de conductores | No mencionan análisis automatizado de fotos. Búsqueda de «IA», «inteligencia», «automatizad» en los cuatro documentos: sin coincidencias relevantes. | grep del 2026-10-23 |
| Informe de HU15 sobre proveedores | Kavantic sigue como «tercero cuyo tratamiento de datos no está verificado» (retención, entrenamiento, país, contrato). El veredicto de la comparativa fue `no_apto_privacidad` → IA apagada. Las 5 preguntas a Kavantic están redactadas; **no hay respuesta registrada en el repo**. | `specs/HU15-reporte-estado-inicial/proveedores.md` §5, `resultado-comparativa.md` |

**Decisión de equipo que hay que tomar antes de implementar** (decisión 1): si HU19 envía fotos inicial+final a un proveedor externo, hace falta (a) la respuesta escrita del proveedor sobre retención/entrenamiento/país o cambiar de proveedor, (b) añadirlo al aviso de privacidad y a la política de datos, y (c) decidir si se avisa al cliente y al conductor en pantalla que el análisis automatizado existe. Ninguna de las tres está hecha. También conviene decidir si se pasa por una máscara de placas (hoy no hay desenfoque ni detección: `specs/HU18-inspeccion-final/requirements.md` §13).

**Pregunta, no resuelta aquí (decisión 2):** si la IA está apagada (como hoy) o falla, ¿el reporte comparativo puede existir en **modo manual**? Esto decide si HU19 se puede entregar y probar de punta a punta **sin** activar el proveedor.

Mínimo-dato en el envío (para cuando se decida): solo el prompt fijo, las dos imágenes ya sin EXIF/GPS (HU13 las guarda así, de lado largo ≤ 1 600 px), y etiquetas «A»/«B»; sin ángulo en texto libre, ni ids, ni rutas, ni datos del cliente; logs solo con códigos. Es el mismo criterio de `compatible-openai.ts:1-13`.

---

## 7. Verificación humana: conductor → cliente

### Estados propuestos del reporte comparativo

```
generando → borrador_ia | borrador_manual → confirmado_conductor → validado_cliente
                                                  └→ con_desacuerdo → resuelto_admin
```

| Estado | Quién lo ve | Qué puede hacer |
|---|---|---|
| `generando` | Conductor (sondeo, como HU15) | Esperar o pasar a manual. |
| `borrador_ia` / `borrador_manual` | **Solo el conductor** y el administrador (lectura) | Confirmar, corregir o descartar cada diferencia; agregar una a mano; luego «Confirmar reporte». |
| `confirmado_conductor` | Conductor, **cliente** y administrador | El cliente valida o registra desacuerdo. |
| `validado_cliente` | Todos | Terminal. Habilita la entrega. |
| `con_desacuerdo` | Todos | Terminal para cliente y conductor; solo el administrador lo resuelve. |
| `resuelto_admin` | Todos | Terminal. Habilita la entrega. |

### Trazabilidad (criterio: «resultado de la IA, valor corregido, autor, fecha y hora»)

Es el mismo patrón de HU15 (`reporte_hallazgos` con `origen`, `estado`, `autor_id`, `confianza` solo si `origen='ia'`, CHECK `reporte_hallazgos_confianza_ck`). Para HU19 propongo **no sobrescribir** la salida de la IA:

- fila de diferencia con `origen` (`ia`|`conductor`), `tipo_ia`, `confianza`, `descripcion_ia` (inmutables);
- `estado_auditoria` (`propuesto` | `confirmado` | `corregido` | `descartado`), `tipo_final`, `corregido_por`, `corregido_at` (hora del servidor, como `hu18_excepcion_antes_insert`).

Así «valor IA vs. corregido, quién, cuándo» queda en la misma fila y no hay historial perdido. Los candados serían análogos a los de HU15 (`hu15_hallazgo_antes_update`): el borrado está bloqueado, y la fila no cambia cuando el reporte deja de ser borrador.

### Qué ve el cliente y desde cuándo

- Desde `confirmado_conductor`. Nunca borradores, ni diferencias descartadas, ni la confianza ni la banda (igual que HU15: `domain/estados.ts` `puedeVerElCliente` y la vista recortada por rol, `application/vista-reporte.ts`).
- Ve el **reporte inicial aceptado** al lado del comparativo, con sus dos fotos por ángulo (URL firmada de 180 s, por backend, mismo mecanismo que `obtener-url-foto-reporte.use-case.ts`).
- Ve el porcentaje (def. A) con su explicación y la cobertura (§4), y los ángulos no comparables con su motivo (lista cerrada de HU18).
- **Hoy el cliente no tiene ninguna ruta a la inspección final** (403 por diseño, `inspeccion-final.controller.ts:49`). HU19 debe abrir esa lectura **solo por la vista del reporte confirmado** y por endpoint propio; no se cambia el controlador de HU18.

---

## 8. Validación del cliente («firma»)

Patrón de HU15: `hu15_responder_reporte` (`20261016000100_hu15_b_candados_y_funciones.sql:428-495`) acepta con o sin correcciones, o no acepta (exige marcar o comentar), una sola operación atómica e idempotente; la hora y el usuario los pone la base; la tercera negativa escala (`escalado_at`).

### Qué significa «autorizar la recepción»

| Opción | Efecto | Observaciones |
|---|---|---|
| **a. Aceptar** | `validado_cliente`. Habilita la entrega. | Constancia: usuario y hora del servidor. |
| **b. Aceptar con observaciones** | `validado_cliente` con comentario (≤ 500) y marcas por diferencia. | Igual que HU15 `con_correcciones`. No frena la entrega; queda para reclamo posterior. |
| **c. No estoy de acuerdo** | `con_desacuerdo`; comentario obligatorio. | Ver abajo. |

### Si NO está de acuerdo — opciones

| | 1. Escala al administrador y **bloquea** la entrega | 2. El conductor **puede entregar con constancia** del desacuerdo | 3. Rondas de ajuste como en HU15 |
|---|---|---|---|
| Cómo | El administrador resuelve (con motivo ≥ 10 caracteres) y recién entonces se entrega. | El desacuerdo queda registrado y la entrega sigue. | El conductor ajusta y el cliente responde otra vez, hasta 3 rondas. |
| Pros | Protege al cliente; es lo que dice tu criterio («validado… o resuelto por el administrador»). | Rápido; no deja el vehículo detenido. | Conocido. |
| Contras | El conductor y el vehículo quedan esperando al administrador (no hay SLA ni panel de HU26 en `develop`; solo la rama sin fusionar). | Anula el candado; lo que firma es la empresa, no el cliente. Contradice el criterio. | **No aplica**: las fotos finales son inmutables y el conductor ya auditó; no hay nada que «ajustar» salvo reclasificar, lo que repetiría la auditoría. |
| HU30 (PQRS) | No hay módulo de PQRS en el repo (grep de `pqrs` solo aparece en `cuenta/`); no se puede escalar a algo que no existe. | — | — |

**Recomendación: opción 1**, con una sola ronda (no 3) y con estas reglas: (i) el desacuerdo exige comentario y puede marcar diferencias concretas; (ii) el conductor no puede entregar mientras el reporte esté `con_desacuerdo`; (iii) la salida del administrador es una acción registrada («resolver») con motivo, y por la vía ya existente puede entregar el servicio con la transición de HU09; (iv) **el silencio no es aceptación**: no hay validación automática por vencimiento de plazo (decisión 10). El texto legal ya dice que un desacuerdo «pasa a revisión» (`legal/politica-servicio-cancelacion.md:26`), pero lo escribe para el reporte inicial; hay que confirmar que cubre el final (**[REVISIÓN LEGAL]**).

---

## 9. Entrega: quién transiciona y qué candados

### Estado real del servicio durante todo el bloque

`en_camino_regreso` (única fase): GPS → final (HU18) → reporte comparativo → auditoría → validación → botón «Confirmar Entrega del Vehículo» (`frontend/src/features/conductor/application/useTransicionServicio.ts:63`). La transición `en_camino_regreso → vehiculo_entregado` ya existe para el conductor en la matriz (8 filas de conductor, 86 en total: `backend/src/servicios/domain/matriz-transiciones.spec.ts:88-89`).

### Quién ejecuta

**Recomiendo: el conductor**, después de la validación (o de la resolución del administrador). Una transición automática por validación del cliente: (a) quitaría al conductor el momento físico de la entrega (llaves, objetos), (b) no tiene actor humano en `historial_estados`, y el motor solo admite `sistema` para finalizar (1 fila), (c) contradice el patrón de HU15/HU18 (el conductor mueve el servicio tras el candado).

### Candados

| Capa | Hoy | HU19 |
|---|---|---|
| Backend | `PrecondicionInspeccionFinalCerrada` solo para rol `conductor`, destino `vehiculo_entregado` (`precondicion-inspeccion-final-cerrada.ts`) | Nueva precondición **hermana** (`PrecondicionReporteComparativoValidado`), mismo destino, mismo patrón (falla cerrado). `PRECONDICIONES_TRANSICION` admite varias (`servicios.module.ts:96`). |
| Base | Bloque ES425 dentro de `cambiar_estado_servicio`, tras ES424 (`20261021000200_hu18_c_candado_es425.sql:111`) | Nuevo bloque **ES426**, tras ES425, solo `conductor` y destino `vehiculo_entregado`. |
| Matriz | 86 filas (admin 77, conductor 8, sistema 1) | **No cambia** (el candado es lógica interna de la función, no una fila). |

### Impacto en el guard de md5

- `cambiar_estado_servicio` tiene hoy el md5 `3f92d5c3a909d5547f0c92fdc49bd372` (HU18-C); el de HU15-C es `665474b64b768d8cf14ca31db1d02ed2` (`20261021000200_hu18_c_candado_es425.sql:12`, `:28`).
- Archivos que fijan esos valores y habría que **actualizar o extender** (grep del 2026-10-23): `specs/HU18-inspeccion-final/sql/C-verificar.sql`, `C-reversa.sql`, `validar-sql-estatico.py`, `consultas/00-previas-solo-lectura.sql`, `specs/HU15-reporte-estado-inicial/sql/C-verificar.sql` y `C-reversa.sql`. Los de HU15/HU18 son históricos y quedan como están; HU19-C añade su propio verificar con el md5 nuevo y una reversa que restaura el cuerpo de HU18-C.
- Es la **tercera** modificación de una función compartida de HU09 (HU15-C, HU18-C, ahora HU19-C): hay que avisar a HU09, HU15, HU18 y HU22 (pasa por el motor). La migración debe ir **de última** y tras el despliegue del backend, como HU18-C.

### Otros efectos

- **Bypass del administrador:** se conserva (transición con motivo ≥ 10 caracteres), igual que en ES424/ES425. Un servicio entregado por bypass queda sin reporte comparativo: se muestra «Sin comparación».
- **Chat (HU23):** `vehiculo_entregado` sigue en `ESTADOS_CHAT_ACTIVO` (`reglas-chat.ts:4-14`) y pasa a solo lectura recién en `servicio_finalizado` o `cancelado`. HU19 no lo cambia; sirve para que el cliente y el conductor se hablen entre la validación y la entrega.
- **GPS al entregar:** `ObtenerTracking` solo devuelve la última ubicación mientras el estado esté en `ESTADOS_RASTREO_PERMITIDO`, que **no** incluye `vehiculo_entregado` (`supabase-servicios.repositorio.ts:355-384`): se corta solo. En la app del conductor el GPS se puede desactivar recién cuando el servicio sale de «en curso» (`usePanelConductor.ts:164-173`; backend: `didit-licencia.service.ts:873-896` lanza 409 mientras haya servicio en curso). No hay que construir nada.

---

## 10. GPS de regreso: lo que ya existe y lo que falta

| Aspecto | Qué hay | Evidencia |
|---|---|---|
| Permiso de rastreo en `en_camino_regreso` | Incluido en el rastreo permitido y en los estados «en curso» del conductor | `supabase-servicios.repositorio.ts:355-364`; `didit-licencia.service.ts:30-40`; `frontend/src/features/conductor/domain/conductor.ts:108-117` |
| Envío de posiciones | Cada 5 s mientras el GPS esté activo, ligadas al servicio si está en curso | `usePanelConductor.ts:150-160` (`registrarUbicacionConductor`, `servicio_id: servicioIdUbicacion`); `ubicacionConductor.ts:127-131` (`timeInterval: 5000`) |
| Desvío de ruta | Corredor lavadero → domicilio con holgura ~2,4 km, solo advierte | `didit-licencia.service.ts:1179-1196` |
| Anti-salto | Rechaza saltos > 800 m a > 160 km/h en < 60 s | `didit-licencia.service.ts:1090-1108` |
| El conductor no puede apagar el GPS con servicio en curso | 409 | `didit-licencia.service.ts:873-896`; `usePanelConductor.ts:164-173` |
| Mapa del cliente | `ESTADOS_EN_MOVIMIENTO` incluye `en_camino_regreso`; ruta lavadero → domicilio; sondeo cada 4 s | `MapaSeguimientoCliente.tsx:23`, `:420`, `:465-474`, `:587-598` |
| Se muestra en la pantalla del servicio | Sí | `frontend/src/app/(app)/servicios/[id]/index.tsx:239` |
| Privacidad al terminar | Cortado en `vehiculo_entregado` | `supabase-servicios.repositorio.ts:355-384` |

**Lo que falta realmente: casi nada.** Dos cosas a verificar con una prueba manual (y quizá un test), no a construir:
1. Que la ubicación del conductor **siga fluyendo mientras toma las finales** y la pantalla de la inspección final está abierta (la pantalla `inspeccion-final/[servicioId]` es otra ruta; el hook `usePanelConductor` está en el panel). En HU18 diagnóstico §2.d ya quedó la duda «si emite posiciones de forma continua en ese tramo» sin cerrar; no la pude cerrar leyendo código. Es una prueba manual M-xx.
2. Un aviso de UI («Tu conductor va en camino de regreso») en el reporte comparativo del cliente si se muestra mientras el servicio sigue en `en_camino_regreso`; opcional.

**No reconstruir:** rastreo, mapa, permisos ni desactivación.

---

## 11. Panel administrativo (métricas)

**Qué hay:** en `develop` no hay módulo de administración. HU26 vive en la rama remota `origin/feature/HU26_administrative_dashboard` (sin fusionar), con `GET /admin/dashboard/metricas`, `GET /admin/servicios/:id/reportes`, etc. (`backend/src/admin-dashboard/presentation/admin-dashboard.controller.ts` en esa rama). No revisé qué calcula; no puedo afirmar cómo encajaría.

**Lo que HU19 debe dejar guardado** (para que HU26 lo consuma sin construir el panel):

| Métrica | Dato que se guarda | Cómo se obtiene |
|---|---|---|
| Confianza baja | `confianza` numérica por diferencia de IA (la banda se calcula con `bandaDeConfianza`) | Columna |
| Discrepancias | Conteo de diferencias por reporte y por ángulo | Consulta |
| % de coincidencia | `porcentaje_ia` (sobre la salida cruda) y `porcentaje_final` (tras auditoría) | Dos columnas, escritas por función SQL |
| Tasa de correcciones del conductor | `tipo_ia` ≠ `tipo_final`, descartadas, agregadas a mano | Consulta |
| Desacuerdos del cliente | Estado `con_desacuerdo` y `escalado_at` | Columna |
| Modo | `generado_por` (`ia` | `manual`), `motivo_manual` | Columna |

**Alcance propuesto:** (1) un archivo `consultas/01-telemetria.sql` de solo lectura, como el de HU18 (`specs/HU18-inspeccion-final/consultas/01-telemetria.sql`); (2) un `GET` de lectura para el administrador sobre un servicio, con la misma matriz de acceso; (3) **no** pantalla ni agregados globales. Coordinar con quien lleva HU26.

---

## 12. RLS, límites, almacenamiento, retención, HU33

| Tema | Hoy (patrón a seguir) | HU19 |
|---|---|---|
| **RLS** | Tablas de HU15: RLS activa **sin políticas**, `service_role` con SELECT/INSERT/UPDATE (sin DELETE ni TRUNCATE), todo por el backend (`20261016000000_hu15_a_reportes.sql`). HU18 añadió lectura por RLS para conductor asignado y admin (`inspeccion_excepciones`). | Las tablas nuevas siguen el patrón de HU15 (sin políticas; todo por backend), porque el cliente solo debe ver el reporte **recortado**; una política de SELECT expondría confianza y borradores. |
| **Funciones** | `security definer`, `set search_path`, `revoke … from public, anon, authenticated`, `grant execute … to service_role` (`20261021000100_hu18_b_funciones.sql:298-306`) | Igual. |
| **SQLSTATE** | En uso: H1301-H1303, H1501-H1510, H1802-H1810 (grep del 2026-10-23); ES400, ES404, ES409, ES422, ES423, ES424, ES425, ES500 | Rango propio `H1901-H1910` y `ES426`. |
| **Límite de peticiones** | `LimitadorReportes`: en memoria, por usuario, tres cubos (lectura 60, escritura 20, fotos 120 por minuto), reinicia con el contenedor (`infrastructure/limitador-reportes.ts`) | Instancia propia con el mismo patrón. Límite conocido: no se comparte entre instancias. |
| **Costo de IA** | 6 llamadas / 40 000 tokens por servicio | Topes propios (§3); alerta mensual `DANOS_ALERTA_MENSUAL_USD` hoy solo registra en log. |
| **Almacenamiento** | Bucket privado `inspecciones-fotos`; JPEG sin EXIF; URL firmada de 180 s. HU15 guarda **solo texto** de resultados y el hash de la respuesta (`hash_respuesta`), nunca la respuesta cruda ni recortes. | Propuesta: guardar **solo texto** (tipo, confianza, descripción ≤ 140, celda), sin recortes ni imágenes nuevas. Las dos fotos del par se leen del bucket existente. |
| **Retención** | Sin purga de fotos de inspección; plazo `[PLAZO]` pendiente legal (`politica-tratamiento-datos.md:123`); el módulo `retencion` solo borra biométricos. | HU19 no la define. Sigue pendiente legal y debe incluir ahora los reportes comparativos. |
| **HU33 (eliminación de cuenta)** | `anonimizar_cuenta` pone en NULL comentarios libres: de hallazgos por `autor_id`, del cliente y de hallazgos de IA/conductor (`20261016000300_hu15_d_anonimizar.sql:79-125`); las FK a `auth.users` están prohibidas (regla HU33). | El comentario del cliente al validar/en desacuerdo y las notas del conductor son **texto libre**: deben anonimizarse. Eso exige modificar de nuevo `anonimizar_cuenta` (función compartida, tercera vez), como hizo HU15-D, con aviso a la dueña de HU33. Alternativa sin tocarla: **sin texto libre** (lista cerrada), pero tu criterio pide «registra su desacuerdo con un comentario» (decisión 9). |
| **Trigger de la inspección final** | `hu18_inspeccion_final_antes_update`: la fila `final` cerrada no cambia salvo poner en NULL dos columnas (H1809) | HU19 **no escribe** en `inspecciones`; todo va a tablas nuevas con FK `on delete cascade`, que no choca con este trigger. |

---

## 13. Corte 19-A / 19-B, migraciones, pruebas y PR

### 19-A — Reporte comparativo por IA + auditoría del conductor

| Qué | Contenido |
|---|---|
| Migración A | Tablas `reportes_comparativos` y `comparativo_diferencias` (RLS sin políticas, permisos mínimos, FK `on delete cascade`, CHECKs de estado). |
| Migración B | Triggers de inmutabilidad y funciones: crear/reclamar/agregar diferencias/terminar análisis (patrón `hu15_*`), auditar/corregir/agregar a mano, confirmar reporte (→ `confirmado_conductor`), lectura de pares (envuelve `hu18_comparativo_final` y devuelve fotos). SQLSTATE `H1901-H1910`. |
| Backend | Módulo nuevo `reportes-comparativo/` (dominio: estados, porcentaje def. A, clasificación, saneamiento; puerto `ComparadorEstadoVehiculo` + adaptador compatible con OpenAI + simulado; procesador; casos de uso del conductor; controlador; límite por usuario; vista recortada por rol; lectura de administrador). Disparo al cerrar la final, sin romper HU18 (no se edita `cerrar-inspeccion-final.use-case.ts`: se engancha por evento o por barrido; ver diseño). |
| App | Pantalla del conductor «Reporte comparativo» (par de fotos, diferencias, corregir/confirmar). Reemplaza el placeholder de `PanelConductor.tsx:286` («Próximamente… (HU19)»). |
| Pruebas | Unitarias de dominio y casos de uso; `prueba-ejecutable.sql` de A y B; script de integración con **IA apagada** (modo manual) y, si decides activarla, una corrida con detector simulado (nunca llamadas reales por defecto). |
| Punto de control | Suite verde, A y B aplicadas y verificadas, resumen para ti. Nada visible para el cliente todavía y **ningún candado nuevo**: el servicio sigue funcionando como hoy. |

### 19-B — Consulta y validación del cliente, GPS y entrega

| Qué | Contenido |
|---|---|
| Migración C | Función de respuesta del cliente (validar / validar con observaciones / desacuerdo), resolución del administrador, tipos de notificación nuevos (ampliar el CHECK de `notificaciones.tipo`), si se decide anonimización de comentarios, ajuste de `anonimizar_cuenta` (con md5 guard propio). |
| Migración D | Candado ES426 en `cambiar_estado_servicio` (**de última**, tras desplegar el backend). |
| Backend | Casos de uso del cliente, resolución del administrador, notificaciones, `PrecondicionReporteComparativoValidado`. |
| App | Pantalla del cliente (comparativo confirmado + reporte inicial, validar/desacuerdo), aviso en la tarjeta, botón de entrega del conductor condicionado a la validación (falla cerrado, como el de HU18), prueba manual de GPS en la final. |
| Pruebas | Matriz de seguridad (cliente ajeno, conductor ajeno con el mismo 404 que inexistente, admin solo lectura); integración con candado ES426; pruebas manuales M-xx. |

### ¿Uno o dos PR?

**Recomiendo dos PR secuenciales** (19-A mergeado antes de abrir 19-B desde `develop`), con una rama por bloque (`feature/HU19-reporte-comparativo-entrega` para A y una derivada para B). Razones: A es seguro de fusionar solo (no cambia ningún comportamiento visible ni candado); la migración ES426 es la de mayor riesgo y conviene revisarla aislada; el tamaño total (dos migraciones más cada una con verificar+reversa+prueba SQL, módulo backend, dos pantallas) pasaría de lo revisable. Contra: la dependencia de B sobre A obliga a esperar el merge; y el `ES426` dejaría de estar cubierto por el mismo PR que lo motiva. Si prefieres **un PR** (un solo checkpoint de revisión), es viable con dos «hitos» en commits separados y la regla de no aplicar la migración del candado hasta el final. Tú decides (decisión 13). Mi instrucción original: una rama y no hacer push; esa parte sigue.

---

## 14. Estado real de los tests (antes de tocar nada)

Ejecutado el 2026-10-23 sobre `develop` + rama nueva sin cambios de código (los únicos archivos modificados son los previos: `.gitignore` y `tsconfig.json`; `.agents/` y `skills-lock.json` sin seguimiento).

| Suite | Resultado | Notas |
|---|---|---|
| Backend `vitest run` (aislada) | **182 archivos, 4 401 pruebas, 0 fallos** (39 s) | Segunda corrida, sola en la máquina. |
| Backend `tsc --noEmit` | 0 errores | |
| Backend `oxlint src/ test/` | 0 hallazgos (sin salida) | |
| App `vitest run` | **127 archivos, 2 110 pruebas, 0 fallos** (20 s) | |
| App `tsc --noEmit` | 0 errores | |
| App `expo lint` | Sin avisos (solo imprimió la carga de `.env.local`) | |

**Hallazgo en tests (flakiness):** la primera corrida del backend se hizo a la vez que la de la app (y otra del backend por un error mío de lanzamiento) y dio 1 y 2 fallos: `CA-25 · ningún archivo del backend fuera de la inspección usa «fotos finales»…` (en aislamiento pasa 26/26) y dos `Test timed out in 5000ms`. Es sensibilidad a carga, no fallos reales. Las suites completas deben correr **solas**; lo anoto para la tarea de baseline.

**Integración (`test:hu13`, `test:hu15`, `test:hu18`, `test:hu33`): NO ejecutadas.**
- El demonio de Docker no corre (§0.5), el backend no responde en `:3000` ni `:3100`, así que no puedo recrear el contenedor ni hacer `printenv DANOS_IA_ACTIVA VISION_ACTIVA`.
- Además, el encabezado de `probar-flujo-hu18.mjs` dice que escribe en la base y en Storage compartidos y que «lo ejecuta Sofía. NO lo ejecuta Claude». Sin `--confirmo` el script es de solo lectura (`--prueba-en-seco`), pero necesita el backend arriba.
- Para tener este número: abre Docker Desktop, corre `docker compose up -d --force-recreate backend` y dime si lo ejecuto yo en seco (`--prueba-en-seco`) o lo corres tú. Último resultado conocido en el repo: `test:hu18` 61/61 (commit `fabc21b`, HEAD~3 de `develop`) y `test:hu33` 107/107 (memoria del proyecto). Esos números son de otro día: no son baseline de hoy.
- En `backend/.env` (leído hoy, sin copiar claves): `DANOS_IA_ACTIVA=false`, `VISION_ACTIVA=false`, `DANOS_TIMEOUT_MS=90000`.

---

## 15. Búsquedas sin filtros (sin `grep -v spec`) y hallazgos en tests

Búsqueda: `grep -rnI` en todo el repo (excluyendo solo `node_modules`, `dist`, `.git`, `.expo`).

1. **Consumidores de `hu18_comparativo_final`:** ningún archivo `.ts` (ni de producción ni de prueba). Solo la usan SQL (`prueba-ejecutable.sql` E50-E55, líneas 356-557), los `verificar/reversa`, y **`backend/scripts/probar-flujo-hu18.mjs:829` y `:888`, que la llaman con `p_angulos: []` y un UUID aleatorio**, o sea, solo prueban que existe y responde; no su contenido. El contenido solo está probado en SQL. HU19 necesita pruebas de backend para su uso real.
2. **Menciones de HU19 en el código:** `PanelConductor.tsx:286` (modal «Próximamente… (HU19)»), `inspeccion-final.controller.ts:49` (comentario «la verá a través de la HU19»), y comentarios de `.env` / `.env.example` (`# … HU18, HU19`). Ninguna lógica.
3. **Reglas de código de HU18 que HU19 no debe romper:** `backend/src/inspecciones/inspeccion-final.reglas-de-codigo.spec.ts` — CA-5 (los archivos de la inspección final no importan IA/visión/red) y CA-25 (el backend de HU16/HU17 no usa «fotos finales»). Por eso la IA de HU19 **debe ir en un módulo aparte**, sin editar archivos propios de la inspección final. En la app existen espejos de estas reglas: `frontend/src/features/inspeccion/presentation/terminologiaFotosFinales.fuente.test.ts`. Hay que usar «reporte comparativo» y no «fotos finales» fuera de la inspección.
4. **Candado ES424/ES425 y matriz:** `matriz-transiciones.spec.ts:88-89, 167-168` espera 86 filas; si ES426 no toca la matriz, no cambia. Los `*-verificar.sql` de HU15-C y HU18-C fijan el md5 de la función; no hay test automático (vitest) que lo compare contra la base: son consultas manuales.
5. **Rate limits:** el limitador es en memoria y sus pruebas no cubren más de una instancia (limitación documentada por HU15).
6. **Backlog y numeración:** §0.1 y §0.2.

---

## Decisiones que necesito de Sofía

Cada una con mi recomendación.

1. **¿Se enviarán a un proveedor externo las fotos inicial + final?** Falta la respuesta escrita de Kavantic (retención, entrenamiento, país, contrato) y nada en el aviso de privacidad ni en la política de datos lo cubre. **Recomiendo:** construir HU19 completa con el proveedor **apagado** (`DANOS_IA_ACTIVA=false`); activarlo solo cuando haya respuesta escrita aceptable y se haya actualizado el aviso de privacidad / política de datos y el aviso en pantalla. Es la misma decisión que HU15 T31, aún abierta.
2. **¿Existe el reporte en modo manual?** (IA apagada, falla, o tope excedido). **Recomiendo sí:** el conductor marca por ángulo «igual» o registra la diferencia; `generado_por='manual'`; el cliente ve el aviso «Revisado por tu conductor, sin análisis automático». Es la única forma de probar y entregar sin el proveedor.
3. **Puerto de comparación.** **Recomiendo A** (puerto nuevo, 1 llamada por ángulo con 2 imágenes, topes propios), reutilizando el cliente HTTP y la configuración `VISION_*`; no reutilizar `danos-v4` ni su cruce por celda.
4. **Definición del porcentaje.** **Recomiendo A** («ángulos sin cambios sobre ángulos comparados»), calculado tras la auditoría, siempre acompañado de la cobertura; sin porcentaje si no hay ángulos comparables.
5. **«Preexistente».** **Recomiendo** que salga del cruce por ángulo con el reporte inicial **aceptado**, y que lo confirme el conductor (`hallazgo_inicial_id`); la IA nunca lo declara. Sin reporte aceptado (bypass del administrador): el reporte lleva la advertencia «sin base de preexistentes». Los hallazgos aceptados con `no_coincide` cuentan, marcados.
6. **Si el cliente no está de acuerdo.** **Recomiendo la opción 1:** escala al administrador, bloquea la entrega, una sola ronda, comentario obligatorio. **Silencio ≠ aceptación.** Confirmar con Credilondon el texto legal del desacuerdo del reporte final.
7. **Quién entrega.** **Recomiendo el conductor**, tras `validado_cliente` o `resuelto_admin`; no hay transición automática.
8. **Candado ES426** (tercera modificación de `cambiar_estado_servicio`) más precondición en backend, con bypass del administrador con motivo. **Recomiendo sí**, en migración propia **de última**, con aviso a HU09, HU15, HU18 y HU22.
9. **Texto libre.** El criterio pide comentario del cliente al desacuerdo. **Recomiendo** permitirlo (≤ 500) y extender `anonimizar_cuenta` como hizo HU15-D, con aviso a la dueña de HU33; la alternativa (lista cerrada de motivos) no cumple tu criterio.
10. **Plazos.** ¿Hay un plazo máximo para que el cliente responda (HU15 usa 24 h solo para marcar «sin respuesta»)? **Recomiendo** el mismo cálculo al leer, sin cambio de estado, y sin aceptación automática.
11. **Disparo de la generación.** **Recomiendo** que se cree al cerrar la inspección final, de forma idempotente y asíncrona (patrón de HU15), enganchado desde el módulo nuevo para no editar la inspección final (CA-5).
12. **Backlog y numeración.** **Recomiendo** actualizar `docs/backlog/product-backlog.md` a la v2.3 (HU19 ampliada, HU20 absorbida) y nombrar todo lo de esta historia «HU19», dejando la migración `hu20_registro_lavadero` como está. Necesito el texto de la v2.3 o que me confirmes que lo copie de tu mensaje.
13. **Uno o dos PR.** **Recomiendo dos** (A y luego B). Si prefieres uno, lo hago con la migración del candado al final.
14. **PDF.** ¿«Reporte» incluye PDF descargable? **Recomiendo** dejarlo fuera de HU19 (consulta en pantalla, como el reporte inicial) y registrarlo como mejora.
15. **Entorno para las pruebas de integración.** Necesito que arranques Docker Desktop (o me digas que lo haga otra persona) y si quieres que corra yo los `--prueba-en-seco` o los corres tú. **Recomiendo** que los corras tú, como en HU18.

**Me detengo aquí. No avanzo a la Fase 2 hasta tu respuesta.**
