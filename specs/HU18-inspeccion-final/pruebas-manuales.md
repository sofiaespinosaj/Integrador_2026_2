# HU18 · Pruebas manuales de la inspección final (T39, T39b)

> Las ejecuta Sofía (T40), en **iPhone y Android**, con cuentas y servicio **desechables**, **después de ejecutar la migración C (T27)** y con el backend desplegado (T26). Este archivo solo las describe: nada de lo que dice se ha ejecutado.
>
> Qué prueban: [requirements.md](requirements.md) (RH18-xx, CA-xx) y [tasks.md](tasks.md) (lista M-01 a M-22). Lo que ya cubre el script `npm run test:hu18` no se repite aquí salvo donde hace falta verlo con los ojos (M-22 lo ejecuta el script).

## 1. Antes de empezar

| Requisito | Cómo se comprueba |
|---|---|
| Backend con HU18 desplegado (T26) | `npm run test:hu18 -- --prueba-en-seco` termina en PASS (solo lee). |
| Migración C ejecutada (T27) | `sql/C-verificar.sql` revisado (informa el estado de la función y del bloque ES425). Sin C, M-12 a M-14 se pueden ver en la app, pero **ES425 no actúa** y el candado de la base no queda probado. |
| App apuntando al backend | `frontend/.env.local` con `EXPO_PUBLIC_API_URL` = tu IP actual y el puerto del backend. |
| Tipos de rutas regenerados | Arranca Expo con `--clear` una vez: la ruta nueva `inspeccion-final/[servicioId]` se registra. |
| Tres cuentas desechables | **Conductor** de prueba (verificado, con las políticas al día), **cliente** de prueba (con un vehículo) y **administrador** de prueba (fila en `administradores`). No uses cuentas reales. |

## 2. Preparar el servicio de prueba (T39b)

Hace falta un servicio **asignado al conductor de prueba**, en `en_camino_regreso`, con la **inspección inicial cerrada y fotos reales** (para que la guía de la inicial se vea y los 10 ángulos obligatorios sean exigibles). Hay dos caminos; **recomiendo la A**.

| | **A · Servicio sembrado con SQL** (recomendada) | **B · Avanzar con la app y el administrador** |
|---|---|---|
| Idea | `sql/crear-servicio-prueba-final.sql` inserta el servicio **ya** en `en_camino_regreso`, con una inspección inicial cerrada cuyas filas de fotos apuntan a los **mismos archivos** de otra inspección que ya existe (derivado de `clonar-inspeccion-para-prueba.sql` de HU15). | El conductor hace de verdad la inspección inicial en la app (10 fotos reales) y el administrador lleva el servicio a `en_camino_regreso` con motivo. |
| Tiempo | Minutos. | Una inspección completa a mano más los pasos del administrador. |
| Fotos | Las de la inspección origen (ya existen). | Las que tomes; quedan en Storage. |
| Servirá para | M-01 a M-18. | M-01 a M-18 y, de paso, un ensayo de M-20. |
| Riesgo principal | **Los archivos del bucket quedan compartidos** con la inspección origen: no borres objetos de Storage desde el panel mientras exista la original. | Si algo se salta mal queda un servicio a medias (se limpia igual). |
| Candado `ES424` (reporte aceptado) | No interviene: el servicio **nace** en `en_camino_regreso`, sin pasar por el motor de estados. | Solo frena al **conductor**. El administrador corrige estados con motivo (≥ 10 caracteres) y no pasa por `ES424`. |
| Historial de estados | Una sola fila (la del alta, sin actor): así se ve que es de prueba. | Una fila por cada paso, con el motivo del administrador. |

### Opción A · pasos

**Qué hace Sofía en Supabase (SQL Editor, rol postgres):**

