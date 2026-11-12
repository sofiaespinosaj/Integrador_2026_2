# Modelo de datos

> Diccionario de datos del **estado final** de la base según `supabase/migrations`, leídas **en orden** (61 archivos, 2026-10-01 a 2026-11-08).
> No se consultó la base real: todo sale de leer el SQL. Donde el SQL no basta, la sección lo dice con **(por confirmar)**.

## 1. Lo que hay que saber antes de leer

1. **El esquema base no está en el repositorio.** La primera migración (`20261001000000_hu32_politicas.sql`) ya asume que existen `aceptaciones_politica`, `verificaciones_rostro`, `conductores`, `clientes`, `servicios`, `lavaderos`, `tipos_lavado`, `historial_estados`, `inspecciones`, `inspeccion_fotos`, `evidencias_lavado`, `ubicaciones_conductor`, `pagos`, el enum `estado_servicio`, y el código usa además `pqrs`, `administradores` y `verificaciones_conductor`. **Ninguna tiene `CREATE TABLE` en el repositorio** (se buscó en `supabase/`, `infra/`, `docs/`, `specs/`). Para ellas solo se documenta lo que las migraciones añaden o cambian; el resto de columnas, índices y políticas es **(por confirmar)** contra la base. Consecuencia: **no se puede reconstruir la base desde cero con solo este repositorio.**
2. De las tablas del código, 37 aparecen en las migraciones; 24 se crean ahí y 13 son «base».
3. Las funciones y políticas se listan por **nombre y firma**; el cuerpo completo está en el archivo de la migración que se indica.
4. El generador del diccionario lee el SQL con un analizador propio (no ejecuta nada). Si una migración usa un patrón que el analizador no entiende (p. ej. un `CREATE TYPE` dentro de un bloque `DO`, como el enum `estado_verificacion_bancaria` de `hu40_datos_bancarios`), el elemento puede faltar en las listas; en ese caso se anota aparte.

## 2. Migraciones

Total: **61** archivos en `supabase/migrations`.

**Prefijos duplicados (2):** `20261007130000` (`eliminar_declaracion_importacion` y `hu09_a_historial`) y `20261026000000` (`hu19_d_validacion_y_cobro` y `hu24_gestion_lavaderos`). Con dos archivos del mismo prefijo, el orden entre ellos lo decide el nombre (orden alfabético) y las herramientas que exigen versión única (p. ej. `supabase db push`) pueden rechazarlos o saltarse uno. No se probó: **(por confirmar)** cómo se aplicaron en la base real. Además, en HU09 el archivo `…130200_hu09_d_…` va antes que `…130300_hu09_c_…`: la letra del nombre no coincide con el orden de ejecución (el candado «c» se ejecuta de último a propósito).

**Encabezado «NO EJECUTADA»:** 24 de los 61 archivos lo traen (HU09, HU29, HU13, HU15, HU18, `hu33_c`, HU44, HU45). Es un texto escrito al crear cada archivo («la ejecuta Sofía»); **no prueba** que hoy no estén aplicadas (las memorias del equipo indican que varias ya se ejecutaron). El estado real de cada migración **(por confirmar)** con la tabla de migraciones de Supabase o `\d` en la base.

**Fuera de `supabase/migrations`:**

| Ruta | Qué es |
|---|---|
| `infra/migrations/20260927_agregar_columnas_identidad.sql` | Migración suelta, anterior a la primera de `supabase/migrations`. Estado **(por confirmar)**: no se comparó con la base |
| `docs/migraciones/HU16-preflight-y-reversa.md` | Documento de comprobación previa y reversa de HU16 (no es SQL ejecutable) |
| `specs/HU*/sql/*.sql` | Scripts `verificar` y `reversa` por historia (por ejemplo `specs/HU45-aviso-chat/sql/A-verificar.sql`, `A-reversa.sql`), más datos de prueba puntuales (`specs/HU18-inspeccion-final/sql/crear-servicio-prueba-final.sql`) |

### Inventario


| # | Archivo | Encabezado «NO EJECUTADA» |
|---:|---|:-:|
| 1 | `20261001000000_hu32_politicas.sql` | — |
| 2 | `20261003000000_hu03_vehiculos.sql` | — |
| 3 | `20261004000000_hu04_licencias_conduccion.sql` | — |
| 4 | `20261004120000_update_vehiculos_runt_soat_rtm.sql` | — |
| 5 | `20261005000000_hu05_vehiculos_select.sql` | — |
| 6 | `20261005000100_hu05_tipos_lavado_pruebas.sql` | — |
| 7 | `20261005000200_hu06_servicios_vehiculo_fk.sql` | — |
| 8 | `20261006000000_hu33_a_cuenta.sql` | — |
| 9 | `20261006000100_hu33_b_quitar_fk_auth.sql` | — |
| 10 | `20261007000000_hu36_quitar_declaracion_importacion.sql` | — |
| 11 | `20261007120000_hu36_restaurar_declaracion_importacion.sql` | — |
| 12 | `20261007130000_eliminar_declaracion_importacion.sql` ⚠ prefijo repetido | — |
| 13 | `20261007130000_hu09_a_historial.sql` ⚠ prefijo repetido | sí |
| 14 | `20261007130100_hu09_b_transicion.sql` | sí |
| 15 | `20261007130200_hu09_d_servicios_sin_delete.sql` | sí |
| 16 | `20261007130300_hu09_c_candado.sql` | sí |
| 17 | `20261008120000_hu11_realtime_y_ubicaciones.sql` | — |
| 18 | `20261010000000_hu27_runt_licencia_verificacion.sql` | — |
| 19 | `20261011000000_hu29_a_parametros_y_monto.sql` | sí |
| 20 | `20261011000100_hu29_b_cancelacion.sql` | sí |
| 21 | `20261012000000_hu08_conductores_cercanos.sql` | — |
| 22 | `20261013000000_hu13_a_esquema_inspeccion.sql` | sí |
| 23 | `20261013000100_hu13_b_candados.sql` | sí |
| 24 | `20261013000200_hu13_c_permisos_y_politicas.sql` | sí |
| 25 | `20261013000300_hu13_d_bucket_privado.sql` | sí |
| 26 | `20261015000000_hu37_catalogo_lavaderos.sql` | — |
| 27 | `20261015120000_hu23_chat_mensajes.sql` | — |
| 28 | `20261016000000_hu15_a_reportes.sql` | sí |
| 29 | `20261016000100_hu15_b_candados_y_funciones.sql` | sí |
| 30 | `20261016000200_hu15_c_candado_estado.sql` | sí |
| 31 | `20261016000300_hu15_d_anonimizar.sql` | sí |
| 32 | `20261018000000_hu15_e_notificaciones.sql` | sí |
| 33 | `20261018000100_hu15_f_notificacion_aceptado.sql` | sí |
| 34 | `20261019000000_hu16_evidencias_lavado_storage.sql` | — |
| 35 | `20261021000000_hu18_a_excepciones.sql` | sí |
| 36 | `20261021000100_hu18_b_funciones.sql` | sí |
| 37 | `20261021000150_hu33_c_quitar_fk_lavaderos.sql` | sí |
| 38 | `20261021000200_hu18_c_candado_es425.sql` | sí |
| 39 | `20261022000000_hu20_registro_lavadero.sql` | — |
| 40 | `20261024000000_hu19_a_tablas.sql` | — |
| 41 | `20261024000100_hu19_b_funciones.sql` | — |
| 42 | `20261024000110_hu19_b2_porcentaje.sql` | — |
| 43 | `20261024000200_hu19_c_anonimizar.sql` | — |
| 44 | `20261025000000_hu40_datos_bancarios.sql` | — |
| 45 | `20261026000000_hu19_d_validacion_y_cobro.sql` ⚠ prefijo repetido | — |
| 46 | `20261026000000_hu24_gestion_lavaderos.sql` ⚠ prefijo repetido | — |
| 47 | `20261026000100_hu19_e_candado_es426.sql` | — |
| 48 | `20261026000200_hu24_datos_bancarios_lavadero.sql` | — |
| 49 | `20261027000000_telefono_conductores.sql` | — |
| 50 | `20261028000000_hu39_recordatorios_predictivos.sql` | — |
| 51 | `20261029000000_hu21_estado_pago_megapagos.sql` | — |
| 52 | `20261030000000_hu21_alerta_doble_cobro.sql` | — |
| 53 | `20261101100000_hum3_mapa_conductores_realtime.sql` | — |
| 54 | `20261102000000_hu44_a_fotos_perfil.sql` | sí |
| 55 | `20261102000100_hu44_b_bucket_perfiles.sql` | sí |
| 56 | `20261104000000_hu22_finalizacion_y_liquidaciones.sql` | — |
| 57 | `20261104100000_hum4_notas_servicio.sql` | — |
| 58 | `20261105000000_hu45_a_tipo_chat.sql` | sí |
| 59 | `20261105000100_hu45_b_cerrar_insercion_mensajes.sql` | sí |
| 60 | `20261106000000_hu42_solicitudes_devolucion_y_penalizacion.sql` | — |
| 61 | `20261108000000_hu41_nomina_mensual_y_cuentas_bancarias.sql` | — |


## 3. Diagramas entidad-relación por dominio

Solo muestran las claves foráneas **visibles en las migraciones**. Las tablas base (servicios, clientes, conductores, inspecciones, etc.) están enlazadas en la base real con FK que este repositorio no declara **(por confirmar)**; `auth_users` es `auth.users` de Supabase.


### Usuarios, documentos legales y cuenta

```mermaid
erDiagram
  documentos_legales ||--o{ aceptaciones_politica : "tipo, version"
  auth_users ||--o{ datos_bancarios : "usuario_id"
  lavaderos ||--o{ datos_bancarios : "lavadero_id"
  auth_users ||--o{ datos_bancarios : "verificado_por"
  auth_users ||--o{ fotos_perfil : "user_id"
  licencias_conduccion ||--o{ licencia_categorias_autorizadas : "licencia_id"
  categorias_licencia ||--o{ licencia_categorias_autorizadas : "categoria_id"
  conductores ||--o{ licencias_conduccion : "conductor_id"
  auth_users ||--o{ vehiculos : "user_id"
```

### Servicios y liquidación

```mermaid
erDiagram
  servicios ||--o{ liquidaciones_servicio : "servicio_id"
  lavaderos ||--o{ liquidaciones_servicio : "lavadero_id"
  conductores ||--o{ liquidaciones_servicio : "conductor_id"
  conductores ||--o{ nominas_conductores : "conductor_id"
  servicios ||--o{ solicitudes_devolucion : "servicio_id"
  clientes ||--o{ solicitudes_devolucion : "cliente_id"
  lavaderos ||--o{ tipos_lavado : "lavadero_id"
```

### Inspecciones y reportes

```mermaid
erDiagram
  reportes_comparativos ||--o{ comparativo_angulos : "reporte_id"
  inspeccion_fotos ||--o{ comparativo_angulos : "foto_inicial_id"
  inspeccion_fotos ||--o{ comparativo_angulos : "foto_final_id"
  reportes_comparativos ||--o{ comparativo_diferencias : "reporte_id"
  comparativo_angulos ||--o{ comparativo_diferencias : "angulo_id"
  reporte_hallazgos ||--o{ comparativo_diferencias : "hallazgo_inicial_id"
  inspecciones ||--o{ inspeccion_excepciones : "inspeccion_id"
  servicios ||--o{ notificaciones : "servicio_id"
  reportes_estado_inicial ||--o{ reporte_hallazgos : "reporte_id"
  inspeccion_fotos ||--o{ reporte_hallazgos : "foto_id"
  servicios ||--o{ reportes_comparativos : "servicio_id"
  inspecciones ||--o{ reportes_comparativos : "inspeccion_inicial_id"
  inspecciones ||--o{ reportes_comparativos : "inspeccion_final_id"
  reportes_estado_inicial ||--o{ reportes_comparativos : "reporte_inicial_id"
  inspecciones ||--o{ reportes_estado_inicial : "inspeccion_id"
  servicios ||--o{ reportes_estado_inicial : "servicio_id"
```

### Pagos

```mermaid
erDiagram
  pagos ||--o{ pagos_intentos : "pago_id"
  servicios ||--o{ solicitudes_devolucion : "servicio_id"
  clientes ||--o{ solicitudes_devolucion : "cliente_id"
```

### Chat y recordatorios

```mermaid
erDiagram
  servicios ||--o{ mensajes : "servicio_id"
  clientes ||--o{ recordatorios_lavado : "cliente_id"
  auth_users ||--o{ recordatorios_lavado : "user_id"
  servicios ||--o{ recordatorios_lavado : "ultimo_servicio_id"
```


## 4. Diccionario por tabla

Orden alfabético. «Migración» indica dónde se creó o modificó por última vez la columna (`+…` = tocada por más de una).


### `aceptaciones_politica`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

**Restricciones de tabla:**

- `constraint aceptaciones_politica_documento_fk foreign key (tipo, version) references public.documentos_legales (tipo, version)` (hu32_politicas)
- `constraint aceptaciones_politica_tipo_check check (tipo in ('terminos', 'terminos_conductor', 'privacidad', 'biometria', 'antecedentes', 'servicio', 'chat'))` (hu45_a_tipo_chat)

**Claves foráneas:** `tipo, version` → `documentos_legales(tipo, version)`.

