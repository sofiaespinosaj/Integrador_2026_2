# HU13 — Diseño (Fase 2)

Base: `diagnostico.md` (§8 y §10) y `requirements.md` (aprobado con 8 ajustes, ya incorporados). **Estado al 2026-10-14:** las migraciones **A, B y D están ejecutadas y verificadas** en la base real (`resultado-migraciones.md`; las reversas no se usaron); la **C está escrita y pendiente** (la ejecuta Sofía, de última, tras el backend y `test:hu13`); **`jpeg-js` 0.4.4 está instalado** (T17); el dominio puro (T10 a T16) está hecho; el resto del backend, la app y la calibración siguen en `tasks.md`. Base y Storage compartidos: solo las ejecuta Sofía.

## 0. Resumen

| Pieza | Decisión |
|---|---|
| Datos | **Se extienden** `inspecciones` (cabecera) e `inspeccion_fotos` (una fila por toma). No se crean tablas con esos nombres ni se tocan las columnas de IA/kilometraje (HU14/15/19). |
| Evidencia | Triggers que protegen la evidencia **incluso con la llave de servicio**; las **cascadas siguen funcionando** (§3.3). |
| Permisos | La app solo **lee** (conductor asignado y admin). Toda escritura va por el backend con la llave de servicio. El cliente no ve nada. |
| Storage | Bucket **privado** `inspecciones-fotos` sin políticas de usuario; lectura por **URL firmada de 180 s** emitida por el backend. |
| Calidad | **En el backend**, determinista, con `jpeg-js` (única dependencia nueva, **aún sin instalar**). Umbrales en **un solo archivo**, provisionales. |
| App | Módulo nuevo `features/inspeccion` con siluetas vectoriales dibujadas con `react-native-svg` (dependencia añadida el 2026-10-15; viene incluida en Expo Go). Cambios mínimos en el panel (§10). |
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
- **Anonimización de HU33:** `anonimizar_cuenta` hace `UPDATE` de `inspecciones.correcciones_cliente` y `observaciones_conductor` (migración `20261006000000_hu33_a_cuenta.sql`, líneas ~408 y ~429). Los triggers de la migración B solo protegen las columnas de la HU13, así que esos `UPDATE` siguen funcionando **también en una inspección cerrada** (lo cubre `prueba-ejecutable.sql`, T11c). `probar-flujo-hu33.mjs` solo hace `INSERT` en `inspecciones`/`inspeccion_fotos`, lecturas y el `DELETE` de `servicios` (cascada); **no hace `UPDATE` ni `DELETE` directo** sobre esas dos tablas (comprobado línea por línea), por lo que sigue funcionando sin editarlo.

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

## 2. Migraciones (A, B y D ejecutadas y verificadas; C pendiente)

Marcas de tiempo únicas y posteriores a `20261012000000`. En LF. Validadas con **pglast 8.5** (analizador de PostgreSQL, en un entorno temporal fuera del repositorio, **sin base**): los 16 `.sql` (migraciones, verificaciones, reversas, prueba y consultas) y **22 cuerpos PL/pgSQL** sin errores. Eso **no prueba el comportamiento ni los nombres de objetos**: lo hacen las verificaciones y la prueba ejecutable al correrlas tú.

| # | Archivo | Qué hace | Guardia | Verificación / reversa |
|---|---|---|---|---|
| **A** | `supabase/migrations/20261013000000_hu13_a_esquema_inspeccion.sql` | Columnas, CHECK, índices y comentarios (§1). | Existen las tablas y las cascadas `servicios → inspecciones → inspeccion_fotos` son `CASCADE`. Repetible. | `A-verificar.sql` / `A-reversa.sql` (se detiene si hay filas) |
| **B** | `…000100_hu13_b_candados.sql` | 9 funciones y 8 triggers de evidencia, `hu13_registrar_toma`, `hu13_cerrar_inspeccion`. | Existe la migración A. Funciones **nuevas**: no hay cuerpo que comparar; `B-verificar` registra el md5 sin `\r`. | `B-verificar.sql` + `prueba-ejecutable.sql` / `B-reversa.sql` |
| **C** | `…000200_hu13_c_permisos_y_politicas.sql` | `REVOKE`, borra todas las políticas actuales, crea 4 de solo lectura. | **md5 de las políticas actuales** de cada tabla (sustituye al md5 de una función: aquí lo que se reemplaza son políticas). Reconoce «ya aplicada». | `C-verificar.sql` + `prueba-ejecutable.sql` / `C-reversa.sql` |
| **D** | `…000300_hu13_d_bucket_privado.sql` | Bucket privado, 5 MB, solo `image/jpeg`, sin políticas. | Se detiene si hay una política de `storage.objects` sin `bucket_id` para `anon`/`authenticated`/`public` (abriría el bucket). | `D-verificar.sql` / `D-reversa.sql` (solo si está vacío) |

Archivos de apoyo: `consultas/02-guardas-y-respaldo.sql` (solo lectura) y `sql/pendientes/prueba-ejecutable.sql`.

