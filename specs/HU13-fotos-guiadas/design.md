# HU13 — Diseño (Fase 2)

Base: `diagnostico.md` (§8 y §10) y `requirements.md` (aprobado con 8 ajustes, ya incorporados). **Nada de esto está ejecutado**: las migraciones son archivos, la base y Storage compartidos no se tocan, `jpeg-js` no está instalado y no hay código de la HU13.

## 0. Resumen

| Pieza | Decisión |
|---|---|
| Datos | **Se extienden** `inspecciones` (cabecera) e `inspeccion_fotos` (una fila por toma). No se crean tablas con esos nombres ni se tocan las columnas de IA/kilometraje (HU14/15/19). |
| Evidencia | Triggers que protegen la evidencia **incluso con la llave de servicio**; las **cascadas siguen funcionando** (§3.3). |
| Permisos | La app solo **lee** (conductor asignado y admin). Toda escritura va por el backend con la llave de servicio. El cliente no ve nada. |
| Storage | Bucket **privado** `inspecciones-fotos` sin políticas de usuario; lectura por **URL firmada de 180 s** emitida por el backend. |
| Calidad | **En el backend**, determinista, con `jpeg-js` (única dependencia nueva, **aún sin instalar**). Umbrales en **un solo archivo**, provisionales. |
| App | Módulo nuevo `features/inspeccion` con vistas de React Native para las siluetas (sin dependencias). Cambios mínimos en el panel (§10). |
| Limitación conocida | La HU13 **no impide** pasar a `en_camino_lavadero` sin inspección cerrada: ese candado es de la **HU15** (RF-54; también irá en el README). |

## 1. Modelo de datos

### 1.1 `inspecciones` (cabecera; ya existe, 0 filas)

Se conserva `UNIQUE (servicio_id, tipo)` y el enum `tipo = inicial | final` (la HU18 reutiliza `final`). Columnas **nuevas**, todas nulables o con default:

| Columna | Tipo | Restricción | Para qué |
|---|---|---|---|
| `estado` | text NOT NULL default `'en_curso'` | CHECK `en_curso`/`cerrada` | Estado de la **captura** (no es la confirmación del reporte de IA). |
| `cerrada_por` | uuid | sin FK a `auth.users` | Quién cerró (misma regla de HU33: puede quedar huérfano al anonimizar). |
| `cerrada_at` | timestamptz | CHECK: si `cerrada`, `cerrada_por` y `cerrada_at` no nulos | Hora del servidor (la fija el trigger). |
| `version_plantilla` | integer | CHECK ≥ 1 | Versión de la plantilla con que se cerró. |

**No se reutilizan** `confirmado_conductor_at`, `aceptado_cliente_at`, `kilometraje_*`, `reporte_ia`, `nivel_confianza`, `requiere_revision_humana`, `correcciones_cliente`, `porcentaje_coincidencia`, `observaciones_conductor`.

### 1.2 `inspeccion_fotos` (una fila por toma; ya existe, 0 filas)

Existentes: `inspeccion_id`, `angulo varchar(50)`, `foto_url text NOT NULL`, `created_at`. **Nuevas** (nulables o con default):

| Columna | Tipo | Restricción | Para qué |
|---|---|---|---|
| `id` | uuid default `gen_random_uuid()` | PK (solo si la tabla no tenía) | Identificar la toma. La consulta 02 dice si ya existía. |
| `intento` | integer default 1 | CHECK ≥ 1 | 1, 2, 3… por (inspección, ángulo). |
| `estado` | text default `'subida'` | CHECK `subida`/`confirmada`/`reemplazada`/`descartada` | Ciclo de vida (§1.4). |
| `clave_toma` | uuid | índice único parcial | Idempotencia: la genera la app (RF-30). |
| `metricas` | jsonb | CHECK objeto | Nitidez, exposición, resolución, orientación. |
| `aceptable` | boolean | | Resultado de la validación. |
| `problemas` | jsonb default `[]` | CHECK arreglo | Códigos y textos de las advertencias. |
| `con_advertencias` | boolean default false | | Se confirmó pese a las advertencias (auditoría). |
| `confirmada_por` / `confirmada_at` | uuid / timestamptz | CHECK: si `confirmada`, ambos no nulos | Quién y cuándo (hora del servidor). |

- **`foto_url` guarda la RUTA opaca privada** del bucket (`<inspeccion_id>/<uuid aleatorio>.jpg`), nunca una URL; se documenta con `COMMENT ON COLUMN`. **No se duplica** con otra columna.
- **`angulo` no lleva CHECK**: el script de HU33 inserta `'frontal'` y el backend valida contra la plantilla. El identificador de la plantilla es `frontal` (etiqueta «Frente»).
- Índices únicos: **uno vigente por (inspección, ángulo)** (`WHERE estado IN ('subida','confirmada')`), **(inspección, ángulo, intento)** y **`clave_toma`**.
- **Compatibilidad con HU33:** el `INSERT` de `probar-flujo-hu33.mjs` (`inspeccion_id`, `angulo`, `foto_url`) sigue válido (todo lo demás tiene default o es nulable) y su limpieza por `DELETE` de `servicios` sigue funcionando (§3.3). El script no se edita.

### 1.3 Hora y quién

Toda hora (`created_at`, `confirmada_at`, `cerrada_at`) la **pone la base** con `clock_timestamp()` dentro de triggers; lo que mande el cliente se ignora. El backend toma el actor del token, nunca del cuerpo.

### 1.4 Máquina de estados de una toma

```mermaid
stateDiagram-v2
    [*] --> subida: registrar toma (aceptable o con advertencias)
    subida --> confirmada: confirmar (con advertencias solo con aceptación explícita)
    subida --> descartada: descartar, o al cerrar la inspección
    subida --> reemplazada: nueva toma del mismo ángulo
    confirmada --> reemplazada: nueva toma del mismo ángulo (inspección en curso)
    descartada --> [*]
    reemplazada --> [*]
    note right of confirmada
      No se edita ni se borra. Solo puede pasar a reemplazada,
      y solo mientras la inspección está en curso.
    end note
```