**RLS:** habilitado en la base (por confirmar; las migraciones no lo activan).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| usuario_acepta_politica | INSERT | authenticated | — | ( user_id = auth.uid() and exists ( select 1 from public.documentos_legales d where d.tipo = aceptaciones_politica.tipo and d.version = ace… |


### `categorias_licencia`

**Creada en:** `hu04_licencias_conduccion`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu04_licencias_conduccion |
| `codigo` | varchar(5) | NO | — | unique | hu04_licencias_conduccion |
| `nombre` | varchar(120) | NO | — | — | hu04_licencias_conduccion |
| `servicio` | varchar(20) | NO | — | check (servicio in ('particular', 'publico')) | hu04_licencias_conduccion |
| `es_apta_automovil` | boolean | NO | false | — | hu04_licencias_conduccion |
| `descripcion` | text | sí | — | — | hu04_licencias_conduccion |
| `created_at` | timestamptz | NO | now() | — | hu04_licencias_conduccion |

**RLS:** habilitado por migración (categorias_licencia).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| categorias_licencia_select | SELECT | authenticated | (true) | — |


### `clientes`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `recibir_recordatorios_lavado` | boolean | NO | true | — | hu39_recordatorios_predictivos+… |

**RLS:** habilitado en la base (por confirmar; las migraciones no lo activan).


### `comparativo_angulos`

**Creada en:** `hu19_a_tablas`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu19_a_tablas |
| `reporte_id` | uuid | NO | — | references public.reportes_comparativos(id) on delete cascade | hu19_a_tablas |
| `angulo` | varchar(50) | NO | — | — | hu19_a_tablas |
| `resultado` | text | NO | — | check (resultado in ('comparable', 'no_comparable', 'sin_base_inicial')) | hu19_a_tablas |
| `foto_inicial_id` | uuid | sí | — | references public.inspeccion_fotos(id) on delete cascade | hu19_a_tablas |
| `foto_final_id` | uuid | sí | — | references public.inspeccion_fotos(id) on delete cascade | hu19_a_tablas |
| `excepcion_motivo` | text | sí | — | check (excepcion_motivo in ('espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras', 'iluminacion… | hu19_a_tablas |
| `estado_ia` | text | NO | 'no_aplica' | check (estado_ia in ('no_aplica', 'pendiente', 'analizado', 'fallido')) | hu19_a_tablas |
| `llamadas` | integer | NO | 0 | check (llamadas >= 0) | hu19_a_tablas |
| `tokens` | integer | NO | 0 | check (tokens >= 0) | hu19_a_tablas |
| `hash_respuesta` | text | sí | — | — | hu19_a_tablas |
| `marca` | text | NO | 'pendiente' | check (marca in ('pendiente', 'igual', 'con_diferencias')) | hu19_a_tablas |
| `marcado_por` | uuid | sí | — | — | hu19_a_tablas |
| `marcado_at` | timestamptz | sí | — | — | hu19_a_tablas |

**Restricciones de tabla:**

- `constraint comparativo_angulos_angulo_ck check (angulo ~ '^[a-z_]{1,50}$')` (hu19_a_tablas)
- `constraint comparativo_angulos_reporte_angulo_uq unique (reporte_id, angulo)` (hu19_a_tablas)
- `constraint comparativo_angulos_comparable_ck check (resultado <> 'comparable' or (foto_inicial_id is not null and foto_final_id is not null))` (hu19_a_tablas)
- `constraint comparativo_angulos_ia_ck check (resultado = 'comparable' or estado_ia = 'no_aplica')` (hu19_a_tablas)
- `constraint comparativo_angulos_marca_ck check (resultado = 'comparable' or marca = 'pendiente')` (hu19_a_tablas)
- `constraint comparativo_angulos_marcado_ck check ((marca = 'pendiente') = (marcado_at is null and marcado_por is null))` (hu19_a_tablas)

**Claves foráneas:** `reporte_id` → `reportes_comparativos(id)` on delete cascade; `foto_inicial_id` → `inspeccion_fotos(id)` on delete cascade; `foto_final_id` → `inspeccion_fotos(id)` on delete cascade.

**Índices:**

- `comparativo_angulos_foto_inicial_idx` (foto_inicial_id) where foto_inicial_id is not null (hu19_a_tablas)
- `comparativo_angulos_foto_final_idx` (foto_final_id) where foto_final_id is not null (hu19_a_tablas)

**RLS:** habilitado por migración (comparativo_angulos).

**Triggers:**

- `hu19_angulo_ins` — before insert → `hu19_angulo_antes_insert` (hu19_a_tablas)
- `hu19_angulo_upd` — before update → `hu19_angulo_antes_update` (hu19_a_tablas)
- `hu19_angulo_del` — before delete → `hu19_angulo_antes_delete` (hu19_a_tablas)
- `hu19_angulo_trunc` — before truncate → `hu19_bloquear_truncate` (hu19_a_tablas)


### `comparativo_diferencias`

**Creada en:** `hu19_a_tablas`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu19_a_tablas |
| `reporte_id` | uuid | NO | — | references public.reportes_comparativos(id) on delete cascade | hu19_a_tablas |
| `angulo_id` | uuid | NO | — | references public.comparativo_angulos(id) on delete cascade | hu19_a_tablas |
| `origen` | text | NO | — | check (origen in ('ia', 'conductor')) | hu19_a_tablas |
| `tipo_ia` | text | sí | — | check (tipo_ia in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura')) | hu19_a_tablas |
| `confianza` | numeric(4, 3) | sí | — | check (confianza between 0 and 1) | hu19_a_tablas |
| `descripcion_ia` | text | sí | — | check (char_length(descripcion_ia) <= 140) | hu19_a_tablas |
| `estado` | text | NO | 'propuesta' | check (estado in ('propuesta', 'confirmada', 'corregida', 'descartada', 'agregada_a_mano')) | hu19_a_tablas |
| `tipo_final` | text | sí | — | check (tipo_final in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura')) | hu19_a_tablas |
| `hallazgo_inicial_id` | uuid | sí | — | references public.reporte_hallazgos(id) | hu19_a_tablas |
| `categoria` | text | sí | — | check (categoria in ('preexistente', 'alteracion_pintura', 'dano_nuevo')) | hu19_a_tablas |
| `comentario_conductor` | text | sí | — | check (char_length(comentario_conductor) <= 280) | hu19_a_tablas |
| `autor_id` | uuid | sí | — | — | hu19_a_tablas |
| `corregido_por` | uuid | sí | — | — | hu19_a_tablas |
| `corregido_at` | timestamptz | sí | — | — | hu19_a_tablas |
| `marca_cliente` | boolean | NO | false | — | hu19_a_tablas |
| `comentario_cliente` | text | sí | — | check (char_length(comentario_cliente) <= 280) | hu19_a_tablas |
| `created_at` | timestamptz | NO | now() | — | hu19_a_tablas |

**Restricciones de tabla:**

- `constraint comparativo_diferencias_ia_ck check ((origen = 'ia') = (tipo_ia is not null) and (origen = 'ia') = (confianza is not null))` (hu19_a_tablas)
- `constraint comparativo_diferencias_mano_ck check ((estado = 'agregada_a_mano') <= (origen = 'conductor') and (estado <> 'propuesta' or origen = 'ia'))` (hu19_a_tablas)
- `constraint comparativo_diferencias_conductor_ck check (origen = 'ia' or estado in ('agregada_a_mano', 'descartada'))` (hu19_a_tablas)
- `constraint comparativo_diferencias_vigente_ck check (estado not in ('confirmada', 'corregida', 'agregada_a_mano') or tipo_final is not null)` (hu19_a_tablas)
- `constraint comparativo_diferencias_categoria_ck check ((categoria is not null) = (estado in ('confirmada', 'corregida', 'agregada_a_mano')))` (hu19_a_tablas)
- `constraint comparativo_diferencias_propuesta_ck check (estado <> 'propuesta' or (tipo_final is null and hallazgo_inicial_id is null))` (hu19_a_tablas)
- `constraint comparativo_diferencias_confirmada_ck check (estado <> 'confirmada' or tipo_final = tipo_ia)` (hu19_a_tablas)
- `constraint comparativo_diferencias_corregida_ck check (estado <> 'corregida' or tipo_final is distinct from tipo_ia)` (hu19_a_tablas)
- `constraint comparativo_diferencias_enlace_ck check (hallazgo_inicial_id is null or estado in ('confirmada', 'corregida', 'agregada_a_mano'))` (hu19_a_tablas)
- `constraint comparativo_diferencias_corregido_ck check ((corregido_por is null) = (corregido_at is null))` (hu19_a_tablas)

**Claves foráneas:** `reporte_id` → `reportes_comparativos(id)` on delete cascade; `angulo_id` → `comparativo_angulos(id)` on delete cascade; `hallazgo_inicial_id` → `reporte_hallazgos(id)`.

**Índices:**

- `comparativo_diferencias_reporte_idx` (reporte_id) (hu19_a_tablas)
- `comparativo_diferencias_angulo_idx` (angulo_id) (hu19_a_tablas)
- `comparativo_diferencias_hallazgo_idx` (hallazgo_inicial_id) where hallazgo_inicial_id is not null (hu19_a_tablas)

**RLS:** habilitado por migración (comparativo_diferencias).

**Triggers:**

- `hu19_diferencia_ins` — before insert → `hu19_diferencia_antes_insert` (hu19_a_tablas)
- `hu19_diferencia_upd` — before update → `hu19_diferencia_antes_update` (hu19_a_tablas)
- `hu19_diferencia_del` — before delete → `hu19_diferencia_antes_delete` (hu19_a_tablas)
- `hu19_diferencia_trunc` — before truncate → `hu19_bloquear_truncate` (hu19_a_tablas)


### `conductores`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `vencimiento_licencia` | date | sí | — | — | hu04_licencias_conduccion |
| `foto_licencia_url` | text | sí | — | — | hu04_licencias_conduccion |
| `estado_verificacion` | varchar(30) | sí | 'pendiente' | — | hu04_licencias_conduccion |
| `estado_disponibilidad` | varchar(30) | sí | 'bloqueado' | — | hu04_licencias_conduccion |
| `telefono` | varchar(30) | sí | — | — | telefono_conductores |
| `salario_base_mensual` | numeric(12, 2) | NO | 1300000.00 | check (salario_base_mensual >= 0) | hu41_nomina_mensual_y_cuentas_bancarias |

**RLS:** habilitado en la base (por confirmar; las migraciones no lo activan).

**Triggers:**

- `tr_candado_bancario_conductores` — before insert or update of estado_disponibilidad → `validar_candado_bancario_conductor` (hu40_datos_bancarios)
- `trg_conductores_telefono_anonimo` — before insert or update → `conductores_telefono_anonimo` (telefono_conductores)


### `datos_bancarios`

**Creada en:** `hu40_datos_bancarios`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu40_datos_bancarios |
| `usuario_id` | uuid | sí | — | references auth.users(id) on delete cascade | hu40_datos_bancarios+… |
| `rol` | varchar(20) | NO | — | check (rol in ('conductor', 'lavadero')) | hu40_datos_bancarios |
| `titular_nombre` | varchar(150) | NO | — | — | hu40_datos_bancarios |
| `tipo_documento` | varchar(10) | NO | — | check (tipo_documento in ('CC', 'CE', 'NIT', 'PP', 'PEP')) | hu40_datos_bancarios |
| `numero_documento` | varchar(30) | NO | — | — | hu40_datos_bancarios |
| `banco` | varchar(80) | NO | — | — | hu40_datos_bancarios |
| `tipo_cuenta` | varchar(40) | NO | — | check (tipo_cuenta in ('Ahorros', 'Corriente', 'Deposito_Bajo_Monto')) | hu40_datos_bancarios |
| `numero_cuenta_enc` | text | NO | — | — | hu40_datos_bancarios |
| `numero_cuenta_mascara` | varchar(10) | NO | — | — | hu40_datos_bancarios |
| `correo_notificacion` | varchar(120) | NO | — | — | hu40_datos_bancarios |
| `certificacion_bancaria_path` | text | sí | — | — | hu40_datos_bancarios |
| `estado_verificacion` | public.estado_verificacion_bancaria | NO | 'pendiente'::public.estado_verificacion_bancaria | — | hu40_datos_bancarios |
| `motivo_rechazo` | text | sí | — | — | hu40_datos_bancarios |
| `created_at` | timestamptz | NO | now() | — | hu40_datos_bancarios |
| `updated_at` | timestamptz | NO | now() | — | hu40_datos_bancarios |
| `lavadero_id` | uuid | sí | — | references public.lavaderos(id) on delete cascade | hu24_datos_bancarios_lavadero |
| `verificado_por` | uuid | sí | — | null references auth.users(id) | hu41_nomina_mensual_y_cuentas_bancarias |
| `verificado_at` | timestamptz | sí | — | — | hu41_nomina_mensual_y_cuentas_bancarias |

**Restricciones de tabla:**

- `constraint uq_datos_bancarios_usuario unique (usuario_id)` (hu40_datos_bancarios)
- `constraint uq_datos_bancarios_lavadero unique (lavadero_id)` (hu24_datos_bancarios_lavadero)

**Claves foráneas:** `usuario_id` → `auth.users(id)` on delete cascade; `lavadero_id` → `lavaderos(id)` on delete cascade; `verificado_por` → `auth.users(id)`.

**Índices:**

- `idx_datos_bancarios_usuario_id` (usuario_id) (hu40_datos_bancarios)
- `idx_datos_bancarios_rol` (rol) (hu40_datos_bancarios)
- `idx_datos_bancarios_lavadero_id` (lavadero_id) (hu24_datos_bancarios_lavadero)

**RLS:** habilitado por migración (datos_bancarios).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| datos_bancarios_select_propio | SELECT | public | ( (auth.uid() is not null and auth.uid() = usuario_id) or (select coalesce(public.es_admin(), false)) ) | — |
| datos_bancarios_insert_admin | INSERT | authenticated | — | ( coalesce(public.es_admin(), false) ) |
| datos_bancarios_update_admin | UPDATE | authenticated | ( coalesce(public.es_admin(), false) ) | ( coalesce(public.es_admin(), false) ) |

**Triggers:**

- `tr_proteger_estado_verificacion_bancaria` — before insert or update → `proteger_estado_verificacion_bancaria` (hu40_datos_bancarios)


### `documentos_legales`

**Creada en:** `hu32_politicas`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `tipo` | varchar(30) | NO | — | — | hu32_politicas |
| `version` | varchar(20) | NO | — | — | hu32_politicas |
| `slug` | varchar(60) | NO | — | — | hu32_politicas |
| `titulo` | varchar(120) | NO | — | — | hu32_politicas |
| `contenido_md` | text | NO | — | — | hu32_politicas |
| `vigente_desde` | timestamptz | NO | — | — | hu32_politicas |
| `activo` | boolean | NO | false | — | hu32_politicas |
| `created_at` | timestamptz | NO | now() | — | hu32_politicas |

**Restricciones de tabla:**

- `primary key (tipo, version)` (hu32_politicas)
- `constraint documentos_legales_tipo_check check (tipo in ('terminos', 'terminos_conductor', 'privacidad', 'aviso', 'biometria', 'antecedentes', 'servicio', 'chat'))` (hu45_a_tipo_chat)

**Índices:**

- `documentos_legales_un_activo` (UNIQUE) (tipo) where activo (hu32_politicas)

**RLS:** habilitado por migración (documentos_legales).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| documentos_legales_lectura | SELECT | anon, authenticated | (activo) | — |


### `estado_cuenta`

**Creada en:** `hu33_a_cuenta`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `user_id` | uuid | NO | — | primary key | hu33_a_cuenta |
| `estado` | text | NO | — | check (estado in ('activa','desactivada','eliminando','eliminada')) | hu33_a_cuenta |
| `estado_previo` | text | sí | — | check (estado_previo in ('activa','desactivada')) | hu33_a_cuenta |
| `desde` | timestamptz | NO | now() | — | hu33_a_cuenta |
| `biometria_revocada_at` | timestamptz | sí | — | — | hu33_a_cuenta |
| `biometria_reaceptada_at` | timestamptz | sí | — | — | hu33_a_cuenta |
| `biometria_reaceptada_version` | varchar(20) | sí | — | — | hu33_a_cuenta |
| `eliminada_at` | timestamptz | sí | — | — | hu33_a_cuenta |
| `solicitud_id` | uuid | sí | — | — | hu33_a_cuenta |

**RLS:** habilitado por migración (estado_cuenta).


### `evidencias_lavado`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

**Índices:**

- `evidencias_lavado_archivo_url_uq` (UNIQUE) (archivo_url) (hu16_evidencias_lavado_storage)

**RLS:** habilitado por migración (evidencias_lavado).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| evidencias_lavado_select_autorizados | SELECT | authenticated | ( (select public.es_admin()) or exists ( select 1 from public.servicios s join public.conductores c on c.id = s.conductor_id where s.id = e… | — |
| evidencias_lavado_insert_conductor | INSERT | authenticated | — | ( starts_with(archivo_url, 'servicios/' \|\| servicio_id::text \|\| '/') and archivo_url !~ '(\.\.\|//\|^https?:)' and exists ( select 1 from pub… |


### `fotos_perfil`

**Creada en:** `hu44_a_fotos_perfil`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `user_id` | uuid | NO | — | primary key references auth.users (id) on delete cascade | hu44_a_fotos_perfil |
| `rol` | text | NO | — | check (rol in ('cliente', 'conductor')) | hu44_a_fotos_perfil |
| `ruta` | text | NO | — | — | hu44_a_fotos_perfil |
| `actualizada_at` | timestamptz | NO | now() | — | hu44_a_fotos_perfil |

**Restricciones de tabla:**

- `constraint fotos_perfil_ruta_formato check ( ruta ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]jpg$' and split_part(ruta, '/', 1) = user_id::text )` (hu44_a_fotos_perfil)

**Claves foráneas:** `user_id` → `auth.users(id)` on delete cascade.

**RLS:** habilitado por migración (fotos_perfil).


### `historial_estados`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `actor` | uuid | sí | — | — | hu09_a_historial |
| `rol` | text | sí | — | — | hu09_a_historial |
| `motivo` | text | sí | — | — | hu09_a_historial |

**RLS:** habilitado en la base (por confirmar; las migraciones no lo activan).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| admin_ve_historial | SELECT | authenticated | (es_admin()) | — |


### `inspeccion_excepciones`

**Creada en:** `hu18_a_excepciones`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu18_a_excepciones |
| `inspeccion_id` | uuid | NO | — | references public.inspecciones(id) on delete cascade | hu18_a_excepciones |
| `angulo` | varchar(50) | NO | — | — | hu18_a_excepciones |
| `motivo` | text | NO | — | — | hu18_a_excepciones |
| `estado` | text | NO | 'activa' | — | hu18_a_excepciones |
| `creada_por` | uuid | NO | — | — | hu18_a_excepciones |
| `created_at` | timestamptz | NO | now() | — | hu18_a_excepciones |
| `retirada_por` | uuid | sí | — | — | hu18_a_excepciones |
| `retirada_at` | timestamptz | sí | — | — | hu18_a_excepciones |

**Restricciones de tabla:**

- `constraint inspeccion_excepciones_angulo_check check (angulo ~ '^[a-z_]{1,50}$')` (hu18_a_excepciones)
- `constraint inspeccion_excepciones_motivo_check check (motivo in ('espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras', 'iluminacion_insuficiente', 'falla_del_dispositivo'))` (hu18_a_excepciones)
- `constraint inspeccion_excepciones_estado_check check (estado in ('activa', 'retirada'))` (hu18_a_excepciones)
- `constraint inspeccion_excepciones_retiro_check check ((estado = 'activa') = (retirada_por is null and retirada_at is null))` (hu18_a_excepciones)

**Claves foráneas:** `inspeccion_id` → `inspecciones(id)` on delete cascade.

**Índices:**

- `inspeccion_excepciones_activa_uq` (UNIQUE) (inspeccion_id, angulo) where estado = 'activa' (hu18_a_excepciones)
- `inspeccion_excepciones_inspeccion_idx` (inspeccion_id) (hu18_a_excepciones)

**RLS:** habilitado por migración (inspeccion_excepciones).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| conductor_asignado_ve_excepciones | SELECT | authenticated | (exists (select 1 from public.inspecciones i where i.id = inspeccion_excepciones.inspeccion_id and public.es_conductor_de(i.servicio_id))) | — |
| admin_ve_excepciones | SELECT | authenticated | (public.es_admin()) | — |

**Triggers:**

- `hu18_excepcion_ins` — before insert → `hu18_excepcion_antes_insert` (hu18_a_excepciones)
- `hu18_excepcion_upd` — before update → `hu18_excepcion_antes_update` (hu18_a_excepciones)
- `hu18_excepcion_del` — before delete → `hu18_excepcion_antes_delete` (hu18_a_excepciones)
- `hu18_excepcion_trunc` — before truncate → `hu18_bloquear_truncate` (hu18_a_excepciones)


### `inspeccion_fotos`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | — | hu13_a_esquema_inspeccion |
| `intento` | integer | NO | 1 | — | hu13_a_esquema_inspeccion |
| `estado` | text | NO | 'subida' | — | hu13_a_esquema_inspeccion |
| `clave_toma` | uuid | sí | — | — | hu13_a_esquema_inspeccion |
| `metricas` | jsonb | sí | — | — | hu13_a_esquema_inspeccion |
| `aceptable` | boolean | sí | — | — | hu13_a_esquema_inspeccion |
| `problemas` | jsonb | NO | '[]'::jsonb | — | hu13_a_esquema_inspeccion |
| `con_advertencias` | boolean | NO | false | — | hu13_a_esquema_inspeccion |
| `confirmada_por` | uuid | sí | — | — | hu13_a_esquema_inspeccion |
| `confirmada_at` | timestamptz | sí | — | — | hu13_a_esquema_inspeccion |

**Índices:**

- `inspeccion_fotos_vigente_uq` (UNIQUE) (inspeccion_id, angulo) where estado in ('subida', 'confirmada') (hu13_a_esquema_inspeccion)
- `inspeccion_fotos_intento_uq` (UNIQUE) (inspeccion_id, angulo, intento) (hu13_a_esquema_inspeccion)
- `inspeccion_fotos_clave_toma_uq` (UNIQUE) (clave_toma) where clave_toma is not null (hu13_a_esquema_inspeccion)

**RLS:** habilitado por migración (inspeccion_fotos).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| conductor_asignado_ve_fotos | SELECT | authenticated | (exists (select 1 from public.inspecciones i where i.id = inspeccion_fotos.inspeccion_id and public.es_conductor_de(i.servicio_id))) | — |
| admin_ve_fotos | SELECT | authenticated | (public.es_admin()) | — |

**Triggers:**

- `hu13_foto_ins` — before insert → `hu13_foto_antes_insert` (hu13_b_candados)
- `hu13_foto_upd` — before update → `hu13_foto_antes_update` (hu13_b_candados)
- `hu13_foto_del` — before delete → `hu13_foto_antes_delete` (hu13_b_candados)
- `hu13_foto_trunc` — before truncate → `hu13_bloquear_truncate` (hu13_b_candados)


### `inspecciones`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `estado` | text | NO | 'en_curso' | — | hu13_a_esquema_inspeccion |
| `cerrada_por` | uuid | sí | — | — | hu13_a_esquema_inspeccion |
| `cerrada_at` | timestamptz | sí | — | — | hu13_a_esquema_inspeccion |
| `version_plantilla` | integer | sí | — | — | hu13_a_esquema_inspeccion |

**RLS:** habilitado por migración (inspecciones).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| conductor_asignado_ve_inspeccion | SELECT | authenticated | (public.es_conductor_de(servicio_id)) | — |
| admin_ve_inspeccion | SELECT | authenticated | (public.es_admin()) | — |

**Triggers:**

- `hu13_inspeccion_ins` — before insert → `hu13_inspeccion_antes_insert` (hu13_b_candados)
- `hu13_inspeccion_upd` — before update → `hu13_inspeccion_antes_update` (hu13_b_candados)
- `hu13_inspeccion_del` — before delete → `hu13_inspeccion_antes_delete` (hu13_b_candados)
- `hu13_inspeccion_trunc` — before truncate → `hu13_bloquear_truncate` (hu13_b_candados)
- `hu18_inspeccion_final_upd` — before update → `hu18_inspeccion_final_antes_update` (hu18_a_excepciones)


### `lavaderos`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `foto_url` | text | sí | — | — | hu37_catalogo_lavaderos |
| `visible_en_catalogo` | boolean | NO | true | — | hu37_catalogo_lavaderos |
| `usuario_id` | uuid | sí | — | (FK a auth.users retirada por hu33_c_quitar_fk_lavaderos) on delete set null | hu20_registro_lavadero |
| `nit` | text | sí | — | — | hu20_registro_lavadero |

**Índices:**

- `lavaderos_usuario_id_unique_idx` (UNIQUE) (usuario_id) where usuario_id is not null (hu20_registro_lavadero)
- `lavaderos_nit_unique_idx` (UNIQUE) (nit) where nit is not null (hu20_registro_lavadero)

**RLS:** habilitado por migración (lavaderos).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| lavaderos_select_publico | SELECT | public | ( estado = 'activo' or (auth.uid() is not null and usuario_id = auth.uid()) or (select coalesce(public.es_admin(), false)) ) | — |
| lavaderos_insert_propietario | INSERT | authenticated | — | ( (usuario_id is not null and usuario_id = auth.uid()) or (usuario_id is null and (select coalesce(public.es_admin(), false))) ) |
| lavaderos_update_propietario | UPDATE | authenticated | ( (usuario_id is not null and usuario_id = auth.uid()) or (select coalesce(public.es_admin(), false)) ) | ( (usuario_id is not null and usuario_id = auth.uid()) or (select coalesce(public.es_admin(), false)) ) |
| lavaderos_delete_propietario | DELETE | authenticated | ( (usuario_id is not null and usuario_id = auth.uid()) or (select coalesce(public.es_admin(), false)) ) | — |

**Triggers:**

- `tr_candado_bancario_lavaderos` — before insert or update of estado, visible_en_catalogo → `validar_candado_bancario_lavadero` (hu40_datos_bancarios)


### `licencia_categorias_autorizadas`

**Creada en:** `hu04_licencias_conduccion`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu04_licencias_conduccion |
| `licencia_id` | uuid | NO | — | references public.licencias_conduccion(id) on delete cascade | hu04_licencias_conduccion |
| `categoria_id` | uuid | NO | — | references public.categorias_licencia(id) on delete restrict | hu04_licencias_conduccion |
| `fecha_vigencia_categoria` | date | sí | — | — | hu04_licencias_conduccion |
| `created_at` | timestamptz | NO | now() | — | hu04_licencias_conduccion |

**Restricciones de tabla:**

- `constraint uq_licencia_categoria unique (licencia_id, categoria_id)` (hu04_licencias_conduccion)

**Claves foráneas:** `licencia_id` → `licencias_conduccion(id)` on delete cascade; `categoria_id` → `categorias_licencia(id)` on delete restrict.

**Índices:**

- `idx_lic_cat_licencia_id` (licencia_id) (hu04_licencias_conduccion)
- `idx_lic_cat_categoria_id` (categoria_id) (hu04_licencias_conduccion)

**RLS:** habilitado por migración (licencia_categorias_autorizadas).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| lic_cat_select | SELECT | authenticated | (licencia_id in ( select id from public.licencias_conduccion where conductor_id = (select id from public.conductores where user_id = auth.u… | — |


### `licencias_conduccion`

**Creada en:** `hu04_licencias_conduccion`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu04_licencias_conduccion |
| `conductor_id` | uuid | NO | — | unique references public.conductores(id) on delete cascade | hu04_licencias_conduccion |
| `numero_licencia` | varchar(30) | NO | — | — | hu04_licencias_conduccion |
| `fecha_expedicion` | date | sí | — | — | hu04_licencias_conduccion |
| `fecha_vencimiento` | date | NO | — | — | hu04_licencias_conduccion |
| `foto_frontal_url` | text | sí | — | — | hu04_licencias_conduccion |
| `foto_reverso_url` | text | sí | — | — | hu04_licencias_conduccion |
| `didit_session_id` | varchar(100) | sí | — | — | hu04_licencias_conduccion |
| `estado` | varchar(30) | NO | 'pendiente' | check (estado in ('pendiente', 'aprobada', 'rechazada')) | hu04_licencias_conduccion |
| `motivo_rechazo` | text | sí | — | — | hu04_licencias_conduccion |
| `created_at` | timestamptz | NO | now() | — | hu04_licencias_conduccion |
| `updated_at` | timestamptz | NO | now() | — | hu04_licencias_conduccion |
| `runt_verificado` | boolean | sí | false | — | hu27_runt_licencia_verificacion |
| `runt_resultado` | varchar(30) | sí | — | — | hu27_runt_licencia_verificacion |
| `runt_consultado_at` | timestamptz | sí | — | — | hu27_runt_licencia_verificacion |
| `runt_detalle` | text | sí | — | — | hu27_runt_licencia_verificacion |

**Claves foráneas:** `conductor_id` → `conductores(id)` on delete cascade.

**Índices:**

- `licencias_numero_unique` (UNIQUE) (upper(numero_licencia)) (hu04_licencias_conduccion)
- `idx_licencias_conductor_id` (conductor_id) (hu04_licencias_conduccion)
- `idx_licencias_runt_resultado` (runt_resultado) (hu27_runt_licencia_verificacion)
- `idx_licencias_runt_verificado` (runt_verificado) (hu27_runt_licencia_verificacion)

**RLS:** habilitado por migración (licencias_conduccion).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| licencias_conduccion_select | SELECT | authenticated | (conductor_id = (select id from public.conductores where user_id = auth.uid())) | — |
| licencias_conduccion_update | UPDATE | authenticated | (conductor_id = (select id from public.conductores where user_id = auth.uid())) | (conductor_id = (select id from public.conductores where user_id = auth.uid())) |


### `liquidaciones_servicio`

**Creada en:** `hu22_finalizacion_y_liquidaciones`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu22_finalizacion_y_liquidaciones |
| `servicio_id` | uuid | NO | — | references public.servicios(id) on delete cascade | hu22_finalizacion_y_liquidaciones |
| `monto_total` | numeric(12, 2) | NO | — | check (monto_total >= 0) | hu22_finalizacion_y_liquidaciones |
| `porcentaje_comision_admin` | numeric(5, 2) | NO | 35.00 | — | hu22_finalizacion_y_liquidaciones |
| `monto_comision_admin` | numeric(12, 2) | NO | — | check (monto_comision_admin >= 0) | hu22_finalizacion_y_liquidaciones |
| `lavadero_id` | uuid | NO | — | references public.lavaderos(id) | hu22_finalizacion_y_liquidaciones |
| `porcentaje_lavadero` | numeric(5, 2) | NO | 40.00 | — | hu22_finalizacion_y_liquidaciones |
| `monto_neto_lavadero` | numeric(12, 2) | NO | — | check (monto_neto_lavadero >= 0) | hu22_finalizacion_y_liquidaciones |
| `estado_pago_lavadero` | text | NO | 'pendiente' | check (estado_pago_lavadero in ('pendiente', 'liquidado')) | hu22_finalizacion_y_liquidaciones |
| `conductor_id` | uuid | NO | — | references public.conductores(id) | hu22_finalizacion_y_liquidaciones |
| `porcentaje_conductor` | numeric(5, 2) | NO | 25.00 | — | hu22_finalizacion_y_liquidaciones |
| `monto_neto_conductor` | numeric(12, 2) | NO | — | check (monto_neto_conductor >= 0) | hu22_finalizacion_y_liquidaciones |
| `estado_pago_conductor` | text | NO | 'pendiente' | check (estado_pago_conductor in ('pendiente', 'liquidado')) | hu22_finalizacion_y_liquidaciones |
| `liquidado_at` | timestamptz | sí | — | — | hu22_finalizacion_y_liquidaciones |
| `periodo_nomina` | text | sí | — | — | hu22_finalizacion_y_liquidaciones |
| `created_at` | timestamptz | NO | now() | — | hu22_finalizacion_y_liquidaciones |
| `updated_at` | timestamptz | NO | now() | — | hu22_finalizacion_y_liquidaciones |

**Restricciones de tabla:**

- `constraint uq_liquidacion_servicio unique (servicio_id)` (hu22_finalizacion_y_liquidaciones)

**Claves foráneas:** `servicio_id` → `servicios(id)` on delete cascade; `lavadero_id` → `lavaderos(id)`; `conductor_id` → `conductores(id)`.

**Índices:**

- `idx_liquidaciones_conductor_estado` (conductor_id, estado_pago_conductor) (hu22_finalizacion_y_liquidaciones)
- `idx_liquidaciones_lavadero_estado` (lavadero_id, estado_pago_lavadero) (hu22_finalizacion_y_liquidaciones)
- `idx_liquidaciones_created` (created_at asc) (hu22_finalizacion_y_liquidaciones)

**RLS:** habilitado por migración (liquidaciones_servicio).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| liquidaciones_select_admin | SELECT | authenticated | ( coalesce(public.es_admin(), false) ) | — |
| liquidaciones_update_admin | UPDATE | authenticated | ( coalesce(public.es_admin(), false) ) | ( coalesce(public.es_admin(), false) ) |
| liquidaciones_select_conductor | SELECT | authenticated | ( exists ( select 1 from public.conductores c where c.id = liquidaciones_servicio.conductor_id and c.user_id = auth.uid() ) ) | — |
| liquidaciones_select_lavadero | SELECT | authenticated | ( exists ( select 1 from public.lavaderos l where l.id = liquidaciones_servicio.lavadero_id and l.usuario_id = auth.uid() ) ) | — |


### `mensajes`

**Creada en:** `hu23_chat_mensajes`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu23_chat_mensajes |
| `servicio_id` | uuid | NO | — | references public.servicios(id) on delete cascade | hu23_chat_mensajes |
| `remitente_id` | uuid | NO | — | — | hu23_chat_mensajes |
| `contenido` | text | NO | — | — | hu23_chat_mensajes |
| `leido_at` | timestamptz | sí | — | — | hu23_chat_mensajes |
| `created_at` | timestamptz | NO | now() | — | hu23_chat_mensajes |

**Claves foráneas:** `servicio_id` → `servicios(id)` on delete cascade.

**Índices:**

- `idx_mensajes_servicio_created` (servicio_id, created_at asc) (hu23_chat_mensajes)
- `idx_mensajes_servicio_remitente_leido` (servicio_id, remitente_id, leido_at) (hu23_chat_mensajes)

**RLS:** habilitado por migración (mensajes).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| participantes_y_admin_leen_mensajes | SELECT | authenticated | ( public.es_participante(servicio_id) or public.es_admin() ) | — |
| receptor_marca_leido_mensajes | UPDATE | authenticated | ( public.es_participante(servicio_id) and remitente_id <> auth.uid() ) | ( public.es_participante(servicio_id) and remitente_id <> auth.uid() ) |

**Triggers:**

- `trg_sanitizar_mensaje_telefono` — before insert or update → `sanitizar_mensaje_telefono` (hu23_chat_mensajes)


### `nominas_conductores`

**Creada en:** `hu41_nomina_mensual_y_cuentas_bancarias`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu41_nomina_mensual_y_cuentas_bancarias |
| `conductor_id` | uuid | NO | — | references public.conductores(id) on delete cascade | hu41_nomina_mensual_y_cuentas_bancarias |
| `periodo` | varchar(7) | NO | — | — | hu41_nomina_mensual_y_cuentas_bancarias |
| `salario_base` | numeric(12, 2) | NO | — | check (salario_base >= 0) | hu41_nomina_mensual_y_cuentas_bancarias |
| `bonificaciones` | numeric(12, 2) | NO | 0.00 | check (bonificaciones >= 0) | hu41_nomina_mensual_y_cuentas_bancarias |
| `deducciones` | numeric(12, 2) | NO | 0.00 | check (deducciones >= 0) | hu41_nomina_mensual_y_cuentas_bancarias |
| `total_neto` | numeric(12, 2) | NO | — | check (total_neto >= 0) | hu41_nomina_mensual_y_cuentas_bancarias |
| `banco` | varchar(80) | NO | — | — | hu41_nomina_mensual_y_cuentas_bancarias |
| `tipo_cuenta` | varchar(40) | NO | — | — | hu41_nomina_mensual_y_cuentas_bancarias |
| `numero_cuenta_mascara` | varchar(10) | NO | — | — | hu41_nomina_mensual_y_cuentas_bancarias |
| `estado` | varchar(20) | NO | 'pendiente' | check (estado in ('pendiente', 'pagado')) | hu41_nomina_mensual_y_cuentas_bancarias |
| `comprobante_referencia` | text | sí | — | — | hu41_nomina_mensual_y_cuentas_bancarias |
| `fecha_pago` | timestamptz | sí | — | — | hu41_nomina_mensual_y_cuentas_bancarias |
| `admin_id` | uuid | sí | — | null references auth.users(id) | hu41_nomina_mensual_y_cuentas_bancarias |
| `created_at` | timestamptz | NO | now() | — | hu41_nomina_mensual_y_cuentas_bancarias |
| `updated_at` | timestamptz | NO | now() | — | hu41_nomina_mensual_y_cuentas_bancarias |

**Restricciones de tabla:**

- `constraint uq_nomina_conductor_periodo unique (conductor_id, periodo)` (hu41_nomina_mensual_y_cuentas_bancarias)

**Claves foráneas:** `conductor_id` → `conductores(id)` on delete cascade; `admin_id` → `auth.users(id)`.

**Índices:**

- `idx_nominas_periodo` (periodo) (hu41_nomina_mensual_y_cuentas_bancarias)
- `idx_nominas_conductor` (conductor_id) (hu41_nomina_mensual_y_cuentas_bancarias)
- `idx_nominas_estado` (estado) (hu41_nomina_mensual_y_cuentas_bancarias)

**RLS:** habilitado por migración (nominas_conductores).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| nominas_all_admin | ALL | authenticated | ( coalesce(public.es_admin(), false) ) | ( coalesce(public.es_admin(), false) ) |
| nominas_select_conductor | SELECT | authenticated | ( exists ( select 1 from public.conductores c where c.id = nominas_conductores.conductor_id and c.user_id = auth.uid() ) ) | — |


### `notificaciones`

**Creada en:** `hu15_e_notificaciones`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu15_e_notificaciones |
| `user_id` | uuid | NO | — | — | hu15_e_notificaciones |
| `servicio_id` | uuid | NO | — | references public.servicios(id) on delete cascade | hu15_e_notificaciones |
| `tipo` | text | NO | — | check (tipo in ('reporte_enviado', 'reporte_no_aceptado')) | hu15_e_notificaciones |
| `titulo` | text | NO | — | check (char_length(titulo) between 1 and 120) | hu15_e_notificaciones |
| `texto` | text | NO | — | check (char_length(texto) between 1 and 300) | hu15_e_notificaciones |
| `ruta` | text | NO | — | check (char_length(ruta) <= 200 and ruta ~ '^/[A-Za-z0-9/_%-]+$') | hu15_e_notificaciones |
| `leida_at` | timestamptz | sí | — | — | hu15_e_notificaciones |
| `created_at` | timestamptz | NO | now() | — | hu15_e_notificaciones |

**Restricciones de tabla:**

- `constraint notificaciones_tipo_check check (tipo in ('reporte_enviado', 'reporte_no_aceptado', 'reporte_aceptado', 'comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto'))` (hu19_d_validacion_y_cobro)

**Claves foráneas:** `servicio_id` → `servicios(id)` on delete cascade.

**Índices:**

- `notificaciones_usuario_idx` (user_id, created_at desc) (hu15_e_notificaciones)
- `notificaciones_servicio_idx` (servicio_id) (hu15_e_notificaciones)

**RLS:** habilitado por migración (notificaciones).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| destinatario_lee_notificaciones | SELECT | authenticated | (user_id = (select auth.uid())) | — |

**Triggers:**

- `hu15_notificacion_upd` — before update → `hu15_notificacion_antes_update` (hu15_e_notificaciones)
- `hu15_notificacion_trunc` — before truncate → `hu15_notificacion_bloquear_truncate` (hu15_e_notificaciones)


### `pagos`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `estado` | varchar(30) | sí | 'pendiente' | drop default | hu21_estado_pago_megapagos+… |

**Restricciones de tabla:**

- `constraint pagos_metodo_pago_check check (metodo_pago is null or metodo_pago in ('pse', 'breb'))` (hu21_estado_pago_megapagos)
- `constraint pagos_estado_check check (estado in ('pendiente', 'pagado', 'fallido', 'reembolsado'))` (hu21_estado_pago_megapagos)

**Índices:**

- `pagos_servicio_concepto_servicio_uq` (UNIQUE) (servicio_id) where concepto = 'servicio' (hu21_estado_pago_megapagos)
- `idx_pagos_transaccion_id` (transaccion_id) where transaccion_id is not null (hu21_estado_pago_megapagos)

**RLS:** habilitado por migración (pagos_intentos, pagos).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| pagos_cliente_select_hu21 | SELECT | authenticated | ( exists ( select 1 from public.servicios s join public.clientes c on c.id = s.cliente_id where s.id = pagos.servicio_id and c.user_id = au… | — |
| pagos_admin_select_hu21 | SELECT | authenticated | ((select public.es_admin())) | — |


### `pagos_intentos`

**Creada en:** `hu21_estado_pago_megapagos`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu21_estado_pago_megapagos |
| `pago_id` | uuid | NO | — | references public.pagos(id) on delete cascade | hu21_estado_pago_megapagos |
| `metodo_pago` | varchar(10) | NO | — | check (metodo_pago in ('pse', 'breb')) | hu21_estado_pago_megapagos |
| `id_request` | text | sí | — | unique | hu21_estado_pago_megapagos |
| `idempotency_key` | uuid | NO | — | unique | hu21_estado_pago_megapagos |
| `transaccion_id` | text | NO | — | — | hu21_estado_pago_megapagos |
| `estado` | varchar(30) | NO | 'pendiente' | check (estado in ('pendiente', 'pagado', 'fallido', 'reembolsado')) | hu21_estado_pago_megapagos |
| `payload_respuesta` | jsonb | sí | — | — | hu21_estado_pago_megapagos |
| `expira_en` | timestamptz | sí | — | — | hu21_estado_pago_megapagos |
| `created_at` | timestamptz | NO | now() | — | hu21_estado_pago_megapagos |
| `updated_at` | timestamptz | NO | now() | — | hu21_estado_pago_megapagos |

**Claves foráneas:** `pago_id` → `pagos(id)` on delete cascade.

**Índices:**

- `idx_pagos_intentos_pago` (pago_id) (hu21_estado_pago_megapagos)
- `idx_pagos_intentos_pendientes` (created_at) where estado = 'pendiente' (hu21_estado_pago_megapagos)

**RLS:** habilitado por migración (pagos_intentos).


### `parametros_cancelacion`

**Creada en:** `hu29_a_parametros_y_monto`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | boolean | NO | true | primary key check (id) | hu29_a_parametros_y_monto |
| `umbral_minutos` | integer | NO | — | check (umbral_minutos > 0) | hu29_a_parametros_y_monto |
| `tarifa_desplazamiento` | numeric | sí | — | check (tarifa_desplazamiento > 0) | hu29_a_parametros_y_monto |
| `updated_at` | timestamptz | NO | now() | — | hu29_a_parametros_y_monto |

**RLS:** habilitado por migración (parametros_cancelacion).


### `recordatorios_lavado`

**Creada en:** `hu39_recordatorios_predictivos`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu39_recordatorios_predictivos |
| `cliente_id` | uuid | NO | — | references public.clientes(id) on delete cascade | hu39_recordatorios_predictivos |
| `user_id` | uuid | NO | — | references auth.users(id) on delete cascade | hu39_recordatorios_predictivos |
| `ultimo_servicio_id` | uuid | sí | — | references public.servicios(id) on delete set null | hu39_recordatorios_predictivos |
| `dias_promedio` | integer | NO | — | check (dias_promedio > 0) | hu39_recordatorios_predictivos |
| `dias_desde_ultimo_lavado` | integer | NO | — | check (dias_desde_ultimo_lavado >= 0) | hu39_recordatorios_predictivos |
| `clima_descripcion` | text | sí | — | — | hu39_recordatorios_predictivos |
| `titulo` | text | NO | — | — | hu39_recordatorios_predictivos |
| `mensaje` | text | NO | — | — | hu39_recordatorios_predictivos |
| `ruta` | text | NO | '/solicitar' | — | hu39_recordatorios_predictivos |
| `leida` | boolean | NO | false | — | hu39_recordatorios_predictivos |
| `enviado_email` | boolean | NO | false | — | hu39_recordatorios_predictivos |
| `created_at` | timestamptz | NO | now() | — | hu39_recordatorios_predictivos |

**Claves foráneas:** `cliente_id` → `clientes(id)` on delete cascade; `user_id` → `auth.users(id)` on delete cascade; `ultimo_servicio_id` → `servicios(id)` on delete set null.

**Índices:**

- `idx_recordatorios_lavado_cliente_fecha` (cliente_id, created_at desc) (hu39_recordatorios_predictivos)
- `idx_recordatorios_lavado_user_no_leida` (user_id, leida, created_at desc) (hu39_recordatorios_predictivos)

**RLS:** habilitado por migración (recordatorios_lavado).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| hu39_recordatorios_lavado_select_propio | SELECT | authenticated | (user_id = auth.uid()) | — |
| hu39_recordatorios_lavado_update_propio | UPDATE | authenticated | (user_id = auth.uid()) | (user_id = auth.uid()) |


### `reporte_hallazgos`

**Creada en:** `hu15_a_reportes`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu15_a_reportes |
| `reporte_id` | uuid | NO | — | references public.reportes_estado_inicial(id) on delete cascade | hu15_a_reportes |
| `foto_id` | uuid | NO | — | references public.inspeccion_fotos(id) on delete cascade | hu15_a_reportes |
| `tipo` | text | NO | — | check (tipo in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura')) | hu15_a_reportes |
| `zona_x` | numeric(5, 4) | sí | — | — | hu15_a_reportes |
| `zona_y` | numeric(5, 4) | sí | — | — | hu15_a_reportes |
| `zona_ancho` | numeric(5, 4) | sí | — | — | hu15_a_reportes |
| `zona_alto` | numeric(5, 4) | sí | — | — | hu15_a_reportes |
| `confianza` | numeric(4, 3) | sí | — | check (confianza between 0 and 1) | hu15_a_reportes |
| `origen` | text | NO | — | check (origen in ('ia', 'conductor', 'cliente')) | hu15_a_reportes |
| `estado` | text | NO | 'propuesto' | check (estado in ('propuesto', 'confirmado', 'descartado', 'agregado_a_mano')) | hu15_a_reportes |
| `descripcion` | text | sí | — | check (char_length(descripcion) <= 140) | hu15_a_reportes |
| `comentario` | text | sí | — | check (char_length(comentario) <= 280) | hu15_a_reportes |
| `no_coincide` | boolean | NO | false | — | hu15_a_reportes |
| `comentario_cliente` | text | sí | — | check (char_length(comentario_cliente) <= 280) | hu15_a_reportes |
| `autor_id` | uuid | sí | — | — | hu15_a_reportes |
| `created_at` | timestamptz | NO | now() | — | hu15_a_reportes |

**Restricciones de tabla:**

- `constraint reporte_hallazgos_zona_ck check ( (zona_x is null and zona_y is null and zona_ancho is null and zona_alto is null) or (zona_x is not null and zona_y is not null and zona_ancho is not null and zona_alto is not null and zona_x >= 0 and zona_y >= 0 an…` (hu15_a_reportes)
- `constraint reporte_hallazgos_confianza_ck check ((confianza is not null) = (origen = 'ia'))` (hu15_a_reportes)

**Claves foráneas:** `reporte_id` → `reportes_estado_inicial(id)` on delete cascade; `foto_id` → `inspeccion_fotos(id)` on delete cascade.

**Índices:**

- `reporte_hallazgos_reporte_idx` (reporte_id) (hu15_a_reportes)
- `reporte_hallazgos_foto_idx` (foto_id) (hu15_a_reportes)

**RLS:** habilitado por migración (reporte_hallazgos).

**Triggers:**

- `hu15_hallazgo_ins` — before insert → `hu15_hallazgo_antes_insert` (hu15_b_candados_y_funciones)
- `hu15_hallazgo_upd` — before update → `hu15_hallazgo_antes_update` (hu15_b_candados_y_funciones)
- `hu15_hallazgo_del` — before delete → `hu15_hallazgo_antes_delete` (hu15_b_candados_y_funciones)
- `hu15_hallazgo_trunc` — before truncate → `hu15_bloquear_truncate` (hu15_b_candados_y_funciones)


### `reportes_comparativos`

**Creada en:** `hu19_a_tablas`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu19_a_tablas |
| `servicio_id` | uuid | NO | — | references public.servicios(id) on delete cascade | hu19_a_tablas |
| `inspeccion_inicial_id` | uuid | NO | — | references public.inspecciones(id) on delete cascade | hu19_a_tablas |
| `inspeccion_final_id` | uuid | NO | — | references public.inspecciones(id) on delete cascade | hu19_a_tablas |
| `reporte_inicial_id` | uuid | sí | — | references public.reportes_estado_inicial(id) | hu19_a_tablas |
| `sin_base_preexistentes` | boolean | NO | — | — | hu19_a_tablas |
| `estado` | text | NO | 'generando' | check (estado in ('generando', 'borrador_ia', 'borrador_manual', 'confirmado_conductor', 'validado_cliente', … | hu19_a_tablas |
| `generado_por` | text | NO | — | check (generado_por in ('ia', 'manual')) | hu19_a_tablas |
| `motivo_manual` | text | sí | — | check (motivo_manual in ('ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida… | hu19_a_tablas |
| `analisis_parcial` | boolean | NO | false | — | hu19_a_tablas |
| `reclamado_at` | timestamptz | sí | — | — | hu19_a_tablas |
| `intentos` | integer | NO | 0 | check (intentos >= 0) | hu19_a_tablas |
| `llamadas` | integer | NO | 0 | check (llamadas >= 0) | hu19_a_tablas |
| `tokens` | integer | NO | 0 | check (tokens >= 0) | hu19_a_tablas |
| `proveedor` | text | sí | — | — | hu19_a_tablas |
| `modelo` | text | sí | — | — | hu19_a_tablas |
| `version_prompt` | text | sí | — | — | hu19_a_tablas |
| `angulos_exigidos` | integer | sí | — | check (angulos_exigidos >= 0) | hu19_a_tablas |
| `angulos_comparables` | integer | sí | — | check (angulos_comparables >= 0) | hu19_a_tablas |
| `angulos_con_cambios` | integer | sí | — | check (angulos_con_cambios >= 0) | hu19_a_tablas |
| `porcentaje_ia` | numeric(5, 2) | sí | — | check (porcentaje_ia between 0 and 100) | hu19_a_tablas |
| `porcentaje_final` | numeric(5, 2) | sí | — | check (porcentaje_final between 0 and 100) | hu19_a_tablas |
| `confirmado_por` | uuid | sí | — | — | hu19_a_tablas |
| `confirmado_at` | timestamptz | sí | — | — | hu19_a_tablas |
| `respondido_por` | uuid | sí | — | — | hu19_a_tablas |
| `respondido_at` | timestamptz | sí | — | — | hu19_a_tablas |
| `con_observaciones` | boolean | sí | — | — | hu19_a_tablas |
| `comentario_cliente` | text | sí | — | check (char_length(comentario_cliente) <= 500) | hu19_a_tablas |
| `escalado_at` | timestamptz | sí | — | — | hu19_a_tablas |
| `resuelto_por` | uuid | sí | — | — | hu19_a_tablas |
| `resuelto_at` | timestamptz | sí | — | — | hu19_a_tablas |
| `motivo_resolucion` | text | sí | — | check (char_length(motivo_resolucion) between 10 and 500) | hu19_a_tablas |
| `created_at` | timestamptz | NO | now() | — | hu19_a_tablas |
| `updated_at` | timestamptz | NO | now() | — | hu19_a_tablas |

**Restricciones de tabla:**

- `constraint reportes_comparativos_servicio_uq unique (servicio_id)` (hu19_a_tablas)
- `constraint reportes_comparativos_origen_ck check ((generado_por = 'ia') = (motivo_manual is null))` (hu19_a_tablas)
- `constraint reportes_comparativos_base_ck check (reporte_inicial_id is not null or sin_base_preexistentes)` (hu19_a_tablas)
- `constraint reportes_comparativos_porcentaje_ia_ck check (porcentaje_ia is null or generado_por = 'ia')` (hu19_a_tablas)
- `constraint reportes_comparativos_confirmado_ck check (estado in ('generando', 'borrador_ia', 'borrador_manual') or (confirmado_at is not null and confirmado_por is not null))` (hu19_a_tablas)
- `constraint reportes_comparativos_respondido_ck check (estado not in ('validado_cliente', 'con_desacuerdo', 'resuelto_admin') or (respondido_at is not null and respondido_por is not null))` (hu19_a_tablas)
- `constraint reportes_comparativos_escalado_ck check (estado not in ('con_desacuerdo', 'resuelto_admin') or escalado_at is not null)` (hu19_a_tablas)
- `constraint reportes_comparativos_resuelto_ck check (estado <> 'resuelto_admin' or (resuelto_at is not null and resuelto_por is not null and motivo_resolucion is not null))` (hu19_a_tablas)

**Claves foráneas:** `servicio_id` → `servicios(id)` on delete cascade; `inspeccion_inicial_id` → `inspecciones(id)` on delete cascade; `inspeccion_final_id` → `inspecciones(id)` on delete cascade; `reporte_inicial_id` → `reportes_estado_inicial(id)`.

**Índices:**

- `reportes_comparativos_generando_idx` (reclamado_at) where estado = 'generando' (hu19_a_tablas)
- `reportes_comparativos_escalado_idx` (escalado_at) where estado = 'con_desacuerdo' (hu19_a_tablas)
- `reportes_comparativos_inicial_idx` (reporte_inicial_id) where reporte_inicial_id is not null (hu19_a_tablas)

**RLS:** habilitado por migración (reportes_comparativos).

**Triggers:**

- `hu19_reporte_ins` — before insert → `hu19_reporte_antes_insert` (hu19_a_tablas)
- `hu19_reporte_upd` — before update → `hu19_reporte_antes_update` (hu19_a_tablas)
- `hu19_reporte_del` — before delete → `hu19_reporte_antes_delete` (hu19_a_tablas)
- `hu19_reporte_trunc` — before truncate → `hu19_bloquear_truncate` (hu19_a_tablas)


### `reportes_estado_inicial`

**Creada en:** `hu15_a_reportes`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu15_a_reportes |
| `inspeccion_id` | uuid | NO | — | references public.inspecciones(id) on delete cascade | hu15_a_reportes |
| `servicio_id` | uuid | NO | — | references public.servicios(id) on delete cascade | hu15_a_reportes |
| `version` | integer | NO | — | check (version >= 1) | hu15_a_reportes |
| `estado` | text | NO | 'generando' | check (estado in ('generando', 'borrador_ia', 'borrador_manual', 'enviado_cliente', 'aceptado', 'con_discrepa… | hu15_a_reportes |
| `generado_por` | text | NO | — | check (generado_por in ('ia', 'manual')) | hu15_a_reportes |
| `motivo_manual` | text | sí | — | check (motivo_manual in ('ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida… | hu15_a_reportes |
| `analisis_parcial` | boolean | NO | false | — | hu15_a_reportes |
| `reclamado_at` | timestamptz | sí | — | — | hu15_a_reportes |
| `intentos` | integer | NO | 0 | check (intentos >= 0) | hu15_a_reportes |
| `lotes_completados` | integer | NO | 0 | check (lotes_completados >= 0) | hu15_a_reportes |
| `llamadas` | integer | NO | 0 | check (llamadas >= 0) | hu15_a_reportes |
| `tokens` | integer | NO | 0 | check (tokens >= 0) | hu15_a_reportes |
| `proveedor` | text | sí | — | — | hu15_a_reportes |
| `modelo` | text | sí | — | — | hu15_a_reportes |
| `version_prompt` | text | sí | — | — | hu15_a_reportes |
| `hash_respuesta` | text | sí | — | — | hu15_a_reportes |
| `revisado_por` | uuid | sí | — | — | hu15_a_reportes |
| `revisado_at` | timestamptz | sí | — | — | hu15_a_reportes |
| `enviado_at` | timestamptz | sí | — | — | hu15_a_reportes |
| `respondido_por` | uuid | sí | — | — | hu15_a_reportes |
| `respondido_at` | timestamptz | sí | — | — | hu15_a_reportes |
| `con_correcciones` | boolean | sí | — | — | hu15_a_reportes |
| `comentario_cliente` | text | sí | — | check (char_length(comentario_cliente) <= 500) | hu15_a_reportes |
| `ronda` | integer | NO | 0 | check (ronda >= 0) | hu15_a_reportes |
| `escalado_at` | timestamptz | sí | — | — | hu15_a_reportes |
| `visto_conductor_at` | timestamptz | sí | — | — | hu15_a_reportes |
| `created_at` | timestamptz | NO | now() | — | hu15_a_reportes |
| `updated_at` | timestamptz | NO | now() | — | hu15_a_reportes |

**Restricciones de tabla:**

- `constraint reportes_estado_inicial_version_uq unique (inspeccion_id, version)` (hu15_a_reportes)
- `constraint reportes_estado_inicial_origen_ck check ((generado_por = 'ia') = (motivo_manual is null))` (hu15_a_reportes)
- `constraint reportes_estado_inicial_enviado_ck check (estado not in ('enviado_cliente', 'aceptado', 'con_discrepancia', 'reemplazado') or enviado_at is not null)` (hu15_a_reportes)
- `constraint reportes_estado_inicial_aceptado_ck check (estado <> 'aceptado' or (respondido_at is not null and respondido_por is not null))` (hu15_a_reportes)

**Claves foráneas:** `inspeccion_id` → `inspecciones(id)` on delete cascade; `servicio_id` → `servicios(id)` on delete cascade.

**Índices:**

- `reportes_estado_inicial_vigente_uq` (UNIQUE) (inspeccion_id) where estado <> 'reemplazado' (hu15_a_reportes)
- `reportes_estado_inicial_servicio_idx` (servicio_id) (hu15_a_reportes)
- `reportes_estado_inicial_generando_idx` (reclamado_at) where estado = 'generando' (hu15_a_reportes)

**RLS:** habilitado por migración (reportes_estado_inicial).

**Triggers:**

- `hu15_reporte_ins` — before insert → `hu15_reporte_antes_insert` (hu15_b_candados_y_funciones)
- `hu15_reporte_upd` — before update → `hu15_reporte_antes_update` (hu15_b_candados_y_funciones)
- `hu15_reporte_del` — before delete → `hu15_reporte_antes_delete` (hu15_b_candados_y_funciones)
- `hu15_reporte_trunc` — before truncate → `hu15_bloquear_truncate` (hu15_b_candados_y_funciones)


### `servicios`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `monto_cobro_desplazamiento` | numeric | sí | — | — | hu29_a_parametros_y_monto |
| `estado_pago` | varchar(30) | NO | 'pendiente' | — | hu21_estado_pago_megapagos |
| `finalizado_at` | timestamptz | sí | — | — | hu22_finalizacion_y_liquidaciones |
| `latitud_entrega_real` | numeric | sí | — | — | hu22_finalizacion_y_liquidaciones |
| `longitud_entrega_real` | numeric | sí | — | — | hu22_finalizacion_y_liquidaciones |
| `notas` | text | sí | — | — | hum4_notas_servicio |

**Restricciones de tabla:**

- `constraint servicios_estado_pago_check check (estado_pago in ('pendiente', 'pagado', 'fallido', 'reembolsado'))` (hu21_estado_pago_megapagos)

**Índices:**

- `idx_servicios_asignacion_pago` (estado_pago, fecha_hora_recogida) where estado = 'solicitado' (hu21_estado_pago_megapagos)

**RLS:** habilitado en la base (por confirmar; las migraciones no lo activan).

**Triggers:**

- `servicios_proteger_alta` — before insert → `proteger_alta_servicio` (hu09_c_candado)
- `servicios_proteger_monto` — before insert or update → `proteger_monto_cobro` (hu29_a_parametros_y_monto)
- `servicios_proteger_estado_pago` — before insert or update → `proteger_estado_pago_servicio` (hu21_estado_pago_megapagos)
- `servicios_cancelado_anula_pago_hu21` — after update of estado → `anular_pago_servicio_cancelado_hu21` (hu21_estado_pago_megapagos)
- `trg_servicios_notas_anonimo` — before insert or update → `servicios_notas_anonimo` (hum4_notas_servicio)


### `solicitudes_devolucion`

**Creada en:** `hu42_solicitudes_devolucion_y_penalizacion`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu42_solicitudes_devolucion_y_penalizacion |
| `radicado` | varchar(30) | NO | public.generar_radicado_devolucion() | unique | hu42_solicitudes_devolucion_y_penalizacion |
| `servicio_id` | uuid | NO | — | unique references public.servicios(id) on delete restrict | hu42_solicitudes_devolucion_y_penalizacion |
| `cliente_id` | uuid | NO | — | references public.clientes(id) on delete restrict | hu42_solicitudes_devolucion_y_penalizacion |
| `usuario_id` | uuid | NO | — | references auth.users(id) on delete restrict | hu42_solicitudes_devolucion_y_penalizacion |
| `monto_pagado` | numeric | NO | — | check (monto_pagado > 0) | hu42_solicitudes_devolucion_y_penalizacion |
| `es_cancelacion_tardia` | boolean | NO | false | — | hu42_solicitudes_devolucion_y_penalizacion |
| `porcentaje_penalizacion` | numeric(5,2) | NO | — | check (porcentaje_penalizacion >= 0.00 and porcentaje_penalizacion <= 100.00) | hu42_solicitudes_devolucion_y_penalizacion |
| `monto_penalizacion` | numeric | NO | 0.00 | check (monto_penalizacion >= 0.00) | hu42_solicitudes_devolucion_y_penalizacion |
| `monto_a_devolver` | numeric | NO | — | check (monto_a_devolver >= 0.00) | hu42_solicitudes_devolucion_y_penalizacion |
| `motivo_cancelacion` | text | sí | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `titular_nombre` | varchar(150) | NO | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `tipo_documento` | varchar(10) | NO | — | check (tipo_documento in ('CC', 'CE', 'NIT', 'PP', 'PEP')) | hu42_solicitudes_devolucion_y_penalizacion |
| `numero_documento` | varchar(30) | NO | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `banco` | varchar(80) | NO | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `tipo_cuenta` | varchar(40) | NO | — | check (tipo_cuenta in ('Ahorros', 'Corriente', 'Deposito_Bajo_Monto')) | hu42_solicitudes_devolucion_y_penalizacion |
| `numero_cuenta_enc` | text | NO | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `numero_cuenta_mascara` | varchar(10) | NO | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `correo_notificacion` | varchar(120) | NO | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `estado` | varchar(30) | NO | 'pendiente' | check (estado in ('pendiente', 'en_proceso', 'reembolsado', 'rechazado')) | hu42_solicitudes_devolucion_y_penalizacion |
| `motivo_rechazo` | text | sí | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `referencia_transferencia` | varchar(100) | sí | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `comprobante_url` | text | sí | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `gestionado_por` | uuid | sí | — | references auth.users(id) | hu42_solicitudes_devolucion_y_penalizacion |
| `gestionado_at` | timestamptz | sí | — | — | hu42_solicitudes_devolucion_y_penalizacion |
| `created_at` | timestamptz | NO | now() | — | hu42_solicitudes_devolucion_y_penalizacion |
| `updated_at` | timestamptz | NO | now() | — | hu42_solicitudes_devolucion_y_penalizacion |

**Claves foráneas:** `servicio_id` → `servicios(id)` on delete restrict; `cliente_id` → `clientes(id)` on delete restrict; `usuario_id` → `auth.users(id)` on delete restrict; `gestionado_por` → `auth.users(id)`.

**Índices:**

- `idx_solicitudes_dev_estado` (estado) (hu42_solicitudes_devolucion_y_penalizacion)
- `idx_solicitudes_dev_cliente` (cliente_id) (hu42_solicitudes_devolucion_y_penalizacion)
- `idx_solicitudes_dev_servicio` (servicio_id) (hu42_solicitudes_devolucion_y_penalizacion)
- `idx_solicitudes_dev_created` (created_at desc) (hu42_solicitudes_devolucion_y_penalizacion)

**RLS:** habilitado por migración (solicitudes_devolucion).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| solicitudes_devolucion_select_cliente | SELECT | public | ( auth.uid() is not null and auth.uid() = usuario_id ) | — |
| solicitudes_devolucion_admin_all | ALL | public | ( coalesce(public.es_admin(), false) ) | — |


### `solicitudes_eliminacion`

**Creada en:** `hu33_a_cuenta`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu33_a_cuenta |
| `tipo` | text | NO | — | check (tipo in ('eliminacion','revocacion','reactivacion')) | hu33_a_cuenta |
| `canal` | text | NO | — | check (canal in ('app','web')) | hu33_a_cuenta |
| `estado` | text | NO | — | check (estado in ('en_proceso','completada','fallida','rechazada')) | hu33_a_cuenta |
| `rol` | text | sí | — | check (rol in ('cliente','conductor')) | hu33_a_cuenta |
| `user_id` | uuid | sí | — | — | hu33_a_cuenta |
| `codigo_rechazo` | text | sí | — | — | hu33_a_cuenta |
| `paso_fallido` | text | sí | — | — | hu33_a_cuenta |
| `version_documento` | varchar(20) | sí | — | — | hu33_a_cuenta |
| `solicitada_at` | timestamptz | NO | now() | — | hu33_a_cuenta |
| `atendida_at` | timestamptz | sí | — | — | hu33_a_cuenta |
| `didit_pendiente` | boolean | NO | false | — | hu33_a_cuenta |
| `didit_sesiones_pendientes` | text[] | NO | '{}' | — | hu33_a_cuenta |
| `didit_sesiones_confirmadas` | text[] | NO | '{}' | — | hu33_a_cuenta |
| `didit_intentos` | integer | NO | 0 | — | hu33_a_cuenta |
| `didit_ultimo_error` | text | sí | — | — | hu33_a_cuenta |
| `didit_confirmado_at` | timestamptz | sí | — | — | hu33_a_cuenta |
| `didit_requiere_atencion` | boolean | NO | false | — | hu33_a_cuenta |

**Restricciones de tabla:**

- `constraint solicitudes_eliminacion_sin_uuid_al_cerrar check (tipo <> 'eliminacion' or estado not in ('completada','rechazada') or user_id is null)` (hu33_a_cuenta)

**Índices:**

- `solicitudes_una_en_curso` (UNIQUE) (user_id, tipo) where user_id is not null and estado in ('en_proceso','fallida') (hu33_a_cuenta)
- `solicitudes_didit_pendiente` (solicitada_at) where didit_pendiente (hu33_a_cuenta)

**RLS:** habilitado por migración (solicitudes_eliminacion).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| solicitudes_admin_lee | SELECT | authenticated | ((select public.es_admin())) | — |


### `tipos_lavado`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `lavadero_id` | uuid | sí | — | references public.lavaderos(id) on delete cascade | hu37_catalogo_lavaderos |
| `duracion_minutos` | integer | NO | 45 | — | hu37_catalogo_lavaderos |

**Claves foráneas:** `lavadero_id` → `lavaderos(id)` on delete cascade.

**RLS:** habilitado por migración (tipos_lavado).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| tipos_lavado_select | SELECT | public | ( activo = true or ( auth.uid() is not null and exists ( select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuar… | — |
| tipos_lavado_insert_propietario | INSERT | authenticated | — | ( lavadero_id is not null and ( exists ( select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuario_id = auth.uid… |
| tipos_lavado_update_propietario | UPDATE | authenticated | ( exists ( select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuario_id = auth.uid() ) or (select coalesce(publi… | ( exists ( select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuario_id = auth.uid() ) or (select coalesce(publi… |
| tipos_lavado_delete_propietario | DELETE | authenticated | ( exists ( select 1 from public.lavaderos l where l.id = tipos_lavado.lavadero_id and l.usuario_id = auth.uid() ) or (select coalesce(publi… | — |


### `transiciones_estado`

**Creada en:** `hu09_b_transicion`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `origen` | estado_servicio | NO | — | — | hu09_b_transicion |
| `destino` | estado_servicio | NO | — | — | hu09_b_transicion |
| `rol` | text | NO | — | check (rol in ('conductor', 'admin', 'sistema')) | hu09_b_transicion |
| `requiere_motivo` | boolean | NO | — | — | hu09_b_transicion |

**Restricciones de tabla:**

- `primary key (origen, destino, rol)` (hu09_b_transicion)
- `check (origen <> destino)` (hu09_b_transicion)

**RLS:** habilitado por migración (transiciones_estado).


### `ubicaciones_conductor`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `servicio_id` | (base) | sí | — | drop not null | hu11_realtime_y_ubicaciones |

**Índices:**

- `idx_ubicaciones_conductor_reciente` (conductor_id, created_at desc) (hum3_mapa_conductores_realtime)

**RLS:** habilitado en la base (por confirmar; las migraciones no lo activan).


### `vehiculos`

**Creada en:** `hu03_vehiculos`.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `id` | uuid | NO | gen_random_uuid() | primary key | hu03_vehiculos |
| `user_id` | uuid | NO | — | references auth.users(id) on delete cascade | hu03_vehiculos |
| `placa` | varchar(7) | NO | — | — | hu03_vehiculos |
| `numero_motor` | varchar(50) | sí | — | — | hu03_vehiculos |
| `chasis` | varchar(50) | sí | — | — | hu03_vehiculos |
| `vin` | varchar(17) | sí | — | — | hu03_vehiculos |
| `licencia_transito` | varchar(30) | sí | — | — | hu03_vehiculos |
| `cedula_propietario` | varchar(20) | sí | — | — | hu03_vehiculos |
| `marca` | varchar(60) | sí | — | — | hu03_vehiculos |
| `linea` | varchar(80) | sí | — | — | hu03_vehiculos |
| `modelo` | integer | sí | — | — | hu03_vehiculos |
| `cilindraje` | varchar(20) | sí | — | — | hu03_vehiculos |
| `color` | varchar(40) | sí | — | — | hu03_vehiculos |
| `clase_vehiculo` | varchar(40) | sí | — | — | hu03_vehiculos |
| `tipo_carroceria` | varchar(40) | sí | — | — | hu03_vehiculos |
| `combustible` | varchar(30) | sí | — | — | hu03_vehiculos |
| `servicio` | varchar(30) | sí | — | — | hu03_vehiculos |
| `capacidad_carga` | varchar(20) | sí | — | — | hu03_vehiculos |
| `numero_ejes` | integer | sí | — | — | hu03_vehiculos |
| `propietario_nombres` | varchar(120) | sí | — | — | hu03_vehiculos |
| `fecha_expedicion` | varchar(20) | sí | — | — | hu03_vehiculos |
| `fecha_matricula` | varchar(20) | sí | — | — | hu03_vehiculos |
| `autoridad_transito` | varchar(120) | sí | — | — | hu03_vehiculos |
| `created_at` | timestamptz | NO | now() | — | hu03_vehiculos |
| `updated_at` | timestamptz | NO | now() | — | hu03_vehiculos |
| `soat_info` | jsonb | sí | null | — | update_vehiculos_runt_soat_rtm |
| `rtm_info` | jsonb | sí | null | — | update_vehiculos_runt_soat_rtm |

**Restricciones de tabla:**

- `constraint vehiculos_placa_formato check ( upper(placa) ~ '^[A-Z]{3}[0-9]{3}$' or upper(placa) ~ '^[A-Z]{3}[0-9]{2}[A-Z]$' )` (hu03_vehiculos)
- `constraint vehiculos_vin_formato check ( vin is null or upper(vin) ~ '^[A-HJ-NPR-Z0-9]{17}$' )` (hu03_vehiculos)
- `constraint vehiculos_modelo_rango check ( modelo is null or (modelo >= 1900 and modelo <= extract(year from now()) + 2) )` (hu03_vehiculos)

**Claves foráneas:** `user_id` → `auth.users(id)` on delete cascade.

**Índices:**

- `vehiculos_placa_unique` (UNIQUE) (upper(placa)) (hu03_vehiculos)
- `vehiculos_user_id_idx` (user_id) (hu03_vehiculos)
- `vehiculos_cedula_propietario_idx` (cedula_propietario) (hu03_vehiculos)

**RLS:** habilitado por migración (vehiculos).

**Políticas:**

| Política | Comando | Rol | USING | WITH CHECK |
|---|---|---|---|---|
| vehiculos_select | SELECT | authenticated | (user_id = auth.uid()) | — |
| vehiculos_insert | INSERT | authenticated | — | (user_id = auth.uid()) |
| vehiculos_update | UPDATE | authenticated | (user_id = auth.uid()) | (user_id = auth.uid()) |
| vehiculos_delete | DELETE | authenticated | (user_id = auth.uid()) | — |
| cliente_ve_sus_vehiculos | SELECT | authenticated | (cliente_id = (select public.mi_cliente_id())) | — |


### `verificaciones_rostro`

**Origen:** la tabla NO se crea en `supabase/migrations` (esquema base fuera del repositorio). Solo se listan las columnas y restricciones que las migraciones añaden o modifican; el resto de columnas es **(por confirmar)** contra la base real.

| Columna | Tipo | Nulo | Default | Restricciones | Migración |
|---|---|---|---|---|---|
| `didit_session_id` | text | sí | — | — | hu32_politicas |
| `fotos_eliminadas_at` | timestamptz | sí | — | — | hu32_politicas |
| `borrado_didit_at` | timestamptz | sí | — | — | hu32_politicas |
| `borrado_error` | text | sí | — | — | hu32_politicas |

**Índices:**

- `verificaciones_rostro_retencion` (created_at) where fotos_eliminadas_at is null (hu32_politicas)

**RLS:** habilitado en la base (por confirmar; las migraciones no lo activan).



## 5. Funciones (103) 

Estado final tras aplicar las migraciones en orden. Las marcadas SECURITY DEFINER se ejecutan con los permisos del dueño: son el punto de entrada de las reglas críticas (cambio de estado, cancelación, anonimización, pagos, reportes).


| Función | Argumentos | Devuelve | Seguridad | Lenguaje | Última migración |
|---|---|---|---|---|---|
| `anonimizar_cuenta` | p_user_id uuid, p_solicitud_id uuid | jsonb | SECURITY DEFINER | plpgsql | hu19_c_anonimizar |
| `anular_pago_servicio_cancelado_hu21` | — | trigger | SECURITY DEFINER | plpgsql | hu21_estado_pago_megapagos |
| `bloqueo_cuenta` | p_user_id uuid | text | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `cambiar_estado_servicio` | p_servicio_id uuid, p_estado_esperado estado_servicio, p_estado_destino estado_servicio, p_actor uuid, p_rol text, p_mo… | jsonb | SECURITY DEFINER | plpgsql | hu19_e_candado_es426 |
| `cancelacion_evaluar` | p_estado estado_servicio, p_conductor uuid, p_recogida timestamptz, p_ahora timestamptz | jsonb | invoker | plpgsql | hu29_b_cancelacion |
| `cancelar_servicio_cliente` | p_servicio_id uuid, p_user_id uuid, p_cotizo boolean default false, p_aplica_visto boolean default null, p_monto_visto … | jsonb | SECURITY DEFINER | plpgsql | hu29_b_cancelacion |
| `cerrar_eliminacion` | p_user_id uuid, p_solicitud_id uuid | void | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `conductores_cercanos` | p_lat float8, p_lon float8, p_limite int default 5 | table(conductor_id uuid, distancia_m float8) | SECURITY DEFINER | sql | hu08_conductores_cercanos |
| `conductores_telefono_anonimo` | — | trigger | invoker | plpgsql | telefono_conductores |
| `confirmar_sesion_didit` | p_solicitud_id uuid, p_sesion text | void | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `cotizar_cancelacion_servicio` | p_servicio_id uuid, p_user_id uuid | jsonb | SECURITY DEFINER | plpgsql | hu29_b_cancelacion |
| `fallo_didit` | p_solicitud_id uuid, p_codigo text | void | SECURITY DEFINER | sql | hu33_a_cuenta |
| `fk_que_bloquean_auth` | — | text[] | SECURITY DEFINER | sql | hu33_a_cuenta |
| `generar_radicado_devolucion` | — | text | SECURITY DEFINER | plpgsql | hu42_solicitudes_devolucion_y_penalizacion |
| `hu13_bloquear_truncate` | — | trigger | invoker | plpgsql | hu13_b_candados |
| `hu13_cerrar_inspeccion` | p_inspeccion_id uuid, p_actor uuid, p_obligatorios text[], p_version integer | jsonb | invoker | plpgsql | hu13_b_candados |
| `hu13_foto_antes_delete` | — | trigger | invoker | plpgsql | hu13_b_candados |
| `hu13_foto_antes_insert` | — | trigger | invoker | plpgsql | hu13_b_candados |
| `hu13_foto_antes_update` | — | trigger | invoker | plpgsql | hu13_b_candados |
| `hu13_inspeccion_antes_delete` | — | trigger | invoker | plpgsql | hu13_b_candados |
| `hu13_inspeccion_antes_insert` | — | trigger | invoker | plpgsql | hu13_b_candados |
| `hu13_inspeccion_antes_update` | — | trigger | invoker | plpgsql | hu13_b_candados |
| `hu13_registrar_toma` | p_inspeccion_id uuid, p_angulo text, p_clave_toma uuid, p_ruta text, p_metricas jsonb, p_aceptable boolean, p_problemas… | jsonb | invoker | plpgsql | hu13_b_candados |
| `hu15_agregar_hallazgos_ia` | p_reporte_id uuid, p_hallazgos jsonb, p_llamadas integer, p_tokens integer, p_lotes integer | jsonb | SECURITY DEFINER | plpgsql | hu15_b_candados_y_funciones |
| `hu15_ajustar_reporte` | p_reporte_id uuid, p_usuario uuid | jsonb | SECURITY DEFINER | plpgsql | hu15_b_candados_y_funciones |
| `hu15_bloquear_truncate` | — | trigger | invoker | plpgsql | hu15_b_candados_y_funciones |
| `hu15_crear_reporte` | p_inspeccion_id uuid, p_ia_activa boolean | jsonb | SECURITY DEFINER | plpgsql | hu15_b_candados_y_funciones |
| `hu15_enviar_reporte` | p_reporte_id uuid, p_usuario uuid | jsonb | SECURITY DEFINER | plpgsql | hu15_b_candados_y_funciones |
| `hu15_hallazgo_antes_delete` | — | trigger | invoker | plpgsql | hu15_b_candados_y_funciones |
| `hu15_hallazgo_antes_insert` | — | trigger | invoker | plpgsql | hu15_b_candados_y_funciones |
| `hu15_hallazgo_antes_update` | — | trigger | invoker | plpgsql | hu15_b_candados_y_funciones |
| `hu15_notificacion_antes_update` | — | trigger | invoker | plpgsql | hu15_e_notificaciones |
| `hu15_notificacion_bloquear_truncate` | — | trigger | invoker | plpgsql | hu15_e_notificaciones |
| `hu15_reclamar_reporte` | p_reporte_id uuid, p_max_intentos integer, p_lease_segundos integer | jsonb | SECURITY DEFINER | plpgsql | hu15_b_candados_y_funciones |
| `hu15_reporte_antes_delete` | — | trigger | invoker | plpgsql | hu15_b_candados_y_funciones |
| `hu15_reporte_antes_insert` | — | trigger | invoker | plpgsql | hu15_b_candados_y_funciones |
| `hu15_reporte_antes_update` | — | trigger | invoker | plpgsql | hu15_b_candados_y_funciones |
| `hu15_responder_reporte` | p_reporte_id uuid, p_usuario uuid, p_aceptar boolean, p_comentario text, p_marcas jsonb, p_agregados jsonb, p_max_ronda… | jsonb | SECURITY DEFINER | plpgsql | hu15_b_candados_y_funciones |
| `hu15_terminar_analisis` | p_reporte_id uuid, p_proveedor text, p_modelo text, p_version_prompt text, p_hash text, p_motivo_manual text, p_parcial… | jsonb | SECURITY DEFINER | plpgsql | hu15_b_candados_y_funciones |
| `hu18_bloquear_truncate` | — | trigger | invoker | plpgsql | hu18_a_excepciones |
| `hu18_cerrar_inspeccion_final` | p_inspeccion_id uuid, p_actor uuid, p_obligatorios text[], p_opcionales text[], p_version integer, p_max_activas integer | jsonb | SECURITY DEFINER | plpgsql | hu18_b_funciones |
| `hu18_comparativo_final` | p_servicio_id uuid, p_angulos text[] | table (servicio_id uuid, angulo text, foto_inicial_id uuid,… | SECURITY DEFINER | sql | hu18_b_funciones |
| `hu18_excepcion_antes_delete` | — | trigger | invoker | plpgsql | hu18_a_excepciones |
| `hu18_excepcion_antes_insert` | — | trigger | invoker | plpgsql | hu18_a_excepciones |
| `hu18_excepcion_antes_update` | — | trigger | invoker | plpgsql | hu18_a_excepciones |
| `hu18_inspeccion_final_antes_update` | — | trigger | invoker | plpgsql | hu18_a_excepciones |
| `hu18_registrar_excepcion` | p_inspeccion_id uuid, p_angulo text, p_motivo text, p_actor uuid, p_obligatorios text[], p_opcionales text[], p_max_act… | jsonb | SECURITY DEFINER | plpgsql | hu18_b_funciones |
| `hu18_retirar_excepcion` | p_inspeccion_id uuid, p_excepcion_id uuid, p_actor uuid | jsonb | SECURITY DEFINER | plpgsql | hu18_b_funciones |
| `hu19_agregar_diferencia` | p_reporte_id uuid, p_angulo text, p_usuario uuid, p_tipo text, p_hallazgo_inicial_id uuid, p_comentario text | jsonb | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_angulo_antes_delete` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_angulo_antes_insert` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_angulo_antes_update` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_auditar_diferencia` | p_diferencia_id uuid, p_usuario uuid, p_accion text, p_tipo_final text, p_hallazgo_inicial_id uuid, p_comentario text | jsonb | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_bloquear_truncate` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_columnas_cambiadas` | p_old jsonb, p_new jsonb | text[] | invoker | sql | hu19_a_tablas |
| `hu19_confirmar_reporte` | p_reporte_id uuid, p_usuario uuid | jsonb | SECURITY DEFINER | plpgsql | hu19_b2_porcentaje |
| `hu19_crear_reporte` | p_servicio_id uuid, p_angulos text[], p_ia_activa boolean | jsonb | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_diferencia_antes_delete` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_diferencia_antes_insert` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_diferencia_antes_update` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_es_conductor_del` | p_servicio_id uuid, p_usuario uuid | boolean | SECURITY DEFINER | sql | hu19_b_funciones |
| `hu19_fallar_angulo` | p_reporte_id uuid, p_angulo text, p_llamadas integer, p_tokens integer | void | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_hallazgo_enlazable` | p_reporte_id uuid, p_angulo text, p_hallazgo_id uuid | boolean | SECURITY DEFINER | sql | hu19_b_funciones |
| `hu19_liberar_reclamo` | p_reporte_id uuid | void | SECURITY DEFINER | sql | hu19_b_funciones |
| `hu19_marcar_angulo` | p_reporte_id uuid, p_angulo text, p_usuario uuid, p_marca text | jsonb | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_marcar_angulos_sin_diferencias` | p_reporte_id uuid, p_usuario uuid | jsonb | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_metricas_servicio` | p_servicio_id uuid | jsonb | SECURITY DEFINER | sql | hu19_d_validacion_y_cobro |
| `hu19_pares_reporte` | p_reporte_id uuid | table (angulo text, foto_inicial_id uuid, foto_final_id uui… | SECURITY DEFINER | sql | hu19_b_funciones |
| `hu19_pendientes_de_creacion` | p_limite integer | table (servicio_id uuid, cliente_id uuid) | SECURITY DEFINER | sql | hu19_b_funciones |
| `hu19_porcentaje` | p_comparables integer, p_con_cambios integer | numeric | invoker | sql | hu19_b2_porcentaje |
| `hu19_recalcular_marca` | p_angulo_id uuid, p_usuario uuid | text | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_reclamar_reporte` | p_reporte_id uuid, p_max_intentos integer, p_lease_segundos integer | jsonb | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_registrar_angulo` | p_reporte_id uuid, p_angulo text, p_diferencias jsonb, p_llamadas integer, p_tokens integer, p_hash text | jsonb | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_reporte_antes_delete` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_reporte_antes_insert` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_reporte_antes_update` | — | trigger | invoker | plpgsql | hu19_a_tablas |
| `hu19_resolver_desacuerdo` | p_reporte_id uuid, p_admin uuid, p_motivo text | jsonb | SECURITY DEFINER | plpgsql | hu19_d_validacion_y_cobro |
| `hu19_responder_reporte` | p_reporte_id uuid, p_usuario uuid, p_decision text, p_comentario text, p_marcas jsonb | jsonb | SECURITY DEFINER | plpgsql | hu19_d_validacion_y_cobro |
| `hu19_senal_cobro` | p_servicio_id uuid | table ( servicio_id uuid, reporte_estado text, reporte_resu… | SECURITY DEFINER | sql | hu19_d_validacion_y_cobro |
| `hu19_sugerir_preexistentes` | p_reporte_id uuid | table (angulo text, hallazgo_id uuid, tipo text, no_coincid… | SECURITY DEFINER | sql | hu19_b_funciones |
| `hu19_sumar_consumo` | p_reporte_id uuid, p_llamadas integer, p_tokens integer | void | SECURITY DEFINER | plpgsql | hu19_b_funciones |
| `hu19_terminar_analisis` | p_reporte_id uuid, p_proveedor text, p_modelo text, p_version_prompt text, p_motivo_manual text | jsonb | SECURITY DEFINER | plpgsql | hu19_b2_porcentaje |
| `iniciar_eliminacion` | p_user_id uuid, p_rol text, p_canal text | jsonb | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `obtener_conductores_disponibles_mapa` | — | table ( conductor_id uuid, nombre text, apellido text, tele… | SECURITY DEFINER | sql | hum3_mapa_conductores_realtime |
| `proteger_alta_servicio` | — | trigger | invoker | plpgsql | hu09_c_candado |
| `proteger_campos_servicio` | — | trigger | invoker | plpgsql | hu09_c_candado |
| `proteger_estado_pago_servicio` | — | trigger | invoker | plpgsql | hu21_estado_pago_megapagos |
| `proteger_estado_verificacion_bancaria` | — | trigger | SECURITY DEFINER | plpgsql | hu40_datos_bancarios |
| `proteger_monto_cobro` | — | trigger | invoker | plpgsql | hu29_a_parametros_y_monto |
| `purgar_cuentas_eliminadas` | p_dias integer default 8 | integer | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `reactivar_cuenta` | p_user_id uuid | jsonb | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `registrar_cambio_estado` | — | trigger | SECURITY DEFINER | plpgsql | hu09_a_historial |
| `registrar_intento_pago_hu21` | p_servicio_id uuid, p_monto numeric, p_metodo text, p_referencia text, p_id_request text, p_idempotency_key uuid, p_tra… | uuid | SECURITY DEFINER | plpgsql | hu21_estado_pago_megapagos |
| `registrar_reaceptacion` | p_user_id uuid, p_version text | jsonb | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `registrar_sesiones_didit` | p_solicitud_id uuid, p_user_id uuid, p_incluye_licencia boolean | void | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `revocar_biometria` | p_user_id uuid, p_rol text, p_canal text | jsonb | SECURITY DEFINER | plpgsql | hu33_a_cuenta |
| `sanitizar_mensaje_telefono` | — | trigger | SECURITY DEFINER | plpgsql | hu23_chat_mensajes |
| `servicios_notas_anonimo` | — | trigger | invoker | plpgsql | hum4_notas_servicio |
| `sesiones_didit_de` | p_user_id uuid, p_incluye_licencia boolean | text[] | SECURITY DEFINER | sql | hu33_a_cuenta |
| `set_updated_at` | — | trigger | invoker | plpgsql | hu03_vehiculos |
| `sincronizar_intento_pago_hu21` | p_intento_id uuid, p_estado text, p_payload jsonb | text | SECURITY DEFINER | plpgsql | hu21_alerta_doble_cobro |
| `validar_candado_bancario_conductor` | — | trigger | SECURITY DEFINER | plpgsql | hu40_datos_bancarios |
| `validar_candado_bancario_lavadero` | — | trigger | SECURITY DEFINER | plpgsql | hu24_datos_bancarios_lavadero |

## 6. Buckets de Storage

Creados con `insert into storage.buckets … on conflict (id) do update` (idempotente). Límites y tipos tal como los fija la migración.

| Bucket | Visibilidad | Límite por archivo | Tipos permitidos | Migración | Políticas sobre `storage.objects` (en migraciones) |
|---|---|---|---|---|---|
| `inspecciones-fotos` | privado | 5 MiB (5 242 880 B) | `image/jpeg` | `hu13_d_bucket_privado` | Ninguna política visible: se accede con URL firmada generada por el backend (service role) **(por confirmar)** |
| `evidencias_lavado` | privado | 50 MiB (52 428 800 B) | `image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/quicktime` | `hu16_evidencias_lavado_storage` | `conductor_sube_evidencias_lavado` (INSERT), `conductor_lee_evidencias_lavado` (SELECT), ambas para `authenticated` y carpeta `servicios/…` con comprobación de que el servicio es del conductor |
| `lavaderos-fotos` | **público** | 10 MiB (10 485 760 B) | `image/jpeg`, `image/png`, `image/webp` | `hu20_registro_lavadero` | `lavaderos_fotos_select_publica` (SELECT, `public`); INSERT/UPDATE/DELETE para `authenticated` (carpetas `locales/…`) en `hu24_gestion_lavaderos` |
| `certificaciones-bancarias` | privado | 5 MiB | `application/pdf`, `image/jpeg`, `image/png` | `hu40_datos_bancarios` | `certificaciones_storage_select_propio` (SELECT: la carpeta es el `auth.uid()` del dueño o un admin) |
| `perfiles-fotos` | privado | 2 MiB (2 097 152 B) | `image/jpeg` | `hu44_b_bucket_perfiles` | Ninguna visible **(por confirmar)**; el backend usa URL firmada (módulo `perfil-foto`) |

**Bucket usado por el código que NO está en las migraciones:** `identidad` (constante `BUCKET_IDENTIDAD`, fotos de cédula y rostro que Didit/retención borran a los 30 días, HU32). Su visibilidad y límites son **(por confirmar)**: hay que crearlo y revisarlo a mano en el panel de Supabase; otro motivo por el que la base no se reconstruye solo con el repositorio.

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Conteo de migraciones, prefijos duplicados, encabezado «NO EJECUTADA» | Leído en el código: nombres de archivo y primeras líneas de cada archivo en `supabase/migrations` (analizador propio de solo lectura) |
| Tablas, columnas, restricciones, índices, políticas, triggers, funciones | Leído en el código: `supabase/migrations/*.sql` en orden alfabético, con un analizador propio de solo lectura (no ejecuta SQL). Se aplican `ADD COLUMN`, `DROP COLUMN`, `ALTER COLUMN`, `DROP POLICY/TRIGGER/FUNCTION/INDEX`. No se resuelven efectos dinámicos (SQL generado dentro de `DO $$ … $$` o `EXECUTE format(...)`), por eso hay elementos que pueden faltar o sobrar **(por confirmar)** frente a la base real |
| Claves foráneas y diagramas ER | Leído en el código: cláusulas `references` y `foreign key` de las migraciones. Se retiró a mano la FK `lavaderos.usuario_id → auth.users` porque `hu33_c_quitar_fk_lavaderos` la elimina dinámicamente. Las FK de las tablas base (p. ej. `servicios.cliente_id`) no aparecen porque su `CREATE TABLE` no está en el repositorio |
| Buckets | Leído en el código: `insert into storage.buckets`, `create policy … on storage.objects` y las llamadas `storage.from(…)` del backend (se encontró `identidad` sin migración) |
| Estado real de la base, RLS efectivo, datos | **No ejecutado**: no se consultó la base |