**Guardias de C resueltas (consultas 02 y 03).** La guardia de **C** lleva los md5 reales: políticas de `inspecciones` `7b3cd77512e24c033e9d0bd6f638d7ab` y de `inspeccion_fotos` `c03768cf6014846fb34891bdedce79ac` (consulta 02, 2026-10-13), y el md5 (sin `\r`) del cuerpo de las dos funciones de las que dependen las políticas nuevas: `es_admin()` `53517ae9c9efbcce43597762826a78ba` (consulta 02) y `es_conductor_de(uuid)` `be693843e478020def0aafbcade19996` (consulta 03, 2026-10-14; además se exige que siga siendo `SECURITY DEFINER`). La fórmula del md5 de políticas en la guardia es **idéntica** a la de `consultas/02` (mismo orden `policyname`, mismos separadores `:` y `|`, mismo `coalesce` a cadena vacía; comprobado por comparación de texto sin espacios). `es_usuario_app()` (`230b8dad0c5dc340f8417e347e627229`) **no** la usan ni B ni C, por eso no lleva guardia. **`C-reversa.sql` está completa (T02)**: lleva las 7 políticas originales pegadas sin modificar y su centinela está en `false`.

### 2.1 Orden de ejecución y puertas

1. ✅ **Hecho:** consulta 02 (T01, md5 incorporados), `C-reversa.sql` completa (T02) y consulta 03 ejecutada (T04): `es_conductor_de` es `SECURITY DEFINER` y equivale a «conductor asignado», por lo que C la usa (§4).
2. ✅ **A** ejecutada y verificada (`todo_ok = true`). *Aviso 1.*
3. ✅ **B** ejecutada y verificada (`todo_ok = true`; `prueba-ejecutable` con `ok_candados = true`, incluida la cascada T14). *Aviso 2.*
4. ✅ **D** ejecutada y verificada (`todo_ok = true`). *Aviso 3.*
5. ⏳ Backend desplegado (`npm run build` + `docker restart lavacarti-backend`, **cuando tú lo digas**): pendiente.
6. ⏳ 🚧 **C** (la última, **pendiente**) → `C-verificar` y `prueba-ejecutable` otra vez (`ok_permisos = true`). *Aviso 4.* C va de última por una razón práctica: es la que cambia permisos de tablas compartidas, y nada del código existente usa esas tablas con token de usuario (verificado por búsqueda: solo `probar-flujo-hu33.mjs`, con llave de servicio). Antes de ejecutarla se revisa su diff con Sofía.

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

- `hu13_registrar_toma(inspeccion, angulo, clave_toma, ruta, metricas, aceptable, problemas, max_intentos)`: bloquea la inspección (`FOR UPDATE`) y, en este orden: (1) si la `clave_toma` ya existe devuelve esa toma (idempotente) **solo si coinciden inspección y ángulo**; si la clave es de otra inspección u otro ángulo → `H1303`; (2) inspección cerrada → `H1301`; (3) calcula `intento = max + 1` y, si supera `max_intentos` (obligatorio; el backend manda 8), → `H1302`; (4) marca la vigente del ángulo como `reemplazada` e inserta. Los SQLSTATE `H13xx` son propios para que el backend distinga los errores sin leer mensajes; `inspeccion_no_existe` es `P0002`. La validación del máximo va **dentro** de la función, ya con la inspección bloqueada, para que dos subidas simultáneas no lo excedan.
- `hu13_cerrar_inspeccion(inspeccion, actor, obligatorios[], version)`: verifica que cada ángulo obligatorio tenga una toma **confirmada**; si faltan devuelve `{cerrada:false, faltan:[…]}`; si no, descarta las `subida` pendientes y cierra. Repetirla sobre una cerrada es idempotente.

`SECURITY INVOKER`, `search_path = public, pg_temp`, `REVOKE ALL … FROM public, anon, authenticated`, `GRANT EXECUTE … TO service_role`.

## 4. Permisos y políticas (migración C)

| Antes (consulta 01) | Después |
|---|---|
| `anon` y `authenticated`: todos los privilegios de tabla | `anon`: nada. `authenticated`: solo `SELECT` (lo filtra RLS). `service_role`: sin cambios. |
| Cliente y conductor: `UPDATE` de cualquier columna de `inspecciones` | Nadie de la app escribe. |
| Cliente y conductor leen fotos directo; conductor inserta fotos | Solo lectura para **conductor asignado** y **administrador**. El cliente no ve nada (la HU15 abrirá su lectura). |
| `admin_todo` (ALL: puede borrar y modificar) | `admin_ve_inspeccion` / `admin_ve_fotos`: solo `SELECT`. |

Políticas nuevas: `conductor_asignado_ve_inspeccion`, `admin_ve_inspeccion`, `conductor_asignado_ve_fotos`, `admin_ve_fotos`. El «asignado» se resuelve con **`public.es_conductor_de(servicio_id)`** (ver la decisión de abajo). `prueba-ejecutable.sql` (P01–P09) comprueba con tokens simulados que **un cliente y otro conductor no leen ni escriben**, que el asignado **lee pero no escribe**, que `anon` no lee y que la app no puede llamar a las funciones del backend.