Una **falla dura** (RF-19) no llega a este diagrama: se rechaza sin guardar nada. «Tomada» = `subida`; «validada» = `subida` con `aceptable` calculado.

## 2. Migraciones (archivos, sin ejecutar)

Marcas de tiempo únicas y posteriores a `20261012000000`. En LF. Validadas con **pglast 8.5** (analizador de PostgreSQL, en un entorno temporal fuera del repositorio, **sin base**): los 16 `.sql` (migraciones, verificaciones, reversas, prueba y consultas) y **22 cuerpos PL/pgSQL** sin errores. Eso **no prueba el comportamiento ni los nombres de objetos**: lo hacen las verificaciones y la prueba ejecutable al correrlas tú.

| # | Archivo | Qué hace | Guardia | Verificación / reversa |
|---|---|---|---|---|
| **A** | `supabase/migrations/20261013000000_hu13_a_esquema_inspeccion.sql` | Columnas, CHECK, índices y comentarios (§1). | Existen las tablas y las cascadas `servicios → inspecciones → inspeccion_fotos` son `CASCADE`. Repetible. | `A-verificar.sql` / `A-reversa.sql` (se detiene si hay filas) |
| **B** | `…000100_hu13_b_candados.sql` | 9 funciones y 8 triggers de evidencia, `hu13_registrar_toma`, `hu13_cerrar_inspeccion`. | Existe la migración A. Funciones **nuevas**: no hay cuerpo que comparar; `B-verificar` registra el md5 sin `\r`. | `B-verificar.sql` + `prueba-ejecutable.sql` / `B-reversa.sql` |
| **C** | `…000200_hu13_c_permisos_y_politicas.sql` | `REVOKE`, borra todas las políticas actuales, crea 4 de solo lectura. | **md5 de las políticas actuales** de cada tabla (sustituye al md5 de una función: aquí lo que se reemplaza son políticas). Reconoce «ya aplicada». | `C-verificar.sql` + `prueba-ejecutable.sql` / `C-reversa.sql` |
| **D** | `…000300_hu13_d_bucket_privado.sql` | Bucket privado, 5 MB, solo `image/jpeg`, sin políticas. | Se detiene si hay una política de `storage.objects` sin `bucket_id` para `anon`/`authenticated`/`public` (abriría el bucket). | `D-verificar.sql` / `D-reversa.sql` (solo si está vacío) |

Archivos de apoyo: `consultas/02-guardas-y-respaldo.sql` (solo lectura) y `sql/pendientes/prueba-ejecutable.sql`.

**⚠ Dato que falta y que no invento:** la guardia de **C** compara con el md5 de las políticas que existen hoy, y la **reversa de C** necesita sus definiciones exactas. Solo conozco sus **nombres** (`participantes_actualizan_inspeccion`, `participantes_ven_fotos`, `conductor_sube_fotos`, `admin_todo`, y probablemente una de lectura de la cabecera). La **consulta 02** devuelve ambos (`md5_politicas` y las sentencias `crear_politicas` ya armadas). Mientras valgan `PENDIENTE_CONSULTA_02`, **C se detiene a propósito** y `C-reversa` también. La misma consulta devuelve si `inspeccion_fotos` ya tenía `id`/PK, las cascadas reales, las columnas NOT NULL de `inspecciones` y si hay políticas de `storage.objects` abiertas.

### 2.1 Orden de ejecución y puertas

1. 👤 Ejecutar **`consultas/02`** y pasarme el JSON → yo completo los md5 de C y la reversa de C. *(solo lectura)*
2. 🚧 **A** → `A-verificar` (todo_ok). *Aviso 1.*
3. 🚧 **B** → `B-verificar` y `prueba-ejecutable` (`ok_candados = true`). *Aviso 2.*
4. 🚧 **D** → `D-verificar`. *Aviso 3.* (puede ir antes o después de B)
5. Backend desplegado (`npm run build` + `docker restart lavacarti-backend`, **cuando tú lo digas**).
6. 🚧 **C** (la última) → `C-verificar` y `prueba-ejecutable` otra vez (`ok_permisos = true`). *Aviso 4.* C va de última por una razón práctica: es la que cambia permisos de tablas compartidas, y nada del código existente usa esas tablas con token de usuario (verificado por búsqueda: solo `probar-flujo-hu33.mjs`, con llave de servicio).

Ninguna se ejecuta sin tu confirmación; cada una se detiene sola si su guardia falla.

## 3. Candados de evidencia

### 3.1 Qué hace cada trigger

| Tabla | Evento | Regla |
|---|---|---|
| `inspeccion_fotos` | INSERT | Solo en inspección **en curso**; solo como `subida` y sin datos de confirmación; `created_at` = hora del servidor. |
| | UPDATE | `id`, `inspeccion_id`, `angulo`, `intento`, `foto_url`, `clave_toma`, `metricas`, `aceptable`, `problemas`, `created_at` **nunca** cambian. Estado: `subida→confirmada\|descartada\|reemplazada` y `confirmada→reemplazada`, con la inspección en curso. Al confirmar, `confirmada_at` = hora del servidor y exige `confirmada_por`. La confirmación (`con_advertencias`, `confirmada_*`) no se modifica después. |
| | DELETE | Solo si la inspección **ya no existe** (cascada). |
| `inspecciones` | INSERT | Siempre en curso, sin datos de cierre. |
| | UPDATE | `servicio_id` y `tipo` no cambian. `en_curso→cerrada` exige `cerrada_por`; `cerrada_at` = hora del servidor. Cerrada: **no cambian** `estado`, `cerrada_por`, `cerrada_at`, `version_plantilla`; **las columnas de IA/kilometraje/aceptación siguen editables** (son de HU14/15/19). |
| | DELETE | Solo si el servicio **ya no existe** (cascada). |
| ambas | TRUNCATE | Bloqueado (los triggers de fila no lo detectan). |

### 3.2 Por qué también con la llave de servicio

`service_role` salta RLS pero **no** los triggers. Así el backend, que sí puede escribir, no puede alterar evidencia confirmada ni por error ni por un bug.

### 3.3 Cascadas (RF-28, ajuste 4)