1. Abre `sql/crear-servicio-prueba-final.sql`. Ejecuta el **PASO 1** (solo lectura) y elige: una inspección **inicial cerrada** con las 10 obligatorias confirmadas (ojalá con «asientos»), el **cliente** de prueba (que tenga un vehículo) y el **conductor** de prueba.
2. Pega esos uuid donde dice `PEGA-AQUI-…` en el **PASO 2** y ejecútalo. Revisa la tabla final: `estado_servicio = en_camino_regreso`, `estado_inicial = cerrada`, fotos iniciales = las confirmadas de la origen y `finales_existentes = 0`. Si cuadra, `commit`; si no, `rollback`.
3. Anota el `servicio_id` que devuelve (lo necesita la limpieza).

**Qué hace en la app:** entra con el conductor de prueba. El servicio aparece en «Servicios asignados» como «En camino de regreso» con el botón «Iniciar inspección final».

**Detalles que conviene saber:**

- Los ángulos que la inspección origen no tenga (por ejemplo **baúl** o **habitáculo**) quedan **sin foto inicial a propósito**: sirven para M-04.
- Para **M-05** (final de un servicio **sin** inspección inicial cerrada) hace falta un segundo servicio sin los dos inserts de inspección; el script no lo hace, así que M-05 es **opcional** y exige adaptar una copia del PASO 2 (decisión tuya).

### Opción B · pasos

1. Crea el servicio desde la cuenta del cliente de prueba (o reutiliza uno desechable) y llévalo hasta `inspeccion_inicial` con el conductor de prueba, como en una prueba normal de HU13.
2. Con el conductor, **haz la inspección inicial completa con fotos reales** y ciérrala.
3. Con el **administrador** de prueba, lleva el servicio de `inspeccion_inicial` a `en_camino_regreso` con un motivo de **10 o más caracteres** (la matriz de HU09 permite al administrador corregir entre los hitos 2 y 10, saltando, siempre con motivo). Sin motivo el servidor responde 400.
4. Abre la app con el conductor: el servicio aparece en `en_camino_regreso`.

> Si prefieres que el servicio recorra el reporte y el lavadero, el conductor sí queda frenado por `ES424` hasta que el cliente acepte el reporte: es el camino real y también vale, pero es largo.

### Limpieza (al terminar T40)

`sql/limpiar-pruebas-hu18.sql`, en el SQL Editor:

1. Cambia los correos de tus cuentas de prueba y la lista `conservar` (los servicios de origen de las fotos: **no los borres**). Ejecuta **A0**, **A1** y **A2** por separado y revisa qué se borraría.
2. La **parte B** termina en `ROLLBACK`: nada se borra hasta que cambies esa última línea por `COMMIT`. Borra los servicios marcados «Servicio de prueba HU18» y, por cascada, inspecciones, fotos y excepciones.
3. **Storage:** borrar filas no borra archivos. La consulta A2 lista las rutas; borra del bucket **solo** las que dicen `usada_por_otras = false` (suelen ser las fotos finales tomadas en la prueba). Los archivos compartidos con la inspección origen **no se tocan**.
4. En la opción B, los servicios no llevan la marca «Servicio de prueba HU18»: bórralos aparte (o por sus ids) con la misma lógica.
5. Borra las cuentas desechables de Auth cuando ya no hagan falta.

## 3. Pruebas

Marca en la tabla de la sección 4 el resultado de cada una en cada plataforma. Los textos entre «» son los que debe mostrar la app.