**Decisión sobre `es_conductor_de(servicio_id)` (revisada tras la consulta 03):** C **usa esa función** en las dos políticas del conductor y descarta el JOIN `servicios → conductores`. La consulta 03 (2026-10-14) mostró que es **`SECURITY DEFINER`**, con `search_path = public` y md5 (sin `\r`) `be693843e478020def0aafbcade19996`, y que equivale a «conductor asignado al servicio»: `servicios s join conductores d on d.id = s.conductor_id where s.id = p_servicio and d.user_id = auth.uid()`. Al ser `SECURITY DEFINER`, las políticas **ya no dependen del RLS de `servicios` ni de `conductores`**. Políticas resultantes: `conductor_asignado_ve_inspeccion` → `using (public.es_conductor_de(servicio_id))`; `conductor_asignado_ve_fotos` → `using (exists (select 1 from public.inspecciones i where i.id = inspeccion_fotos.inspeccion_id and public.es_conductor_de(i.servicio_id)))`. El riesgo que queda es otro: depender de una **función que no está versionada en el repositorio**; se cubre con la guardia de C, que se detiene si su md5 cambia o si deja de ser `SECURITY DEFINER`, y con `C-verificar.sql`, que lo vuelve a medir. `prueba-ejecutable.sql` no cambia (P03 y P06 siguen esperando que el asignado lea).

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
               · validador-calidad-jpegjs.ts (decodifica y mide) · validador-calidad-en-trabajador.ts (pool de worker_threads) · trabajador-calidad.worker.ts · limitador-subidas.ts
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
3. **Segmentos:** se recorren los marcadores hasta `SOS`. Se lee el tamaño de `SOF0/1/2`; se rechaza (422) si supera **6 MP** (decisión de Sofía, medido en T27b) o 6000 px por lado, sin decodificar.
4. **Orientación EXIF:** se lee la etiqueta `0x0112` del segmento `APP1 "Exif"` (con comprobación de límites). Si es distinta de 1 → **422 `FOTO_GIRADA`** (RF-15b).
5. **Limpiar sin recodificar:** se copian los segmentos **omitiendo `APP1` (EXIF/XMP, incluida la ubicación GPS), `APP13` (IPTC) y `COM`**; se conservan `APP0`, `APP2` (perfil de color) y los de imagen; y **se corta todo lo posterior al marcador de fin de imagen (`EOI`, `FF D9`)**, de modo que datos pegados al final del archivo no se guardan. El resultado son **exactamente los bytes que se almacenarán**. Así el servidor no depende de la app.
6. **Decodificar el JPEG ya limpio** con `jpeg-js` (`maxResolutionInMP: 12`, `maxMemoryUsageInMB: 160`, `useTArray`, RGBA). Si no decodifica → 422 `FOTO_ILEGIBLE`. Esto verifica que **el resultado de la limpieza siga decodificando** y que lo que se mide es lo que se guarda (una sola decodificación).
7. **CPU y memoria:** el análisis corre en un *pool* de `worker_threads` (2 trabajadores, cola FIFO, tiempo máximo de 20 s por análisis); ver §6.6. No hay semáforo: el tamaño del pool cumple esa función y además protege la CPU.

### 6.5 `jpeg-js` — informe e instalación (T17, 2026-10-14)

| Dato | Valor |
|---|---|
| Versión propuesta | **0.4.4** (fijada exacta, sin `^`) |
| Licencia | **BSD-3-Clause** |
| Última publicación | **2022-10-31**. No hay versiones posteriores: mantenimiento mínimo (≈ 3 años y 11 meses sin cambios) |
| Dependencias | **ninguna** (JavaScript puro, 76 KB) |
| `npm audit` | **0 vulnerabilidades** (comprobado en una carpeta temporal con `package-lock.json`, sin tocar el repositorio) |
| Historial | La 0.4.4 es la versión posterior al bucle infinito registrado como CVE-2022-25851 y trae las opciones de límite de resolución y memoria (ambos datos de memoria: se confirman contra el aviso de seguridad y el README al instalar) |
| Alternativa descartada | `sharp`: más rápido, pero nativo (binario por plataforma, riesgo en el Dockerfile) |

**Verificado al instalar (T17, 2026-10-14), con lo que se encontró y no con lo recordado:**
- `git diff`: `backend/package.json` **+1 línea** (`"jpeg-js": "0.4.4"`, exacta, sin `^`) y `backend/package-lock.json` **+7 líneas** (la entrada de `jpeg-js` con su `integrity` y la dependencia en la raíz); `lockfileVersion` sigue en 3 y no se tocó ningún otro paquete.
- El `package.json` del paquete instalado: versión `0.4.4`, licencia `BSD-3-Clause`, **sin `dependencies`** y con un único script (`test`); **no declara `preinstall`, `install`, `postinstall` ni `prepare`**.
- Su README y su código (`lib/decoder.js`) confirman las opciones **`maxResolutionInMP`** (por defecto 100) y **`maxMemoryUsageInMB`** (por defecto 512), que lanzan un error en vez de decodificar, además de `useTArray` y `formatAsRGBA`. Por eso se pasan siempre explícitas (12 y 160).
- `npm audit` del árbol, antes y después de instalar: **6 vulnerabilidades (2 bajas, 1 moderada, 3 altas), idénticas**, todas preexistentes (`@nestjs/mau`, `external-editor`, `inquirer`, `source-map-js`, `tmp`, `undici`); **`jpeg-js` no aparece**. Sin altas ni críticas nuevas.
- CVE-2022-25851 (bucle infinito, severidad alta, CWE-835): un resultado de búsqueda web que cita el aviso de GitHub **GHSA-xvf7-4v9q-58w6** indica afectadas `< 0.4.4` y corregida en **0.4.4** (GitLab también recomienda `>= 0.4.4`). **No pude abrir la página del aviso desde esta máquina** (sin resolución de nombres), así que no la leí directamente; lo respalda que `npm audit`, que usa esa misma base, no marca `jpeg-js` 0.4.4. Un único agregador (OpenCVE) decía «sin corrección»; contradice a los demás y al propio `npm audit`.

**Riesgos y mitigación:** paquete casi sin mantenimiento → está **detrás de un puerto** (cambiarlo cuesta una clase), se usa solo con entrada ya validada (firma, tamaño, dimensiones y límites del decodificador) y se ejecuta con tope de concurrencia. Se instala **solo en su tarea** con `npx npm@11 install --save-exact jpeg-js@0.4.4`, comprobando `git diff` de `package.json` y `package-lock.json`. Las opciones `maxResolutionInMP`/`maxMemoryUsageInMB` se confirman contra su README al instalar.