**Problema:** un trigger `BEFORE DELETE` que bloquee todo borrado rompería `ON DELETE CASCADE` desde `servicios` (limpieza de `test:hu13`, `probar-flujo-hu33.mjs`, futuras limpiezas).
**Solución:** el borrado de una foto se permite **solo si su inspección ya no existe**; el de una inspección, **solo si su servicio ya no existe**. En una cascada, la acción referencial corre *después* de borrar el padre, así que el padre ya no se ve; en un `DELETE` directo, el padre sigue ahí y falla.
**Por qué no `pg_trigger_depth() > 1`:** también sería verdadero para cualquier otro trigger que borrara fotos (por ejemplo uno futuro); comprobar el padre expresa exactamente la intención («esto es una cascada») y no depende de cómo se anidan los triggers.
**Cómo se prueba:** `prueba-ejecutable.sql` (T12–T14) crea una inspección con fotos confirmadas, la cierra y luego **borra el servicio**: debe funcionar y no dejar filas; un `DELETE` directo de la foto y de la inspección debe fallar. Si otra tabla impide borrar ese servicio (FK ajena), lo informa como «omitida», no como éxito.
**Riesgo residual:** esa comprobación depende del orden de visibilidad de PostgreSQL en la acción referencial; si la prueba T14 fallara, **B-reversa** deja todo como estaba y se rediseña (la alternativa es un `ALTER TABLE … DISABLE TRIGGER` controlado en las limpiezas, que se descarta por frágil).

### 3.4 Funciones del backend (SECURITY INVOKER, solo `service_role`)

supabase-js no hace transacciones de varias sentencias; para no dejar una toma confirmada marcada como reemplazada sin la nueva:

- `hu13_registrar_toma(inspeccion, angulo, clave_toma, ruta, metricas, aceptable, problemas)`: bloquea la inspección (`FOR UPDATE`), devuelve la toma existente si la `clave_toma` ya está (idempotente), marca la vigente del ángulo como `reemplazada`, calcula `intento = max + 1` e inserta. Errores: `inspeccion_no_existe` (`P0002`), `inspeccion_cerrada` (`P0001`).
- `hu13_cerrar_inspeccion(inspeccion, actor, obligatorios[], version)`: verifica que cada ángulo obligatorio tenga una toma **confirmada**; si faltan devuelve `{cerrada:false, faltan:[…]}`; si no, descarta las `subida` pendientes y cierra. Repetirla sobre una cerrada es idempotente.

`SECURITY INVOKER`, `search_path = public, pg_temp`, `REVOKE ALL … FROM public, anon, authenticated`, `GRANT EXECUTE … TO service_role`.

## 4. Permisos y políticas (migración C)

| Antes (consulta 01) | Después |
|---|---|
| `anon` y `authenticated`: todos los privilegios de tabla | `anon`: nada. `authenticated`: solo `SELECT` (lo filtra RLS). `service_role`: sin cambios. |
| Cliente y conductor: `UPDATE` de cualquier columna de `inspecciones` | Nadie de la app escribe. |
| Cliente y conductor leen fotos directo; conductor inserta fotos | Solo lectura para **conductor asignado** y **administrador**. El cliente no ve nada (la HU15 abrirá su lectura). |
| `admin_todo` (ALL: puede borrar y modificar) | `admin_ve_inspeccion` / `admin_ve_fotos`: solo `SELECT`. |

Políticas nuevas: `conductor_asignado_ve_inspeccion`, `admin_ve_inspeccion`, `conductor_asignado_ve_fotos`, `admin_ve_fotos`. El «asignado» se resuelve con `servicios.conductor_id → conductores.user_id = auth.uid()`. `prueba-ejecutable.sql` (P01–P09) comprueba con tokens simulados que **un cliente y otro conductor no leen ni escriben**, que el asignado **lee pero no escribe**, que `anon` no lee y que la app no puede llamar a las funciones del backend.

## 5. Plantilla de ángulos (dato)

Vive en `backend/src/inspecciones/domain/plantilla-angulos.ts` y el **backend la entrega a la app** (`GET …/inspeccion`), de modo que no hay una copia en la app que pueda divergir (la HU18 usa la misma).

```ts
export const VERSION_PLANTILLA = 1;
export type Orientacion = 'apaisada' | 'vertical' | 'cualquiera';
export interface AnguloPlantilla {
  id: string; etiqueta: string; instruccion: string;
  obligatorio: boolean; orientacion: Orientacion; silueta: SiluetaId; orden: number;
}
```

| orden | id | Etiqueta | Obligatorio | Orientación | Silueta |
|---|---|---|---|---|---|
| 1 | `frontal` | Frente | sí | apaisada | `frente` |
| 2 | `trasera` | Trasera | sí | apaisada | `trasera` |
| 3 | `lateral_izquierdo` | Lateral izquierdo | sí | apaisada | `lateral` |
| 4 | `lateral_derecho` | Lateral derecho | sí | apaisada | `lateral` |
| 5 | `capo` | Capó | sí | apaisada | `capo` |
| 6–9 | `rueda_delantera_izquierda`, `rueda_delantera_derecha`, `rueda_trasera_izquierda`, `rueda_trasera_derecha` | Rueda … | sí | cualquiera | `rueda` |
| 10 | `tablero` | Tablero | sí | apaisada | `tablero` |
| 11 | `asientos` | Asientos | no | cualquiera | `interior` |
| 12 | `baul` | Baúl | no | cualquiera | `baul` |
| 13 | `habitaculo` | Habitáculo | no | apaisada | `interior` |

La lista y las orientaciones son propuesta; **decide Credilondon**. Cambiarlas = subir `VERSION_PLANTILLA`. Los tests recorren la lista (ids únicos, ≤ 50 caracteres, `frontal` presente) y una prueba de fuente impide ids de ángulo escritos fuera de este archivo.

## 6. Módulo de calidad

### 6.1 Estructura (Clean Architecture, módulo nuevo `backend/src/inspecciones/`)