| N.º | Pasos | Resultado esperado |
|---|---|---|
| **M-01** | Con el servicio en `en_camino_regreso`, abre la tarjeta del conductor y pulsa «Iniciar inspección final». | Lista de ángulos con los 10 obligatorios exigidos y el contador «Excepciones: 0 de 3». El resumen dice «0 de 10 ángulos listos». |
| **M-02** | Abre el ángulo de frente: mira la miniatura «Así se recibió» (foto inicial de guía) junto a la cámara, toma la foto y confírmala. | La miniatura se ve; **al tocarla se amplía** a pantalla completa y se cierra con «Cerrar» (o el botón atrás); la toma pasa a «confirmada»; sin errores. |
| **M-03** | Repite M-02 con el celular en horizontal. | La guía queda en el panel lateral, sin tapar la silueta ni el obturador. |
| **M-04** | Mira un ángulo **sin foto inicial**. Si es **opcional** (por ejemplo baúl): en la lista. Si es **obligatorio** sin foto inicial (por ejemplo, el servicio de M-05): ábrelo y mira la cámara. | Opcional sin foto inicial: en la lista dice «No se exige en esta inspección», no se puede abrir y no ofrece excepción. Obligatorio sin foto inicial: la cámara muestra «Sin foto inicial de este ángulo», **sin error** y se puede tomar la foto. |
| **M-05** | *(Opcional)* Abre la final de un servicio **sin inspección inicial cerrada**. | Se exigen los 10 obligatorios; ninguna miniatura; sin error. |
| **M-06** | En un ángulo exigido, en la cámara pulsa «No puedo tomar esta foto» y elige un motivo. | Solo los 5 motivos de la lista, **sin campo de texto**; el ángulo muestra «Con excepción» y su motivo; el contador queda en «Excepciones: 1 de 3». |
| **M-07** | Registra 3 excepciones y prueba una cuarta. | La cuarta ya no se ofrece o se rechaza con «Llegaste al máximo de excepciones…» (409); el contador queda en «3 de 3». |
| **M-08** | Retira una excepción con «Retirar excepción». | El ángulo vuelve a pendiente; el contador baja. |
| **M-09** | Registra una excepción en un ángulo (por ejemplo «Excepciones: 1 de 3»). **En la lista, ese ángulo ya no se abre: primero pulsa «Retirar excepción».** Después abre el ángulo, toma la foto y confírmala. | Al retirar, el ángulo vuelve a pendiente y el contador **baja** («Excepciones: 0 de 3»). Con la foto confirmada, el ángulo queda hecho y el contador no sube. Se puede registrar otra excepción en otro ángulo. Al cerrar, la excepción retirada no cuenta como activa (en la base queda `retirada`). |
| **M-10** | Intenta cerrar con ángulos pendientes y luego con todos cubiertos. | Pendientes: «Cerrar inspección final» deshabilitado y «Faltan n ángulos…»; completos: cierra y aparece «Inspección final cerrada» / «Inspección final completa» en la tarjeta. |
| **M-11** | Con la final cerrada, intenta repetir una toma, registrar o retirar una excepción. | No hay acciones disponibles (solo lectura); si se fuerza por la API, mensaje de inspección cerrada; nada cambia. |
| **M-12** | En `en_camino_regreso` con la final **sin cerrar**, mira el botón de entrega en el detalle del servicio. | «Confirmar Entrega del Vehículo» **deshabilitado**, con «Primero cierra la inspección final» y el botón «Ir a la inspección final». |
| **M-13** | Con la final cerrada, pulsa «Confirmar Entrega del Vehículo». | Habilitado; el servicio pasa a `vehiculo_entregado`. |
| **M-14** | En el detalle del servicio, activa el modo avión y vuelve a abrirlo. | Botón **deshabilitado** con «No se pudo comprobar la inspección final» y «Reintentar»; al reconectar y reintentar, se habilita si la final está cerrada. |
| **M-15** | En la inspección final, activa el modo avión: intenta cerrar y registrar una excepción; sube una foto y reconecta. | Cerrar y excepción muestran el error de conexión y **no se encolan**; la última vista sigue visible con el aviso «Sin conexión»; la foto se reintenta con la misma clave, sin duplicarse. |
| **M-16** | Con la cuenta del **cliente** dueño del servicio, busca cualquier acceso a la inspección final. | No hay pantalla ni dato de la final; las rutas responden 403 (por ejemplo `GET /servicios/<id>/inspeccion-final` con su token). |
| **M-17** | Con el **administrador**, consulta la final y sus excepciones (la API con su token o `consultas/01-telemetria.sql`). | Solo lectura; se ve la hora de entrada a `en_camino_regreso`, `cerrada_at` y su diferencia; escribir da 403. |
| **M-18** | Con un servicio en `en_camino_regreso` **sin final**, el administrador pasa a `vehiculo_entregado` con motivo (≥ 10 caracteres). | Pasa y queda en `historial_estados` con el motivo; sin motivo (o con uno corto) falla con 400. |
| **M-19** | Repite lista, captura, selector de excepción y resumen a ~320 dp y con texto grande. | Nada se desborda, sin «NaN», «undefined» ni «null», táctiles de al menos 44 dp. |
| **M-20** | **No regresión:** haz una inspección **inicial** completa, el reporte, la aceptación del cliente y «Llevar al lavadero». | Todo se comporta exactamente como antes. |
| **M-21** | Revisa los textos de la final y el aviso del cliente al llegar a `lavado_terminado`. | Nunca «evidencias del lavado» ni «vehículo terminado» en la final; el aviso dice «Revisa la evidencia del lavado». |
| **M-22** | Con el script: `npm run test:hu18 -- --confirmo --con-eliminacion` (desde `backend/`). | El paso de eliminación elimina un conductor y un cliente desechables sin error y la final cerrada y su excepción permanecen. |