### 6.6 Costo de decodificar y tope de concurrencia (a medir, no supuesto)

`jpeg-js` es síncrono y **bloquea el hilo principal**: un semáforo **no protege la CPU** (solo ordena quién bloquea), protege la **memoria**. Plan (tarea de la entrega 1, **tras instalar**): con JPEG sintéticos de 1600 y 1920 px de lado largo generados por código, medir tiempo de decodificación y de métricas (p50/p95), memoria pico y bloqueo del bucle de eventos. **Regla de decisión (revisión 2):** si el **p95 > 100 ms**, el análisis va a un `worker_threads` (sin dependencias; un solo archivo de trabajador); si no, se mantiene en el hilo principal con un **semáforo de 2 solo para limitar la memoria**, y así se documenta en el README (no como protección de CPU). El resultado de la medición se anota en el README.

**Resultado de la medición (T19, 2026-10-14).** Script `backend/scripts/medir-decodificacion-hu13.mjs`, solo CPU local (sin red, base ni archivos), sobre JPEG **sintéticos** (calidad 0,8) del tamaño que sube la app, 30 iteraciones por caso tras 3 de calentamiento. Equipo de medición: **Intel Core i5-10300H @ 2,50 GHz (8 hilos), 17 GB de RAM, Windows x64, Node v22.19.0**. «Total» = analizar + decodificar + métricas. «Bucle» = mayor retraso del bucle de eventos al validar de punta a punta (`monitorEventLoopDelay`).

| Tamaño | Contenido | JPEG KB | Decodificar p50 / p95 | Métricas p50 / p95 | **Total p50 / p95 / máx (ms)** | Bucle máx | RSS pico |
|---|---|---:|---:|---:|---:|---:|---:|
| 1600 × 900 | ruido (peor caso) | 795 | 139,1 / 164,1 | 28,5 / 38,4 | 171,6 / **191,7** / 279,3 | 186,5 ms | 211 MB |
| 1600 × 900 | suave | 156 | 93,0 / 108,5 | 27,9 / 30,0 | 124,8 / **139,5** / 142,4 | 174,9 ms | 231 MB |
| 1600 × 900 | lisa con detalle | 44 | 76,8 / 90,5 | 28,0 / 32,1 | 108,4 / **122,0** / 154,5 | 115,0 ms | 213 MB |
| 1600 × 1200 | ruido | 1055 | 187,0 / 220,6 | 33,4 / 43,3 | 222,4 / **273,0** / 276,2 | 232,4 ms | 199 MB |
| 1600 × 1200 | suave | 206 | 130,3 / 163,5 | 33,6 / 47,4 | 164,1 / **208,6** / 280,1 | 177,5 ms | 256 MB |
| 1600 × 1200 | lisa con detalle | 57 | 113,5 / 136,3 | 33,3 / 43,0 | 146,6 / **170,6** / 221,2 | 149,9 ms | 256 MB |
| 1920 × 1080 | ruido | 1140 | 198,9 / 208,9 | 30,0 / 30,8 | 230,3 / **240,6** / 240,8 | 238,4 ms | 298 MB |
| 1920 × 1080 | suave | 223 | 137,2 / 142,5 | 30,4 / 31,6 | 167,5 / **172,4** / 173,3 | 173,1 ms | 278 MB |
| 1920 × 1080 | lisa con detalle | 65 | 120,1 / 124,6 | 30,2 / 31,0 | 150,7 / **154,7** / 166,7 | 153,1 ms | 262 MB |

**Lectura.** El análisis cuesta entre ~108 y ~230 ms (p50) y entre **122 y 273 ms (p95)**; la decodificación es ~80 % de ese tiempo (`jpeg-js` es JavaScript puro). Mientras corre, el hilo principal queda **bloqueado de 115 a 238 ms**, es decir, ninguna otra petición del servidor avanza. Incluso el caso más barato (carrocería lisa, 44 KB) supera los 100 ms. Las cifras son de una portátil i5 de 2020; el servidor real puede ser más lento.

**Regla aplicada: p95 > 100 ms → `worker_threads`** (peor p95 medido: **273 ms**, 1600 × 1200, ruido). El análisis **no** corre en el hilo principal; se descarta el semáforo como protección (no protegía la CPU). El tamaño del *pool* de trabajadores (**2**) acota a la vez la CPU en paralelo y la memoria: cada análisis llega a ~100-300 MB de RSS en esta medición. **Implementado en T20** (`ValidadorCalidadEnTrabajador` + `trabajador-calidad.worker.ts`): cola FIFO sin pérdida; al trabajador se le manda una **copia** del JPEG; si falla, se cae o excede los 20 s se rechaza solo ese trabajo con `ErrorTrabajadorCalidad` (el caso de uso lo traduce a 503 sin detalles), se retira al trabajador y el siguiente trabajo arranca en uno nuevo; un archivo malo vuelve como falla dura, no como error del trabajador. Comprobado con el trabajador real: mismo resultado que el validador directo y, con dos análisis de 1600 × 1200 en paralelo, **el bucle de eventos no se bloquea más de 50 ms**. `nest build` compila el trabajador junto a dist.

**Límites de recursos de cada trabajador (T27b).** Cada `Worker` se crea con `resourceLimits` (`LIMITES_TRABAJADOR`): montículo viejo **256 MB** (los 160 MB de memoria del decodificador más 96 MB de margen), joven 48 MB, pila 4 MB. Un análisis que los excede mata a **ese** trabajador (`ERR_WORKER_OUT_OF_MEMORY`), no al proceso principal: el pool rechaza solo ese trabajo con `ErrorTrabajadorCalidad` y arranca uno nuevo para el siguiente (probado con un trabajador que llena la memoria). Los búferes grandes del decodificador (typed arrays) viven fuera del montículo y los acota el propio decodificador (`maxMemoryUsageInMB`).