```
domain/        plantilla-angulos.ts · umbrales-calidad.ts · reglas-captura.ts · problemas.ts · errores.ts
application/   abrir-inspeccion · obtener-inspeccion · subir-toma · confirmar-toma · descartar-toma · cerrar-inspeccion
               · obtener-url-foto · (.use-case.ts + .spec.ts)  ·  puertos: validador-calidad-imagen.ts · almacen-fotos.ts · inspecciones.repositorio.ts
infrastructure/ analizador-jpeg.ts (firma, segmentos, EXIF, límites; sin dependencias)
               · validador-calidad-jpegjs.ts (decodifica y mide) · semaforo.ts
               · supabase-almacen-fotos.ts · supabase-inspecciones.repositorio.ts
presentation/  inspecciones.controller.ts · dto/
```

**Puerto:** `abstract class ValidadorCalidadImagen { abstract validar(jpeg: Buffer, angulo: AnguloPlantilla): Promise<ResultadoCalidad> }`. El resto del sistema no sabe que existe `jpeg-js`: cambiar de decodificador es cambiar una clase.

### 6.2 Métricas (todas deterministas)

1. **Resolución:** ancho y alto leídos del encabezado JPEG (marcador SOF) **antes de decodificar**; lado largo y corto.
2. **Gris:** `Y = (299 R + 587 G + 114 B) / 1000`.
3. **Tamaño de trabajo fijo:** lado largo **1024 px** (reducción por promedio de área; no se amplía). La varianza del Laplaciano depende de la resolución; por eso se fija.
4. **Nitidez por zonas:** Laplaciano de 4 vecinos sobre el gris de trabajo; teselas de **64 × 64 px** (solo teselas completas); varianza del Laplaciano en cada tesela; **nitidez = percentil 95 provisional de esas varianzas** (nearest-rank). Una sola varianza global marcaría «borroso» un capó liso bien enfocado; el percentil alto exige solo que **alguna zona con detalle esté enfocada**. Tamaño de tesela y percentil son parámetros.
5. **Exposición:** `% oscuros` (Y < 20) y `% claros` (Y > 235) sobre el gris de trabajo.
6. **Orientación:** `ancho/alto` de los píxeles tal cual llegan, contra la `orientacion` del ángulo (§5): `apaisada` falla si `ancho/alto < 1,1`; `vertical`, si `ancho/alto > 1/1,1`; `cualquiera` nunca.
7. **Sin detalle:** `max(varianza de teselas) < 1`.

**Límite honesto:** una superficie lisa **sin ningún borde** (p. ej. un primer plano de capó blanco) no tiene qué enfocar; se informa como «sin detalle», no como «borrosa». Y un capó liso con **muy pocas** teselas con borde (< 5 % de la imagen) podría quedar marcado borroso con percentil 95. Por eso el percentil, la tesela y el umbral son **configurables y provisionales**, y la calibración incluye carros de **colores lisos** (ajuste 3).

### 6.3 Umbrales en un solo lugar

`domain/umbrales-calidad.ts` exporta un objeto `UMBRALES_CALIDAD` congelado (provisional hasta calibrar): `tamanoTrabajo: 1024`, `tesela: 64`, `percentilNitidez: 95`, `nitidezMin: 60`, `luminanciaOscura: 20`, `maxOscuros: 0.40`, `luminanciaClara: 235`, `maxClaros: 0.25`, `ladoLargoAdvertencia: 1280`, `ladoLargoMinimo: 800`, `ratioApaisada: 1.1`, `sinDetalleMax: 1`. Una **prueba de fuente** garantiza que ningún otro archivo del módulo tiene estos números. **Calibración (entrega 3):** tú me pasas ~30 fotos reales buenas y malas **fuera del repositorio**; un script local (`backend/scripts/calibrar-calidad-hu13.mjs`, que lee una carpeta por argumento y solo imprime métricas) permite ajustar los valores.

### 6.4 Manejo del JPEG (`analizador-jpeg.ts`, sin dependencias)

1. **Firma:** los 3 primeros bytes deben ser `FF D8 FF`, comprobados a mano. **No se declara `file-type`.** Otro contenido → 415.
2. **Tamaño:** ≤ 5 MB (también en el interceptor → 413).
3. **Segmentos:** se recorren los marcadores hasta `SOS`. Se lee el tamaño de `SOF0/1/2`; se rechaza (422) si supera **12 MP** o 6000 px por lado, sin decodificar.
4. **Orientación EXIF:** se lee la etiqueta `0x0112` del segmento `APP1 "Exif"` (con comprobación de límites). Si es distinta de 1 → **422 `FOTO_GIRADA`** (RF-15b).
5. **Quitar metadatos sin recodificar:** se copian los segmentos **omitiendo `APP1` (EXIF/XMP, incluida la ubicación GPS), `APP13` (IPTC) y `COM`**; se conservan `APP0`, `APP2` (perfil de color) y los de imagen. Así el servidor no depende de la app (decisión del usuario).
6. **Decodificar** con `jpeg-js` (`maxResolutionInMP: 12`, `maxMemoryUsageInMB: 160`, `useTArray`, RGBA).
7. **Concurrencia:** `semaforo.ts` limita a **2 análisis simultáneos** (cola; sin pérdida). Es un tope **provisional**: antes de fijarlo se mide el costo (§6.6).

### 6.5 `jpeg-js` — informe previo a instalar (NO instalado)

| Dato | Valor |
|---|---|
| Versión propuesta | **0.4.4** (fijada exacta, sin `^`) |
| Licencia | **BSD-3-Clause** |
| Última publicación | **2022-10-31**. No hay versiones posteriores: mantenimiento mínimo (≈ 3 años y 11 meses sin cambios) |
| Dependencias | **ninguna** (JavaScript puro, 76 KB) |
| `npm audit` | **0 vulnerabilidades** (comprobado en una carpeta temporal con `package-lock.json`, sin tocar el repositorio) |
| Historial | La 0.4.4 es la versión posterior al bucle infinito registrado como CVE-2022-25851 y trae las opciones de límite de resolución y memoria (ambos datos de memoria: se confirman contra el aviso de seguridad y el README al instalar) |
| Alternativa descartada | `sharp`: más rápido, pero nativo (binario por plataforma, riesgo en el Dockerfile) |