### Después de la última prueba: la consulta de tiempo (criterio 36)

Con la **final real ya cerrada** (la de M-10 o M-13), ejecuta en el SQL Editor, **solo lectura**, [`consultas/01-telemetria.sql`](consultas/01-telemetria.sql):

| Qué mirar | Resultado esperado |
|---|---|
| Sección 1: excepciones por inspección | Tu final aparece con sus excepciones activas y retiradas (por ejemplo las de M-06 a M-09). |
| Sección 2: tiempo entre la entrada a `en_camino_regreso` y el cierre | Tu servicio aparece con `entro_en_camino_regreso`, `cerrada_at` y una `diferencia` positiva. |

Si el servicio lo creó `crear-servicio-prueba-final.sql` (opción A), su historial tiene una sola fila y sin actor: la hora de entrada es la del alta de prueba; es lo esperado. Con la opción B, la hora es la del paso real del administrador. Anota en la tabla de resultados que lo ejecutaste y qué diferencia salió. Con esto queda comprobado el criterio 36.

### Notas de contraste con el diseño (a decidir antes de T40)

1. **Guía (M-02, M-04):** cumple el diseño §6 (T31b): la miniatura se amplía con un toque y, si el ángulo no tiene foto inicial, la cámara dice «Sin foto inicial de este ángulo». Si la app **no pudo saber** si la hay (error de red), dice «No se pudo cargar la foto inicial»: es otro texto a propósito, para no hacerse pasar por «sin foto».
2. **Opcional no exigido vs. obligatorio sin foto inicial:** el opcional sin foto inicial **no se exige** y no se abre; el obligatorio sin foto inicial **sí se exige** y muestra «Sin foto inicial de este ángulo» en la cámara.
3. **M-12 a M-14** son ayudas de interfaz: el candado real es el del backend y el de la base (ES425). Por eso M-13 solo es concluyente con la migración C ejecutada.

## 4. Resultados por plataforma

Escribe **ok**, **fallo** (con la causa) o **pendiente**. Pega aquí la tabla al terminar T40.

| N.º | iPhone | Android | Observaciones |
|---|---|---|---|
| M-01 | | | |
| M-02 | | | |
| M-03 | | | |
| M-04 | | | |
| M-05 | | | |
| M-06 | | | |
| M-07 | | | |
| M-08 | | | |
| M-09 | | | |
| M-10 | | | |
| M-11 | | | |
| M-12 | | | |
| M-13 | | | |
| M-14 | | | |
| M-15 | | | |
| M-16 | | | |
| M-17 | | | |
| M-18 | | | |
| M-19 | | | |
| M-20 | | | |
| M-21 | | | |
| M-22 | | | |
| CA-36 (consulta de tiempo) | — | — | **Hecho el 2026-10-22** con el servicio real: diferencia 02:45:11 entre la última entrada a `en_camino_regreso` (18:56:06) y el cierre (21:41:17). |

**Dispositivos usados:** iPhone ______ (iOS ___) · Android ______ (versión ___)
**Fecha y responsable:** ______________________