**Decisión (T27b): el límite es 6 MP.** El diseño decía 12 MP, pero con 160 MB el decodificador no llega: medido en un trabajador con `LIMITES_TRABAJADOR`, 3000 × 2000 (**6 MP exactos**) se analiza bien incluso en el peor caso (ruido, JPEG de 3,3 MB): memoria externa pico **~100 MB**, RSS **~320 a 360 MB**; en cambio 3264 × 2448 (8 MP), 3648 × 2736 (10 MP) y 4000 × 3000 (12 MP) devuelven `FOTO_FUERA_DE_LIMITES` (no se midió entre 6 y 8 MP). Por eso `maxMegapixeles` pasó a **6**, un solo valor que gobierna (a) la revisión de la cabecera antes de decodificar y (b) `maxResolutionInMP` del decodificador; el tope de memoria del trabajador sale de `maxMemoriaMB`. Bordes probados: 3000 × 2000 se acepta, 3000 × 2001 y 4000 × 3000 se rechazan (422, sin guardar nada). La app sube ~2 MP, así que no cambia nada para ella.


## 7. Contratos de los endpoints

Módulo nuevo `InspeccionesModule`; rutas bajo `/servicios/:id/inspeccion` (`:id` = servicio). **Todas** pasan por los guards globales (sesión, `EstadoCuentaGuard`, roles, políticas). Cuerpo de error: el de Nest con `message` en español y un `code` estable (convención del proyecto: el frontend lee `data.code`; un filtro propio del controlador, `FiltroErroresInspeccion`, conserva los datos extra).

**Reglas comunes**
- **Rol:** escrituras `@Roles('conductor')`; lecturas `@Roles('conductor','admin')`. Cliente (u otro rol) → **403** por el `RolesGuard`.
- **Políticas pendientes (ajuste P7, ampliado en T29):** el **inicio** (transición a `inspeccion_inicial`, endpoint de HU09) sigue las reglas globales y **se bloquea** con políticas pendientes. **Todas** las rutas de la inspección ya iniciada llevan **`@PermitePoliticasPendientes()`** —abrir/retomar, subir, confirmar, descartar, cerrar **y también las de lectura** (avance y URL de una foto)—: sin eso un conductor con un documento por re-aceptar no podría ni ver el avance, y el vehículo de un cliente quedaría a medias. El `EstadoCuentaGuard` sigue aplicando. Lo cubre `inspecciones.controller.fuente.spec.ts`, que además comprueba que la transición de la HU09 NO lo lleva.
- **Ajeno o inexistente:** conductor que no es el asignado o servicio inexistente → **404 con el mismo cuerpo** (`NO_ENCONTRADO`, «Servicio no encontrado»). El admin lee cualquiera.
- **Estado:** escrituras exigen `servicios.estado = 'inspeccion_inicial'`; si no → 409 `ESTADO_SERVICIO_INVALIDO`.
- **Pertenencia de la foto (revisión 2):** en `url`, `confirmar` y `descartar`, el `fotoId` debe pertenecer **a la inspección del servicio `:id`**; si es de otro servicio o no existe → **404 con el mismo cuerpo** `NO_ENCONTRADO`.
- **Idempotencia:** confirmar una toma **ya confirmada** devuelve **200** (sin cambios). El atajo por `claveToma` devuelve la toma solo si coinciden **inspección y ángulo**; si la clave llega con otro ángulo u otra inspección → **409 `CLAVE_TOMA_NO_VALIDA`**.
- **Errores de la base, nunca 500:** `H1301` → 409 `INSPECCION_CERRADA`; `H1302` → 409 `DEMASIADOS_INTENTOS`; `H1303` y `23505` sobre `clave_toma` (carrera entre dos inspecciones) → **409 `CLAVE_TOMA_NO_VALIDA`**; `P0002` → 404; `23505` sobre el índice de toma vigente → 409 `FOTO_NO_VIGENTE`. Cualquier otro error de la base → 503 genérico sin detalles.
- **Límite de subidas por usuario (no por IP):** en `POST …/fotos`, máx. **20 subidas por minuto por conductor** → **429 `DEMASIADAS_SUBIDAS`** con `Retry-After`. Mecanismo en `tasks.md` (en memoria, sin dependencias).