**Riesgos y mitigación:** paquete casi sin mantenimiento → está **detrás de un puerto** (cambiarlo cuesta una clase), se usa solo con entrada ya validada (firma, tamaño, dimensiones y límites del decodificador) y se ejecuta con tope de concurrencia. Se instala **solo en su tarea** con `npx npm@11 install --save-exact jpeg-js@0.4.4`, comprobando `git diff` de `package.json` y `package-lock.json`. Las opciones `maxResolutionInMP`/`maxMemoryUsageInMB` se confirman contra su README al instalar.

### 6.6 Costo de decodificar y tope de concurrencia (a medir, no supuesto)

`jpeg-js` es síncrono y bloquea el hilo principal. Plan (tarea de la entrega 1, **tras instalar**): con JPEG sintéticos de 1600 y 1920 px de lado largo generados por código, medir tiempo de decodificación y de métricas (p50/p95), memoria pico y bloqueo del bucle de eventos. **Regla de decisión:** si p95 ≤ 150 ms, semáforo de 2; si 150–400 ms, semáforo de 1; si > 400 ms, se mueve el análisis a un `worker_threads` (sin dependencias). El resultado se anota en el README.

## 7. Contratos de los endpoints

Módulo nuevo `InspeccionesModule`; rutas bajo `/servicios/:id/inspeccion` (`:id` = servicio). **Todas** pasan por los guards globales (sesión, `EstadoCuentaGuard`, roles, políticas). Cuerpo de error: el de Nest con `message` en español y un `codigo` estable.

**Reglas comunes**
- **Rol:** escrituras `@Roles('conductor')`; lecturas `@Roles('conductor','admin')`. Cliente (u otro rol) → **403** por el `RolesGuard`.
- **Políticas pendientes (ajuste P7):** el **inicio** (transición a `inspeccion_inicial`, endpoint de HU09) sigue las reglas globales y **se bloquea** con políticas pendientes. Los endpoints de abrir/retomar, subir, confirmar, descartar y cerrar llevan **`@PermitePoliticasPendientes()`** para no dejar a medias el vehículo de un cliente; el `EstadoCuentaGuard` sigue aplicando. Lo cubre una prueba de contrato (al estilo `guards-globales.fuente.spec.ts`).
- **Ajeno o inexistente:** conductor que no es el asignado o servicio inexistente → **404 con el mismo cuerpo** (`NO_ENCONTRADO`, «Servicio no encontrado»). El admin lee cualquiera.
- **Estado:** escrituras exigen `servicios.estado = 'inspeccion_inicial'`; si no → 409 `ESTADO_SERVICIO_INVALIDO`.

| Método y ruta | Rol | Qué hace | Éxito | Errores |
|---|---|---|---|---|
| `POST /servicios/:id/inspeccion` | conductor | **Abre o retoma** la inspección `inicial` (crea la cabecera si no existe; idempotente). | 200 `{ inspeccion }` | 404, 409 `ESTADO_SERVICIO_INVALIDO` |
| `GET /servicios/:id/inspeccion` | conductor, admin | Plantilla (versión, ángulos) y **avance** por ángulo: `{ iniciada, cerrada, version, angulos:[{ id, etiqueta, instruccion, obligatorio, orientacion, silueta, estado, fotoId?, intento?, aceptable?, problemas[], conAdvertencias? }], puedeCerrar, faltan[] }`. No expone rutas de Storage. | 200 | 404 |
| `POST /servicios/:id/inspeccion/fotos` | conductor | `multipart/form-data`: `file` (JPEG), `angulo`, `claveToma` (UUID). Valida, mide, guarda y registra. | **201** nueva · **200** repetida (misma `claveToma`): `{ foto:{ id, angulo, intento, estado, aceptable, problemas:[{codigo,texto}], repetida } }` | 400 `ANGULO_NO_VALIDO` / `CLAVE_TOMA_NO_VALIDA` / `FALTA_ARCHIVO` · 404 · 409 `ESTADO_SERVICIO_INVALIDO` / `INSPECCION_CERRADA` / `DEMASIADOS_INTENTOS` · 413 `FOTO_MUY_GRANDE` · 415 `FOTO_NO_ES_JPEG` · 422 `FOTO_ILEGIBLE` / `FOTO_FUERA_DE_LIMITES` / `FOTO_GIRADA` / `FOTO_MUY_PEQUENA` · 503 `ALMACENAMIENTO_NO_DISPONIBLE` |
| `POST /servicios/:id/inspeccion/fotos/:fotoId/confirmar` | conductor | «Se ve clara». Si la toma tiene advertencias exige `{ aceptoAdvertencias: true }`. | 200 `{ foto }` | 404 · 409 `REQUIERE_ACEPTAR_ADVERTENCIAS` / `FOTO_NO_VIGENTE` / `INSPECCION_CERRADA` |
| `POST /servicios/:id/inspeccion/fotos/:fotoId/descartar` | conductor | Descarta una toma **no confirmada**. | 200 | 404 · 409 `FOTO_NO_VIGENTE` / `INSPECCION_CERRADA` |
| `POST /servicios/:id/inspeccion/cerrar` | conductor | Cierra si los **obligatorios** están confirmados; idempotente. | 200 `{ cerrada:true }` | 404 · 409 `FALTAN_OBLIGATORIOS` con `faltan:[ids]` |
| `GET /servicios/:id/inspeccion/fotos/:fotoId/url` | conductor, admin | URL firmada de **180 s**. | 200 `{ url, expiraEnSegundos:180 }` | 404 |

**Mensajes (español)**, entre otros: `ANGULO_NO_VALIDO` «El ángulo no es válido»; `FOTO_NO_ES_JPEG` «El archivo no es una foto válida»; `FOTO_MUY_GRANDE` «La foto pesa demasiado. Vuelve a tomarla»; `FOTO_ILEGIBLE` «No pudimos leer la foto. Vuelve a tomarla»; `FOTO_MUY_PEQUENA` «La foto es muy pequeña. Vuelve a tomarla»; `FOTO_GIRADA` «La foto llegó girada. Vuelve a tomarla»; `INSPECCION_CERRADA` «La inspección ya está cerrada»; `FALTAN_OBLIGATORIOS` «Faltan fotos obligatorias»; `ESTADO_SERVICIO_INVALIDO` «La inspección solo se puede hacer cuando el servicio está en inspección inicial».

**Textos de las advertencias** (en `problemas[]`): `BORROSA` «Se ve borrosa. Sostén firme el celular y repite.» · `OSCURA` «Está muy oscura. Busca más luz o enciende el flash.» · `QUEMADA` «Tiene demasiada luz o contraluz. Cambia el ángulo.» · `RESOLUCION_BAJA` «Acércate un poco o toma la foto con más resolución.» · `ORIENTACION` «Gira el celular en horizontal / vertical.» · `SIN_DETALLE` «No se distingue detalle. Acércate o muestra otra parte.»

**Límites:** `FileInterceptor('file', { limits: { fileSize: 5 MB, files: 1, fields: 4, parts: 6 } })`. **Intentos:** máx. **8 por ángulo** (provisional) → 409 `DEMASIADOS_INTENTOS`, para acotar el uso de Storage. Sin `ThrottlerGuard` por IP (varios conductores comparten IP móvil); el semáforo acota la CPU.

**Logs:** solo ids (servicio, inspección, foto) y códigos de error; **nunca** rutas de Storage, nombres de archivo, placas ni el contenido. Una prueba de fuente lo exige.

## 8. Flujo de una subida

1. Guards → rol → carga del servicio (404 si no es del conductor) → estado `inspeccion_inicial` (409) → inspección abierta y en curso (409).
2. `angulo` válido en la plantilla (400) · `claveToma` UUID (400).
3. **Atajo idempotente:** si ya hay una toma con esa `claveToma`, se responde con ella (200) **sin** volver a subir ni analizar.
4. Firma, tamaño, dimensiones y orientación EXIF (§6.4) → fallas duras (415/413/422), **sin guardar nada**.
5. Semáforo → decodificar y medir → fallas duras de resolución (422) o advertencias.
6. Quitar APP1/APP13/COM → subir a Storage con ruta opaca → `hu13_registrar_toma`.
7. Si la RPC falla o devuelve `repetida` (carrera), **se borra el objeto recién subido**; la base manda.
8. Respuesta `{ foto }` sin rutas.

```mermaid
sequenceDiagram
    autonumber
    participant App as App (conductor)
    participant API as Backend NestJS
    participant Cal as Validador de calidad
    participant St as Supabase Storage
    participant DB as Base (RPC + triggers)
    App->>App: foto con skipProcessing=false, rotada y re-codificada a JPEG ~1600 px sin EXIF
    App->>API: POST /servicios/:id/inspeccion/fotos (file, angulo, claveToma)
    API->>DB: ¿servicio del conductor, en inspeccion_inicial, inspección en curso?
    DB-->>API: sí (si no: 404/409)
    API->>DB: ¿existe toma con esta claveToma?
    alt ya existe
        DB-->>API: toma guardada
        API-->>App: 200 { foto, repetida: true }
    else nueva
        API->>API: firma FF D8 FF, tamaño, dimensiones SOF, orientación EXIF
        API->>Cal: validar(jpeg, angulo) (semáforo)
        Cal-->>API: { aceptable, problemas, métricas } o falla dura
        alt falla dura
            API-->>App: 413/415/422 (no se guarda nada)
        else guardable
            API->>API: quitar APP1/APP13/COM (sin recodificar)
            API->>St: subir <inspeccion>/<uuid>.jpg (llave de servicio)
            API->>DB: hu13_registrar_toma(...)
            DB-->>API: toma (intento + 1; la vigente → reemplazada)
            API-->>App: 201 { foto }
        end
    end
    App->>API: POST …/fotos/:fotoId/confirmar { aceptoAdvertencias? }
    API->>DB: update estado = confirmada (hora y quién del servidor)
    DB-->>API: ok
    API-->>App: 200
```

## 9. Flujo de la inspección hasta el cierre

```mermaid
flowchart TD
    A[Servicio en en_camino_recogida] -->|Botón Iniciar inspección: POST /servicios/:id/transicion| B[inspeccion_inicial]
    B -->|POST /servicios/:id/inspeccion abre o retoma| C[Lista de ángulos con avance]
    C --> D[Capturar un ángulo con silueta]
    D --> E[App comprime y sube]
    E --> F{¿Falla dura?}
    F -- sí --> D
    F -- no --> G[Revisión: ver la toma y los avisos]
    G --> H{¿Se ve clara?}
    H -- repetir --> D
    H -- confirmar sin avisos --> I[Toma confirmada]
    H -- confirmar con avisos --> J[Aceptación explícita y registro con_advertencias] --> I
    I --> K{¿Obligatorios confirmados?}
    K -- no --> C
    K -- sí --> L[Cerrar inspección: cerrada_por y cerrada_at del servidor]
    L --> M[Inspección cerrada: ya no admite fotos]
    M -.->|HU15: reporte, aceptación del cliente y candado hacia en_camino_lavadero| N[Fuera de esta HU]
    C -.->|abandonar| O[Reabrir la pantalla: POST /inspeccion retoma el avance guardado]
```

**Abandono y retoma (RF-32):** el avance vive en la base; al reabrir, `POST …/inspeccion` devuelve el estado y la app muestra qué falta, sin duplicar tomas (la `claveToma` evita el doble envío). **Reabrir una inspección cerrada** solo lo hace un administrador y queda fuera de esta HU.

## 10. App

### 10.1 Módulo y pantallas

`frontend/src/features/inspeccion/` (`domain`, `application`, `infrastructure`, `presentation`) y una ruta `frontend/src/app/inspeccion/[servicioId].tsx`. Pantallas: **lista de ángulos** (pendiente / tomada / confirmada / con advertencia; obligatorios marcados), **captura** (`expo-camera` + silueta superpuesta + instrucción), **revisión** (ver, repetir, confirmar; aviso con las advertencias), **resumen** (cierre). Estados de carga, error, sin conexión y reintento; progreso de subida.