| Método y ruta | Rol | Qué hace | Éxito | Errores |
|---|---|---|---|---|
| `POST /servicios/:id/inspeccion` | conductor | **Abre o retoma** la inspección `inicial` (crea la cabecera si no existe; idempotente). | 200 con la vista de la inspección (la misma forma que el `GET`) | 404, 409 `ESTADO_SERVICIO_INVALIDO` |
| `GET /servicios/:id/inspeccion` | conductor, admin | Plantilla (versión, ángulos) y **avance** por ángulo: `{ iniciada, cerrada, version, angulos:[{ id, etiqueta, instruccion, obligatorio, orientacion, silueta, estado, fotoId?, intento?, aceptable?, problemas[], conAdvertencias? }], puedeCerrar, faltan[] }`. No expone rutas de Storage. | 200 | 404 |
| `POST /servicios/:id/inspeccion/fotos` | conductor | `multipart/form-data`: `file` (JPEG), `angulo`, `claveToma` (UUID). Valida, mide, guarda y registra. | **201** nueva · **200** repetida (misma `claveToma`): `{ foto:{ id, angulo, intento, estado, aceptable, problemas:[{codigo,texto}], repetida } }` | 400 `ANGULO_NO_VALIDO` / `CLAVE_TOMA_INVALIDA` / `FALTA_ARCHIVO` · 404 · 409 `ESTADO_SERVICIO_INVALIDO` / `INSPECCION_CERRADA` / `DEMASIADOS_INTENTOS` / `CLAVE_TOMA_NO_VALIDA` · 413 `FOTO_MUY_GRANDE` · 415 `FOTO_NO_ES_JPEG` · 429 `DEMASIADAS_SUBIDAS` · 422 `FOTO_ILEGIBLE` / `FOTO_FUERA_DE_LIMITES` / `FOTO_GIRADA` / `FOTO_MUY_PEQUENA` · 503 `ALMACENAMIENTO_NO_DISPONIBLE` |
| `POST /servicios/:id/inspeccion/fotos/:fotoId/confirmar` | conductor | «Se ve clara». Si la toma tiene advertencias exige `{ aceptoAdvertencias: true }`. Confirmar una toma **ya confirmada** es idempotente (200). | 200 `{ foto }` | 404 · 409 `REQUIERE_ACEPTAR_ADVERTENCIAS` / `FOTO_NO_VIGENTE` / `INSPECCION_CERRADA` |
| `POST /servicios/:id/inspeccion/fotos/:fotoId/descartar` | conductor | Descarta una toma **no confirmada**. | 200 | 404 · 409 `FOTO_NO_VIGENTE` / `FOTO_YA_CONFIRMADA` / `INSPECCION_CERRADA` |
| `POST /servicios/:id/inspeccion/cerrar` | conductor | Cierra si los **obligatorios** están confirmados; idempotente. | 200 `{ cerrada:true }` | 404 · 409 `FALTAN_OBLIGATORIOS` con `faltan:[ids]` |
| `GET /servicios/:id/inspeccion/fotos/:fotoId/url` | conductor, admin | URL firmada de **180 s**. | 200 `{ url, expiraEnSegundos:180 }` | 404 |

**Mensajes (español)**, entre otros: `ANGULO_NO_VALIDO` «El ángulo no es válido»; `FOTO_NO_ES_JPEG` «El archivo no es una foto válida»; `FOTO_MUY_GRANDE` «La foto pesa demasiado. Vuelve a tomarla»; `FOTO_ILEGIBLE` «No pudimos leer la foto. Vuelve a tomarla»; `FOTO_MUY_PEQUENA` «La foto es muy pequeña. Vuelve a tomarla»; `FOTO_GIRADA` «La foto llegó girada. Vuelve a tomarla»; `INSPECCION_CERRADA` «La inspección ya está cerrada»; `FALTAN_OBLIGATORIOS` «Faltan fotos obligatorias»; `ESTADO_SERVICIO_INVALIDO` «La inspección solo se puede hacer cuando el servicio está en inspección inicial».

**Textos de las advertencias** (en `problemas[]`): `BORROSA` «Se ve borrosa. Sostén firme el celular y repite.» · `OSCURA` «Está muy oscura. Busca más luz o enciende el flash.» · `QUEMADA` «Tiene demasiada luz o contraluz. Cambia el ángulo.» · `RESOLUCION_BAJA` «Acércate un poco o toma la foto con más resolución.» · `ORIENTACION` «Gira el celular en horizontal / vertical.» · `SIN_DETALLE` «No se distingue detalle. Acércate o muestra otra parte.»

**Límites:** `FileInterceptor('file', { limits: { fileSize: 5 MB, files: 1, fields: 4, parts: 6 } })`. **Intentos:** máx. **8 por ángulo** (provisional), **validado dentro de `hu13_registrar_toma`** (409 `DEMASIADOS_INTENTOS`) para acotar Storage sin carreras. **Subidas por usuario:** 20 por minuto (arriba). Sin `ThrottlerGuard` por IP (varios conductores comparten IP móvil).

**Logs:** solo ids (servicio, inspección, foto) y códigos de error; **nunca** rutas de Storage, nombres de archivo, placas ni el contenido. Una prueba de fuente lo exige.

## 8. Flujo de una subida

1. Guards → rol → carga del servicio (404 si no es del conductor) → estado `inspeccion_inicial` (409) → inspección abierta y en curso (409).
2. `angulo` válido en la plantilla (400) · `claveToma` UUID (400).
3. **Atajo idempotente:** si ya hay una toma con esa `claveToma` **y coinciden inspección y ángulo**, se responde con ella (200) **sin** volver a subir ni analizar; si la clave llega con otro ángulo u otra inspección → 409 `CLAVE_TOMA_NO_VALIDA`.
4. Límite de subidas por usuario (429) → firma, tamaño, dimensiones y orientación EXIF (§6.4) → fallas duras (415/413/422), **sin guardar nada**.
5. **Limpiar** (APP1/APP13/COM, cortar tras `EOI`) → decodificar **el JPEG limpio** y medir (hilo principal o `worker_threads`, §6.6) → fallas duras de resolución (422) o advertencias.
6. Subir a Storage **los mismos bytes limpios** con ruta opaca → `hu13_registrar_toma(…, 8)`.
7. **Si la subida a Storage funcionó y la RPC falla o devuelve `repetida` (carrera), el backend borra el objeto recién subido** (la base manda). **Si ese borrado también falla**, registra un aviso `HUERFANO_PENDIENTE` con el id de la inspección (nunca la ruta ni nombres de archivo) para la limpieza de huérfanos (§11); el barrido encuentra el objeto por diferencia entre el bucket y las filas, así que el aviso es una alerta, no el único registro.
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
        API->>API: firma FF D8 FF, tamaño, dimensiones SOF, orientación EXIF, limpiar APP1/APP13/COM y cortar tras EOI
        API->>Cal: validar(jpeg, angulo) (pool de worker_threads)
        Cal-->>API: { aceptable, problemas, métricas } o falla dura
        alt falla dura
            API-->>App: 413/415/422 (no se guarda nada)
        else guardable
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