- **Siluetas:** componente `SiluetaAngulo` con **vistas de React Native** (contornos con `borderWidth`/`borderRadius`, sin `react-native-svg`), genéricas y originales, una por `SiluetaId`.
- **Captura:** `takePictureAsync({ skipProcessing: false })` (según la documentación de `expo-camera`, es lo que garantiza la orientación correcta) → `manipulateAsync` redimensiona a lado largo ~1600 px y re-codifica JPEG (calidad ~0,8), lo que **no conserva EXIF**. `claveToma` = UUID generado con `expo-crypto` (ya instalado) y **se reutiliza en cada reintento** de esa toma.
- **Reintento:** hasta 3 intentos con espera creciente, **solo** ante errores de red o 5xx; los 4xx se muestran. La foto comprimida queda en memoria de la pantalla: sobrevive a pasar la app a segundo plano. **Limitación honesta:** si el sistema mata la app antes de subir, esa foto se pierde y se vuelve a tomar; lo ya subido y confirmado **no** se pierde. No se agrega persistencia local (exigiría una dependencia nueva).
- **Reglas de interfaz:** `tipografia` y tokens de `core/ui/tema.ts` (ningún hexadecimal), safe area, textos que no desbordan, **nunca `NaN`/`undefined`/`null`**, objetivos ≥ 44 dp, probado a ~320 dp y texto grande, sin mostrar el rol. **Las horas las pone el servidor**: ninguna pantalla usa el reloj del teléfono (prueba de fuente).
- **Texto fiel:** «Captura guiada con revisión de calidad». No se promete IA entrenada.

### 10.2 Botón «Iniciar inspección»

La pantalla `inspeccion/[servicioId]` consulta el servicio: si está en `en_camino_recogida` ofrece **«Iniciar inspección»** (llama a `POST /servicios/:id/transicion` con `estadoEsperado = en_camino_recogida`, `estadoDestino = inspeccion_inicial`, sin tocar la matriz); si ya está en `inspeccion_inicial`, abre o retoma. **Hoy nadie puede llegar a `en_camino_recogida` desde la app** (no hay botón; fuera de esta HU): para las pruebas manuales el servicio lo mueve el admin con el endpoint. Se avisa al equipo.

### 10.3 Archivos de otras HU que se tocan (lista exacta)

| Archivo | HU de origen | Cambio mínimo |
|---|---|---|
| `frontend/src/features/conductor/presentation/PanelConductor.tsx` (líneas ~216-222) | HU25 (tocado por HU29) | `onPressInspeccion` deja de abrir el modal «Próximamente… (HU18)»: si hay `servicioActivo` en `en_camino_recogida` o `inspeccion_inicial` hace `router.push` a `/inspeccion/<id>` (el archivo ya importa `router` de `expo-router`); si no, un modal con texto fiel («No tienes un servicio listo para inspeccionar»). **`onPressReportes` y el resto no cambian.** |
| `frontend/src/features/conductor/presentation/ModuloInspeccionIA.tsx` | HU25 | Subtítulo «Captura guiada con IA» → «Captura guiada con revisión de calidad». |
| `frontend/src/features/conductor/presentation/PanelConductor.fuente.test.ts` | HU25 | Sigue exigiendo `<ModuloInspeccionIA`, `<ModalProximamente` y «Próximamente se implementará» (esta frase se conserva en el modal de «Reportes de IA»); se **agrega** que ya no aparezca «Captura fotográfica guiada de 6 ángulos con verificación de IA (HU18)» y que exista la navegación a `/inspeccion/`. |

**No se tocan:** `canalConductor.ts`, `usePanelConductor.ts`, `domain/conductor.ts`, `registrarUbicacion` (HU29), ni ningún archivo de `servicios` de la app. Backend: ningún archivo existente salvo registrar `InspeccionesModule` en `app.module.ts` (una línea) — **también se avisa**.

## 11. Almacenamiento, URLs firmadas y retención

- **Bucket** `inspecciones-fotos`: privado, 5 MB, `image/jpeg`, **sin políticas de usuario**. El backend sube y firma con `SUPABASE_SERVICE_ROLE_KEY` (solo existe en el backend).
- **Ruta:** `<inspeccion_id>/<uuid>.jpg`: solo identificadores aleatorios, nunca placa ni nombre.
- **URL firmada:** **180 s**, emitida bajo demanda por `GET …/fotos/:fotoId/url` solo al conductor asignado o al admin; nunca se guarda ni se registra.
- **Huérfanos (punto D):** el `ON DELETE CASCADE` borra filas, **no objetos**. Riesgo: archivos con datos de clientes sin fila que los referencie. Mitigación: tarea de **limpieza** (script de solo-lectura que lista objetos sin fila y, con `--confirmo`, los borra) y nota en el README; el **plazo de retención** es decisión de negocio (hoy `[PLAZO]` en `legal/`, que no se toca).
- **Espacio:** 8–24 MB por servicio (10–16 fotos × 0,8–1,5 MB); a 500 servicios/mes, ≈ 4–12 GB/mes: revisar el plan de Supabase Storage antes del piloto.

## 12. Plan de pruebas

| Capa | Qué | Cómo |
|---|---|---|
| **Métricas** (unitarias) | Resolución, nitidez, exposición, orientación, sin detalle | Imágenes **generadas por código** (con el codificador de `jpeg-js` o RGBA en memoria): nítida, borrosa (con textura), **superficie lisa nítida (no debe marcarse borrosa)**, **borde nítido aislado**, oscura, quemada, pequeña, vertical/apaisada. **Tabla de bordes** de cada umbral: justo debajo, igual y justo encima. |
| **JPEG** | Firma, SOF, EXIF/GPS | Un JPEG sintético **con orientación EXIF y GPS**: orientación 6 → `FOTO_GIRADA`; orientación 1 con GPS → se guarda **sin** APP1 y sigue decodificando; archivo corrupto, no imagen, > 12 MP, > 5 MB, truncado. |
| **Casos de uso** (repositorio y almacén en memoria) | Rol equivocado, estado equivocado, archivo inválido, duplicado, reintento con la misma `claveToma`, confirmar con y sin advertencias, cerrar con obligatorios pendientes, intentos máximos, cliente/otro conductor → 403/404, `EstadoCuentaGuard`, `@PermitePoliticasPendientes` | Vitest. |
| **Contrato de fuente** (al estilo HU28/HU29) | Sin hexadecimales, `tipografia`, **sin reloj del teléfono**, sin rutas ni nombres de archivo en logs, **umbrales solo en `umbrales-calidad.ts`**, ids de ángulo solo en la plantilla, `@PermitePoliticasPendientes` en los endpoints de captura pero no en la transición, `dependencies` de `package.json` solo suma `jpeg-js` exacto | Vitest sobre el texto del código. |
| **SQL** | Estructura | `A/B/C/D-verificar.sql` (JSON con `todo_ok`). |
| **SQL** | Comportamiento, **sin dejar nada** | `prueba-ejecutable.sql` en `BEGIN … ROLLBACK`: registrar/idempotencia/hora del servidor/inmutabilidad/reemplazo/cierre (T01–T11), **cascada al borrar un servicio con fotos confirmadas (T14)**, TRUNCATE (T13), y permisos con tokens simulados de **cliente y otro conductor (P01–P09)**. |
| **Integración** | `test:hu13` | Ver §12.1. |
| **Manual en Expo Go** | Cada ángulo, foto borrosa, oscura, a contraluz, **vertical y horizontal en iOS y Android** (rotación), sin conexión a mitad de subida, app en segundo plano, abandonar y retomar, texto grande, ~320 dp. | Tú, en tu celular. |

### 12.1 `test:hu13` (a escribir; **no se ejecuta sin tu `--confirmo`**)

`backend/scripts/probar-flujo-hu13.mjs` + `hu13-seguridad.mjs` (+ `.spec.ts`), con la **misma disciplina de `test:hu29`**: solo conoce las cuentas que **él** crea (`hu13-<corrida>-<n>@example.com`, marca `hu13_prueba`, contraseña aleatoria), con registro persistente de huérfanos y borrado solo si coinciden prefijo, dominio, marca y registro; administrador desechable con vida mínima; `--prueba-en-seco` (valida variables, tablas y funciones sin crear nada), `--limpiar`, `--confirmo`. Escribe en la base **y en Storage** compartidos: crea un servicio de prueba, lo mueve con el endpoint del admin, sube fotos sintéticas, confirma, cierra, comprueba 403/404 con un cliente y otro conductor desechables, y **limpia borrando el servicio** (lo que, de paso, ejercita la cascada) **y los objetos del bucket**. Es 🚧 puerta de aprobación. **No se ejecuta en esta fase.**

## 13. Avisos al equipo (redactados)

**Aviso 1 — Migración A (cambio de esquema).** «HU13 extiende `inspecciones` (columnas nuevas `estado`, `cerrada_por`, `cerrada_at`, `version_plantilla`) e `inspeccion_fotos` (`id`, `intento`, `estado`, `clave_toma`, `metricas`, `aceptable`, `problemas`, `con_advertencias`, `confirmada_por`, `confirmada_at`) con columnas nulables o con default; no toca las columnas de IA/kilometraje (HU14/15/19). `foto_url` guarda una ruta privada, no una URL. Las tablas tienen 0 filas. El script de HU33 sigue funcionando.»

**Aviso 2 — Migración B (triggers).** «HU13 agrega triggers que impiden editar o borrar fotos confirmadas y modificar una inspección cerrada **también con la llave de servicio**, y bloquea `TRUNCATE`. El borrado de un servicio sigue funcionando por cascada. Quien después escriba en `inspecciones` (HU15/HU19) puede seguir actualizando sus columnas de IA y kilometraje aunque la inspección esté cerrada; no puede cambiar `estado`, `cerrada_*` ni `version_plantilla`.»

**Aviso 3 — Migración D (Storage).** «Se crea el bucket privado `inspecciones-fotos` sin políticas de usuario. Quien necesite leer fotos debe hacerlo desde el backend con URL firmada. Los objetos no se borran con la cascada (riesgo de huérfanos documentado).»

**Aviso 4 — Migración C (permisos, tablas compartidas).** «Se quita a `anon` y `authenticated` todo permiso de escritura sobre `inspecciones` e `inspeccion_fotos`, se eliminan las políticas de participantes y `admin_todo`, y quedan solo lecturas para el conductor asignado y el admin. **El cliente deja de leer estas tablas directo** (la HU15 abrirá su lectura por backend o por una política nueva). Si algún código usa estas tablas con un token de usuario, dejará de funcionar: no encontramos ninguno.»

**Aviso 5 — Panel del conductor (HU25/HU29).** «HU13 modifica `PanelConductor.tsx` (el botón «Nueva Inspección» navega a `/inspeccion/<id>` en vez de abrir un modal), `ModuloInspeccionIA.tsx` (un subtítulo) y `PanelConductor.fuente.test.ts`. No toca `canalConductor.ts`, `usePanelConductor.ts`, `domain/conductor.ts` ni `registrarUbicacion`.»

**Aviso 6 — Backend.** «HU13 agrega `InspeccionesModule` y lo registra en `app.module.ts`; agrega la dependencia `jpeg-js@0.4.4` (BSD-3-Clause, sin dependencias).»

**Aviso 7 — Dependencia entre HU.** «La HU13 **no impide** pasar a `en_camino_lavadero` sin una inspección cerrada; ese candado es de la HU15. Tampoco existe hoy el botón de la app para llegar a `en_camino_recogida`.»

**Aviso 8 — `evidencias_lavado` (HU16/HU17).** «Observación, sin cambios: su política `conductor_gestiona_evidencias` es `ALL` y permite al conductor borrar evidencias.»

## 14. Riesgos abiertos

1. **Políticas actuales desconocidas al detalle** → la migración C se detiene hasta tener la consulta 02.
2. **Cascada** (T14) depende del orden de visibilidad de PostgreSQL → se prueba en `BEGIN … ROLLBACK` antes de confiar.
3. **Nitidez con superficies lisas** → umbrales provisionales y calibración con carros de colores lisos.
4. **Rotación en Android** no se puede garantizar por lectura de código → prueba manual + rechazo del servidor.
5. **`jpeg-js` casi sin mantenimiento** → puerto + límites + semáforo.
6. **Conserva la limitación** de RF-54 (sin candado hacia `en_camino_lavadero`).