- **Siluetas (cambio del 2026-10-15):** `SiluetaAngulo` dibuja contornos finos de un vehículo (lateral, frente, trasera, capó, rueda, tablero, asientos y baúl) con `react-native-svg`, a partir de los trazos de `siluetas-trazos.ts`. Se reemplazó la primera versión (cajas con `borderRadius`), que no permitía curvas. Con el celular de lado la cámara ocupa toda la altura y un panel derecho lleva la flecha, la instrucción y el obturador; la pantalla gira sola con el celular solo al capturar o revisar (`expo-screen-orientation`, también añadida el 2026-10-15) y la lista es siempre vertical.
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
- **Servicio cancelado con inspección en curso (revisión 2):** la inspección, sus filas y sus objetos **permanecen** (cancelar no borra evidencia); la inspección en curso no se cierra sola. Entra en la **decisión de retención** de Credilondon, junto con el plazo de las fotos; consta en el README.
- **Fallo al limpiar tras un error:** si la subida funcionó y la RPC falló, el backend borra el objeto; si el borrado falla, avisa con `HUERFANO_PENDIENTE` (§8). Hay **prueba** de ambos caminos (tarea en `tasks.md`).
- **Espacio:** 8–24 MB por servicio (10–16 fotos × 0,8–1,5 MB); a 500 servicios/mes, ≈ 4–12 GB/mes: revisar el plan de Supabase Storage antes del piloto.

## 12. Plan de pruebas

| Capa | Qué | Cómo |
|---|---|---|
| **Métricas** (unitarias) | Resolución, nitidez, exposición, orientación, sin detalle | Imágenes **generadas por código** (con el codificador de `jpeg-js` o RGBA en memoria): nítida, borrosa (con textura), **superficie lisa nítida (no debe marcarse borrosa)**, **borde nítido aislado**, oscura, quemada, pequeña, vertical/apaisada. **Tabla de bordes** de cada umbral: justo debajo, igual y justo encima. |
| **JPEG** | Firma, SOF, EXIF/GPS | Un JPEG sintético **con orientación EXIF y GPS**: orientación 6 → `FOTO_GIRADA`; orientación 1 con GPS → se guarda **sin** APP1 y sigue decodificando; archivo corrupto, no imagen, > 6 MP, > 5 MB, truncado. |
| **Casos de uso** (repositorio y almacén en memoria) | Rol equivocado, estado equivocado, archivo inválido, duplicado, reintento con la misma `claveToma`, confirmar con y sin advertencias, cerrar con obligatorios pendientes, intentos máximos, cliente/otro conductor → 403/404, `EstadoCuentaGuard`, `@PermitePoliticasPendientes` | Vitest. |
| **Contrato de fuente** (al estilo HU28/HU29) | Sin hexadecimales, `tipografia`, **sin reloj del teléfono**, sin rutas ni nombres de archivo en logs, **umbrales solo en `umbrales-calidad.ts`**, ids de ángulo solo en la plantilla, `@PermitePoliticasPendientes` en los endpoints de captura pero no en la transición, `dependencies` de `package.json` solo suma `jpeg-js` exacto | Vitest sobre el texto del código. |
| **SQL** | Estructura | `A/B/C/D-verificar.sql` (JSON con `todo_ok`). |
| **SQL** | Comportamiento, **sin dejar nada** | `prueba-ejecutable.sql` en `BEGIN … ROLLBACK`: registrar/idempotencia/hora del servidor/inmutabilidad/reemplazo/cierre (T01–T11), **cascada al borrar un servicio con fotos confirmadas (T14)**, TRUNCATE (T13), y permisos con tokens simulados de **cliente y otro conductor (P01–P09)**. |
| **Integración** | `test:hu13` | Ver §12.1. |
| **Manual en Expo Go** | Cada ángulo, foto borrosa, oscura, a contraluz, **vertical y horizontal en iOS y Android** (rotación), sin conexión a mitad de subida, app en segundo plano, abandonar y retomar, texto grande, ~320 dp. | Tú, en tu celular. |

**Pruebas añadidas en la revisión 2:** JPEG con **datos pegados tras el EOI** (se guarda sin ellos y sigue decodificando) · foto de **otro servicio** en `url`/`confirmar`/`descartar` → 404 `NO_ENCONTRADO` · **clave con otro ángulo** → 409 `CLAVE_TOMA_NO_VALIDA` · confirmar una toma ya confirmada → 200 · mapeo de `H1301`/`H1302`/`H1303`/`23505` a 409 (nunca 500) · **tope de 8 intentos dentro de la función** (T07c en SQL) · **subida a Storage OK + RPC con error → se borra el objeto**; y si el borrado falla → `HUERFANO_PENDIENTE` sin ruta · **límite de 20 subidas por minuto por usuario** (dos usuarios no se afectan entre sí) · T11c: `anonimizar_cuenta` (HU33) sigue pudiendo actualizar texto de una inspección cerrada · T14 clasifica como «omitida» cualquier error ajeno a los triggers `hu13_*`.

### 12.1 `test:hu13` (a escribir; **no se ejecuta sin tu `--confirmo`**)

`backend/scripts/probar-flujo-hu13.mjs` + `hu13-seguridad.mjs` (+ `.spec.ts`), con la **misma disciplina de `test:hu29`**: solo conoce las cuentas que **él** crea (`hu13-<corrida>-<n>@example.com`, marca `hu13_prueba`, contraseña aleatoria), con registro persistente de huérfanos y borrado solo si coinciden prefijo, dominio, marca y registro; administrador desechable con vida mínima; `--prueba-en-seco` (valida variables, tablas y funciones sin crear nada), `--limpiar`, `--confirmo`. Escribe en la base **y en Storage** compartidos: crea un servicio de prueba, lo mueve con el endpoint del admin, sube fotos sintéticas, confirma, cierra, comprueba 403/404 con un cliente y otro conductor desechables, y **limpia borrando el servicio** (lo que, de paso, ejercita la cascada) **y los objetos del bucket**. Es 🚧 puerta de aprobación. **No se ejecuta en esta fase.**

## 13. Avisos al equipo (redactados)

**Aviso 1 — Migración A (cambio de esquema).** «HU13 extiende `inspecciones` (columnas nuevas `estado`, `cerrada_por`, `cerrada_at`, `version_plantilla`) e `inspeccion_fotos` (`id`, `intento`, `estado`, `clave_toma`, `metricas`, `aceptable`, `problemas`, `con_advertencias`, `confirmada_por`, `confirmada_at`) con columnas nulables o con default; no toca las columnas de IA/kilometraje (HU14/15/19). `foto_url` guarda una ruta privada, no una URL. Las tablas tienen 0 filas. El script de HU33 sigue funcionando.»

**Aviso 2 — Migración B (triggers).** «HU13 agrega triggers que impiden editar o borrar fotos confirmadas y modificar una inspección cerrada **también con la llave de servicio**, y bloquea `TRUNCATE`. El borrado de un servicio sigue funcionando por cascada. Quien después escriba en `inspecciones` (HU15/HU19) puede seguir actualizando sus columnas de IA y kilometraje aunque la inspección esté cerrada; no puede cambiar `estado`, `cerrada_*` ni `version_plantilla`.»

**Aviso 3 — Migración D (Storage).** «Se crea el bucket privado `inspecciones-fotos` sin políticas de usuario. Quien necesite leer fotos debe hacerlo desde el backend con URL firmada. Los objetos no se borran con la cascada (riesgo de huérfanos documentado).»

**Aviso 4 — Migración C (permisos, tablas compartidas).** «Se quita a `anon` y `authenticated` todo permiso de escritura sobre `inspecciones` e `inspeccion_fotos`, se eliminan las políticas de participantes y `admin_todo`, y quedan solo lecturas para el conductor asignado y el admin. **El cliente deja de leer estas tablas directo** (la HU15 abrirá su lectura por backend o por una política nueva). Si algún código usa estas tablas con un token de usuario, dejará de funcionar: no encontramos ninguno. **`anon` pierde todos los privilegios** (no solo los de escritura) sobre estas dos tablas.»

**Aviso 5 — Panel del conductor (HU25/HU29).** «HU13 modifica `PanelConductor.tsx` (el botón «Nueva Inspección» navega a `/inspeccion/<id>` en vez de abrir un modal), `ModuloInspeccionIA.tsx` (un subtítulo) y `PanelConductor.fuente.test.ts`. No toca `canalConductor.ts`, `usePanelConductor.ts`, `domain/conductor.ts` ni `registrarUbicacion`.»

**Aviso 6 — Backend.** «HU13 agrega `InspeccionesModule` y lo registra en `app.module.ts`; agrega la dependencia `jpeg-js@0.4.4` (BSD-3-Clause, sin dependencias).»

**Aviso 7 — Dependencia entre HU.** «La HU13 **no impide** pasar a `en_camino_lavadero` sin una inspección cerrada; ese candado es de la HU15. Tampoco existe hoy el botón de la app para llegar a `en_camino_recogida`.»

**Aviso 8 — `evidencias_lavado` (HU16/HU17).** «Observación, sin cambios: su política `conductor_gestiona_evidencias` es `ALL` y permite al conductor borrar evidencias.»

## 14. Riesgos abiertos

1. ~~Políticas actuales desconocidas~~ **Resuelto**: md5 de las políticas (consulta 02) en la guardia de C y `C-reversa.sql` completa (T01 y T02).
2. **Cascada** (T14) depende del orden de visibilidad de PostgreSQL → se prueba en `BEGIN … ROLLBACK` antes de confiar.
3. **Nitidez con superficies lisas** → umbrales provisionales y calibración con carros de colores lisos.
4. **Rotación en Android** no se puede garantizar por lectura de código → prueba manual + rechazo del servidor.
5. **`jpeg-js` casi sin mantenimiento** → puerto + límites del decodificador + pool de `worker_threads` (el análisis no corre en el hilo principal).
6. **Conserva la limitación** de RF-54 (sin candado hacia `en_camino_lavadero`).
7. **Dependencia de funciones no versionadas** (`es_admin`, `es_conductor_de`): las políticas de C las usan. Ya **no hay riesgo de RLS ajeno** (`es_conductor_de` es `SECURITY DEFINER`); el riesgo que queda es que alguien cambie esas funciones sin que lo sepamos, y está **cubierto con su md5** en la guardia de C y en `C-verificar.sql`.
8. **Limitador de subidas en memoria**: se reinicia con el contenedor y no se comparte entre instancias; hoy hay una sola instancia.
9. **Servicio cancelado con inspección en curso**: queda evidencia sin dueño; decisión de retención de Credilondon.
