# HU06 — Solicitud del servicio: diagnóstico (Fase 0)

Solo lectura: no se cambió código de la aplicación ni la base de datos. Fecha: 2026-10-04.

> Los hallazgos de la base (§4) están verificados con los JSON de las consultas de §4.1 y §4.3 (2026-10-04). Queda una decisión abierta sobre el efecto de la llave foránea en el borrado de vehículos de HU03 (P-13, §4.3).

## 1. Estado de la rama

| Verificación | Resultado |
|---|---|
| HU05: tareas | **25/25 hechas** (T01 a T25; incluye T15 README, T16 revisión final, T17 a T22 y T24/T25 ajustes de interfaz, y T23 diagnóstico del catálogo) |
| `feature/HU05-tipo-lavado` en `origin` | Sí, sincronizada (`6fb4762`, 0 adelante / 0 atrás) |
| Árbol de trabajo | Limpio salvo `.gitignore`, `.agents/` y `skills-lock.json` (no se tocan) |
| ¿HU05 ya está en `develop`? | **No.** `develop` no tiene ninguno de sus 32 commits, y ella no se ha quedado atrás de `develop` (0 commits) |
| Rama HU06 | `feature/HU06-solicitud-servicio`, creada desde `6fb4762` y subida a `origin` |

**Commit de partida:** `6fb4762` («docs(HU05): cierre de tareas y resultados de la revisión final»). El historial de la HU05 y el commit `987c174` de Santiago quedan debajo de la rama.

**Cómo se mantiene al día:** si la HU05 cambia después, se trae con `git merge origin/feature/HU05-tipo-lavado` dentro de la rama HU06 (nunca `rebase`, para no reescribir historial ya subido). **La HU06 no debe unirse a `develop` antes que la HU05**: primero el PR de la HU05 y después el de la HU06 (cuyo diff contra `develop` entonces solo mostrará lo propio). Si el PR de la HU05 se uniera con *squash*, habría que traer ese commit a la rama HU06 con un merge de `develop` y resolver duplicados; el repositorio usa merge commits (`Merge pull request #11…`), así que no debería pasar.

## 2. Qué se reutiliza de la HU05

| Pieza | Dónde | Uso en la HU06 |
|---|---|---|
| Selección `{ tipoLavadoId, vehiculoId, resumen }` | `features/servicios/application/SeleccionLavadoContext.tsx` (`useSeleccionLavado`) | Entrada de la HU06; «Continuar» deja de mostrar «próximamente» y pasa al paso siguiente |
| Pantalla `reservar-lavado` | `app/(app)/reservar-lavado.tsx` | Su «Continuar» navega a la pantalla nueva |
| Encabezado `FondoLavado` con `encabezadoFijo` y `onVolver` | `core/ui/FondoLavado.tsx` | Pantallas nuevas con el mismo encabezado, safe area y flecha |
| Escala `tipografia` | `core/ui/tema.ts` | Todo texto nuevo |
| `formatearCop`, `esPrecioValido`, `tipoSeleccionable`, `etiquetaVehiculo` | `features/servicios/domain/` | Resumen de confirmación (nunca «NaN») |
| `Aviso`, `Boton`, `CampoTexto` | `core/ui/` | Formularios y mensajes |
| Módulo `servicios` (Clean Architecture con puertos) | `backend/src/servicios/` | Aquí va el caso de uso de crear servicio; ya declara `ListarVehiculosUseCase` y `VehiculosRepositorio` de HU03 |
| `crearApp(…, sobrescribir)` y los e2e de servicios | `backend/test/` | Pruebas e2e de la HU06 |
| `probar-rls-hu05.mjs` | `backend/scripts/` | Base para extender `test:rls` |
| `identidadVerificada` en la sesión | `AuthUser` / `GET /me` | La app y el backend exigen identidad verificada |
| Contrato de HU28 y guard `@RequiereAceptacion` | `backend/src/legal/` | Gancho para HU28 (ver §6) |

Pendientes que la HU05 dejó para la HU06 (README de la HU05): exigir `identidadVerificada`, crear el servicio, verificar vehículo propio y tipo activo, probar el 400 por campo extra, INSERT en `servicios` (decidido: solo por backend) y la lectura del conductor sobre vehículos (**no** es de esta HU: el conductor aún no ve nada, ver §7).

Observaciones del código que afectan a la HU06:

- **`AuthUser` solo trae `id`, `email` y `role`** (más los datos de perfil que agrega `usuarioDeSesion`); para saber si el cliente tiene identidad verificada el backend debe leerla de `clientes.rostro_verificado`, no de `user_metadata` (editable por la persona). No hay hoy un método reutilizable que devuelva el cliente (id + verificado) a partir del `userId`: `ListarVehiculosUseCase` lo resuelve por dentro. Se necesitará un puerto pequeño.
- **`mi_cliente_id()` usa `auth.uid()`**: con la llave de servicio es nulo. El backend debe resolver `clientes.id` por `user_id` (como HU03), no con esa función.
- **`RequiereAceptacionGuard` tiene un mensaje solo para `biometria`**; para `servicio` caería en el genérico «Debes aceptar este documento para continuar». La HU28 puede agregar el suyo (una línea en `MENSAJES`).
- **El `ValidationPipe` global** ya devuelve `El campo "…" no está permitido` y `transform: true`; el filtro global oculta detalles de errores inesperados.
- **`app.json`/librerías:** no hay `expo-location`, ni selector de fecha, ni manejo de fechas instalados (`frontend/package.json`).

## 3. Lo que dicen los documentos de `legal/`

Texto verificado en `legal/politica-tratamiento-datos.md`, `terminos-clientes.md` y `politica-servicio-cancelacion.md`:

- **Datos del servicio (§4):** «direcciones y coordenadas de recogida y entrega, indicaciones de acceso, fechas y horas, estados» (clientes y conductores). Finalidad (§6): «Programar, prestar y dar seguimiento al servicio». Está previsto guardar **coordenadas de recogida y entrega**, así que guardarlas no exige cambiar los textos.
- **Ubicación en tiempo real:** solo la del **conductor durante el servicio** («Ubicación GPS en tiempo real durante el servicio»: columna de conductores). **No hay ninguna ubicación continua del cliente.** Por tanto la app del cliente **no debe seguir su ubicación**.
- **Quién ve la dirección (§9):** «el conductor ve tu nombre, dirección y vehículo». La dirección del cliente se comparte con el conductor del servicio.
- **Encargados autorizados (§9):** solo **Supabase, Didit, Google (inicio de sesión), Mercado Pago** y el proveedor de antecedentes. **No hay ningún proveedor de mapas ni de geocodificación.** Enviar el texto de la dirección a un servicio de mapas sería una transmisión a un encargado no declarado → **exigiría cambiar los textos legales** (agregar el encargado y la transmisión internacional) antes de publicar.
- **Plazos y reglas que ya fijan el negocio:** la política de cancelación usa **2 horas** de anticipación (con ≥ 2 h no se cobra desplazamiento) y toma como referencia «la hora de recogida que elegiste al solicitar». El texto de entrega: «el conductor te devuelve el vehículo en la dirección acordada» y el cliente debe «estar disponible… en la hora y dirección de recogida y de entrega», lo que respalda **entrega = recogida** como supuesto provisional. Siguen abiertos con `[DEFINIR]` / `[REVISIÓN LEGAL]`: qué pasa si el cliente no está en la recogida y el retracto de servicios agendados (RL-9).
- La retención de «Servicios» tiene plazo `[PLAZO]` pendiente; la dirección es dato personal y no debe ir a registros del servidor (RNF de la HU06).

## 4. Hallazgos de la base

### 4.1 Consulta de solo lectura (un único JSON)

Pégala en el SQL Editor de Supabase y envíame el resultado completo. Solo lee catálogos del sistema y cuenta filas (no devuelve datos de personas):

```sql
select jsonb_pretty(jsonb_build_object(
  'zona_horaria_bd', current_setting('TimeZone'),
  'columnas', (
    select jsonb_agg(jsonb_build_object(
      'tabla', table_name, 'n', ordinal_position, 'columna', column_name, 'tipo', data_type,
      'udt', udt_name, 'largo', character_maximum_length, 'nulo', is_nullable, 'default', column_default
    ) order by table_name, ordinal_position)
    from information_schema.columns
    where table_schema = 'public' and table_name in ('servicios', 'historial_estados')
  ),
  'enums', (
    select jsonb_agg(jsonb_build_object(
      'tipo', t.typname,
      'valores', (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)
    ))
    from pg_type t where t.typtype = 'e' and t.typnamespace = 'public'::regnamespace
  ),
  'restricciones', (
    select jsonb_agg(jsonb_build_object(
      'tabla', c.conrelid::regclass::text, 'nombre', c.conname, 'tipo', c.contype::text,
      'definicion', pg_get_constraintdef(c.oid)
    ) order by c.conrelid::regclass::text, c.conname)
    from pg_constraint c
    where c.conrelid in ('public.servicios'::regclass, 'public.historial_estados'::regclass)
  ),
  'indices', (
    select jsonb_agg(jsonb_build_object('tabla', tablename, 'indice', indexname, 'definicion', indexdef))
    from pg_indexes
    where schemaname = 'public' and tablename in ('servicios', 'historial_estados')
  ),
  'rls', (
    select jsonb_agg(jsonb_build_object('tabla', relname, 'rls', relrowsecurity, 'forzado', relforcerowsecurity))
    from pg_class
    where oid in ('public.servicios'::regclass, 'public.historial_estados'::regclass)
  ),
  'politicas', (
    select jsonb_agg(jsonb_build_object(
      'tabla', tablename, 'politica', policyname, 'cmd', cmd, 'roles', roles,
      'using', qual, 'with_check', with_check
    ))
    from pg_policies
    where schemaname = 'public' and tablename in ('servicios', 'historial_estados')
  ),
  'triggers', (
    select jsonb_agg(jsonb_build_object(
      'tabla', tgrelid::regclass::text, 'nombre', tgname, 'habilitado', tgenabled::text,
      'definicion', pg_get_triggerdef(oid)
    ))
    from pg_trigger
    where not tgisinternal
      and tgrelid in ('public.servicios'::regclass, 'public.historial_estados'::regclass)
  ),
  'funciones', (
    select jsonb_agg(jsonb_build_object(
      'nombre', p.proname, 'security_definer', p.prosecdef, 'config', p.proconfig,
      'codigo', pg_get_functiondef(p.oid)
    ))
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('fijar_precio_servicio', 'registrar_cambio_estado', 'proteger_campos_servicio', 'mi_cliente_id')
  ),
  'permisos', (
    select jsonb_agg(jsonb_build_object('tabla', table_name, 'rol', grantee, 'permiso', privilege_type)
      order by table_name, grantee, privilege_type)
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('servicios', 'historial_estados')
      and grantee in ('anon', 'authenticated', 'service_role')
  ),
  'filas', jsonb_build_object(
    'servicios', (select count(*) from public.servicios),
    'historial_estados', (select count(*) from public.historial_estados)
  )
)) as resultado;
```

Qué responderá (lo que necesito saber): columnas obligatorias de `servicios` e `historial_estados`; si hay columnas de latitud y longitud y si son obligatorias; el tipo de la fecha/hora (`timestamptz`); los estados válidos (CHECK o enum); si `registrar_cambio_estado` usa `auth.uid()` (con la llave de servicio sería nulo y podría fallar o dejar `cambiado_por` vacío); si `proteger_campos_servicio` bloquea `INSERT`/`UPDATE` desde la llave de servicio; las políticas y permisos vigentes; y si ya hay filas.

### 4.2 Resultado (verificado con el JSON de la consulta, 2026-10-04)

#### Tabla `servicios` (22 columnas; RLS activo, no forzado)

| Columna | Tipo | ¿Obligatoria? | Valor por defecto | Quién la llena en la HU06 |
|---|---|---|---|---|
| `id` | uuid | Sí | `gen_random_uuid()` | **La app** (llave de idempotencia, P-7 aprobada) |
| `cliente_id` | uuid, FK → `clientes(id)` | Sí | — | Backend (se resuelve del JWT) |
| `vehiculo_id` | uuid, **sin FK** | Sí | — | El cliente envía el id; el backend verifica que sea suyo |
| `conductor_id` | uuid, FK → `conductores(id)` | No | — | Nulo (HU08) |
| `lavadero_id` | uuid, FK → `lavaderos(id)` | No | — | Nulo (HU07) |
| `tipo_lavado_id` | uuid, FK → `tipos_lavado(id)` | Sí | — | El cliente envía el id |
| `fecha_hora_recogida` | timestamptz | Sí | — | El cliente (validada por el backend) |
| `direccion_recogida` | text | Sí | — | El cliente |
| `latitud_recogida`, `longitud_recogida` | double precision | **Sí** | — | La app (ubicación actual, opción A) |
| `indicaciones_acceso` | text | No | — | El cliente (opcional) |
| `direccion_entrega` | text | Sí | — | Backend: **copia de la recogida** (decisión provisional) |
| `latitud_entrega`, `longitud_entrega` | double precision | Sí | — | Backend: copia de la recogida |
| `kilometraje_reportado` | integer | No | — | No se usa (no es de la HU06) |
| `precio` | numeric | Sí, **sin default** | — | **El trigger** (el cliente y el backend no lo envían) |
| `estado` | `estado_servicio` | Sí | `'solicitado'` | Por defecto (el backend lo fija explícitamente) |
| `created_at`, `updated_at` | timestamptz | Sí | `now()` | Base |
| `cancelado_at`, `cancelado_por` | timestamptz, uuid FK → `auth.users` | No | — | Nulos (HU29) |
| `cobro_desplazamiento` | boolean | Sí | `false` | Por defecto |

`historial_estados`: `id` (uuid, `gen_random_uuid()`), `servicio_id` (FK → `servicios(id)` **ON DELETE CASCADE**), `estado`, `created_at` (`now()`), `cambiado_por` (uuid **nulo permitido**, FK → `auth.users`).

Sin filas hoy: `servicios` = 0 e `historial_estados` = 0. La base trabaja en UTC y las fechas son `timestamptz`.

#### Respuestas a lo que se quería saber

1. **¿Qué columnas son obligatorias?** Sin valor por defecto: `cliente_id`, `vehiculo_id`, `tipo_lavado_id`, `fecha_hora_recogida`, `direccion_recogida`, `latitud_recogida`, `longitud_recogida`, `direccion_entrega`, `latitud_entrega`, `longitud_entrega` y `precio` (esta última la completa el trigger). **Las coordenadas son obligatorias** → sin permiso de ubicación no se puede crear la solicitud (P-10 (a), decidido).
2. **Estados** (`estado_servicio`, 12): `solicitado`, `conductor_asignado`, `en_camino_recogida`, `inspeccion_inicial`, `en_camino_lavadero`, `en_lavadero`, `lavado_en_proceso`, `lavado_terminado`, `en_camino_regreso`, `vehiculo_entregado`, `servicio_finalizado`, `cancelado`. **Activos** (P-5): los 10 que no son `servicio_finalizado` ni `cancelado`.
3. **`registrar_cambio_estado`:** `SECURITY DEFINER`; trigger `AFTER INSERT OR UPDATE OF estado`; inserta en el historial con `auth.uid()`. Con la llave de servicio `auth.uid()` es nulo, y como `cambiado_por` admite nulo **no falla**: el primer registro queda con `cambiado_por` nulo. **Se acepta, sin migración** (se documenta en el README). Como es `SECURITY DEFINER` no depende de las políticas del historial.
4. **`fijar_precio_servicio`** (`BEFORE INSERT`, `SECURITY DEFINER`): copia `precio_base` del tipo **activo** en `new.precio`, **sobrescribiendo cualquier precio recibido**; si el tipo no existe o está inactivo lanza `El tipo de lavado no existe o no está activo`. Un trigger `BEFORE` corre antes de comprobar `NOT NULL`, por lo que **insertar omitiendo `precio` debe funcionar** (se comprobará con una prueba real, no solo por lectura del código). El backend no envía `precio`.
5. **`proteger_campos_servicio`:** solo `BEFORE UPDATE` (usa `es_usuario_app()` y `es_admin()`); no afecta al INSERT.
6. **RLS de `servicios`:** para clientes solo existe `cliente_ve_sus_servicios` (SELECT, `cliente_id = mi_cliente_id()`); **no hay política de INSERT, UPDATE ni DELETE para clientes**, así que con su token no pueden crear, modificar ni borrar (hay que demostrarlo en `test:rls`). Hay además `admin_todo` (ALL) y dos de conductor (ver riesgos). `historial_estados`: `admin_todo` y `participantes_ven_historial` (SELECT, `es_participante(servicio_id)`); ninguna escritura para usuarios (solo el trigger).
7. **Restricciones:** claves primarias, llaves foráneas (cliente, conductor, lavadero, tipo de lavado, `cancelado_por`) y **ningún `CHECK`**: la base no valida fecha, longitud de texto ni rango de coordenadas, así que **el backend valida todo**. **No hay llave foránea de `vehiculo_id`** (confirmado).
8. **Índices:** `servicios_cliente_idx` (sirve para contar las solicitudes activas de un cliente), `servicios_estado_idx`, `servicios_conductor_idx` y las claves primarias.
9. **Permisos:** Supabase concede por defecto todos los privilegios a `anon`, `authenticated` y `service_role` en ambas tablas (incluido `TRUNCATE`); lo que protege es RLS (la API de Supabase no expone `TRUNCATE`). No se toca.

#### Consecuencias para el diseño

- **Idempotencia sin migración:** `servicios_pkey` impide dos filas con el mismo `id`. Un reenvío con el mismo `id` produce `23505` (violación de unicidad) **antes** de que corra el trigger del historial, así que no se duplica el historial. El backend lo captura y devuelve el servicio existente solo si es del mismo cliente; si es de otro, un error genérico (sin revelar que existe).
- **Mensaje claro para tipo inactivo o inexistente:** el backend lo comprueba antes (lee `tipos_lavado`) y responde un 4xx en español; el trigger queda como segunda barrera (si se cuela, se traduce su mensaje).
- **Llave foránea de `vehiculo_id`:** se propone en `design.md` una migración (puerta de aprobación). `servicios` tiene 0 filas, por lo que no hay datos huérfanos. **Verificado en §4.3:** `vehiculos.id` es llave primaria.
- **No hace falta ninguna migración para que el INSERT funcione** con la llave de servicio (el trigger de precio y el de historial lo permiten). El resto de migraciones, si las hay, son de endurecimiento (FK).

#### Riesgos que deja el esquema (no se modifican en esta HU)

1. **Privacidad (decisión del equipo y revisión legal):** `conductor_ve_asignados_y_disponibles` permite que **cualquier conductor verificado lea dirección, coordenadas e indicaciones de acceso de todos los servicios en `solicitado` sin conductor**, aunque la política de datos dice que el conductor ve la dirección del cliente cuyo servicio le toca. Se anota en el README y es insumo para HU07/HU08. No se propone cambiarla aquí.
2. **Observación relacionada (HU08):** `conductor_acepta_y_actualiza` deja que cualquier conductor verificado haga `UPDATE` de un servicio `solicitado` sin conductor (con `with_check` de que quede como su conductor). Sin lógica de negocio en el backend, la aceptación se podría hacer directamente por la API de Supabase; es tema de la HU08.
3. **Sin `CHECK` en la base:** todo límite (largo de texto, fecha futura, coordenadas válidas) depende del backend; un cambio futuro que inserte por otra vía no lo respetaría.

### 4.3 Consulta mínima sobre `vehiculos` (solo lectura) — resultado recibido

Para confirmar la precondición de la migración de la llave foránea (`vehiculos.id` debe ser clave primaria o única):

```sql
select jsonb_pretty(jsonb_build_object(
  'vehiculos_id', (
    select jsonb_build_object('tipo', data_type, 'nulo', is_nullable, 'default', column_default)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'vehiculos' and column_name = 'id'
  ),
  'vehiculos_restricciones', (
    select jsonb_agg(jsonb_build_object('nombre', conname, 'tipo', contype::text, 'definicion', pg_get_constraintdef(oid)))
    from pg_constraint where conrelid = 'public.vehiculos'::regclass
  )
)) as resultado;
```

**Resultado recibido (2026-10-04):** `vehiculos.id` es `uuid`, `NOT NULL`, con `gen_random_uuid()`, y existe `vehiculos_pkey` (`PRIMARY KEY (id)`). La única otra restricción es `vehiculos_cliente_id_fkey` (`FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE`). **La precondición de la migración se cumple:** `vehiculos.id` es llave primaria y `servicios` tiene 0 filas (§4.2), así que `servicios_vehiculo_id_fkey` se puede crear sin datos huérfanos.

**Consecuencia que hay que decidir antes del diseño (efecto de la llave sobre HU03):**

- **Hoy** (sin llave foránea), `DELETE /vehiculos/:id` de HU03 borra el vehículo aunque tenga servicios y deja `servicios.vehiculo_id` apuntando a algo que ya no existe.
- **Con la llave**, ese borrado falla en la base (`23503`, violación de llave foránea) y HU03 lo traduce a un **500 genérico** («No se pudo eliminar el vehículo de la base de datos»), porque su repositorio no distingue el caso (`supabase-vehiculos.repositorio.ts`, `eliminar`, líneas 312-320).
- La acción de borrado de la llave solo puede ser: **sin acción (`NO ACTION`, recomendada)**, que conserva el historial y bloquea el borrado; `CASCADE`, que borraría también los servicios y su historial (descartada); `SET NULL` es imposible porque `vehiculo_id` es `NOT NULL`.
- Para que el bloqueo sea un mensaje claro y no un 500, habría que **tocar HU03**: mapear `23503` a un 409 «Este vehículo tiene servicios asociados y no se puede eliminar». Es un cambio pequeño en `eliminar` del repositorio (y su prueba); queda como **pregunta P-13** para decidir si va en esta HU.

#### Decisiones aprobadas tras la revisión (2026-10-04)

1. **P-7:** el `id` del servicio lo genera la app y el backend lo inserta (idempotencia). Verificado: `id` es insertable y la clave primaria impide duplicados.
2. **P-10 (a):** las coordenadas son `NOT NULL`; sin permiso de ubicación no se crea la solicitud.
3. **P-5:** solicitudes activas = todos los estados excepto `servicio_finalizado` y `cancelado`.
4. **Llave foránea de `vehiculo_id`:** migración `servicios_vehiculo_id_fkey` → `vehiculos(id)`, idempotente, en `design.md`, con puerta de aprobación; el backend sigue verificando que el vehículo sea del cliente (la llave solo asegura que exista).
5. **`cambiado_por` nulo** en el primer registro del historial: se acepta, se documenta en el README.
6. **Pruebas obligatorias** (`test:rls` y backend): un cliente con su token no inserta ni actualiza ni borra en `servicios`; insertar con un precio distinto termina con el del catálogo; insertar omitiendo `precio` funciona; tipo inactivo o inexistente falla con mensaje claro; reintento con el mismo `id` y cliente devuelve el mismo servicio y con otro cliente un error genérico.
7. **Riesgo de `conductor_ve_asignados_y_disponibles`:** anotado, no se toca (README y HU07/HU08).

## 5. Opciones para obtener las coordenadas

El backend recibe `direccion` (texto) y coordenadas. Requisitos que condicionan la elección: **sin seguimiento continuo**, **sin llaves de pago**, **Expo Go**, **sin transmitir datos a encargados no declarados** (§3) y que la HU08 (asignación por distancia) necesitará coordenadas utilizables.

| Opción | Cómo funciona | Pros | Contras | ¿Exige cambiar `legal/`? |
|---|---|---|---|---|
| **A. «Usar mi ubicación actual» (una sola lectura)** | `expo-location` (incluido en Expo Go): al tocar el botón, pide permiso en primer plano y lee **una** posición; el cliente escribe la dirección en texto. | Gratis, sin llaves, sin terceros, sin seguimiento; coincide con «coordenadas de recogida»; precisión de GPS | La persona debe estar en el lugar de recogida (si pide el servicio desde otro sitio, las coordenadas no coinciden con la dirección); exige permiso de ubicación | **No** (una lectura iniciada por la persona; la ubicación no se sube sin su acción; se anota en el aviso del permiso) |
| **B. Geocodificar el texto con `expo-location` (`geocodeAsync`)** | El teléfono convierte el texto de la dirección en coordenadas con el geocodificador del sistema (Google en Android, Apple en iOS) | La persona no tiene que estar en el sitio | La dirección sale a Google/Apple (**no declarados**); las direcciones colombianas («Cra 23 # 45-12») se resuelven mal; depende del servicio del sistema en el celular; resultado variable | **Sí** (encargado y transmisión) |
| **C. Elegir un punto en un mapa** | `react-native-maps` (Expo Go) | Muy preciso; no depende de que la persona esté ahí | Mapas de Google (encargado no declarado); en Android puede requerir llave fuera de Expo Go; más código y pruebas | **Sí** |
| **D. Geocodificar en el backend (OSM/Nominatim u otro)** | El backend consulta un servicio de geocodificación | Resultado único y auditable | Tercero no declarado; política de uso restrictiva en OSM; coordenadas aproximadas; más infraestructura | **Sí** |
| **E. Sin coordenadas en la HU06** | Solo texto; el backend las calcula después (HU07/HU08) | Nada que pedir ahora | No cumple la decisión de que el backend reciba coordenadas; descartada: las coordenadas son obligatorias en la base (NOT NULL) | Depende del proveedor que se use luego |

**Recomendación: opción A**, con dos cuidados de diseño:

1. La dirección en texto es **obligatoria** y es lo que ve el conductor; las coordenadas acompañan a la dirección y solo se toman cuando la persona pulsa «Usar mi ubicación actual» (una vez, sin seguimiento). Antes de crear el servicio se le muestra un aviso: *«Usaremos tu ubicación actual como punto de recogida. Confirma que estás en esa dirección»*. Si no está en el lugar, no debe usar el botón.
2. **Las coordenadas son obligatorias en la base (confirmado) y se decidió la salida (a)**: la persona sin permiso o sin estar en el lugar no podría pedir el servicio. Sin permiso de ubicación no se puede crear la solicitud: se pide el permiso y explicar que sin él no se puede crear la solicitud y se explica que sin él no se puede continuar. (Descartada la salida (b), una migración que las haga opcionales.)

Si prefieres que la persona no tenga que estar en el sitio, la alternativa viable pasa por **B o C**, y ambas necesitan que actualices los textos legales (yo no los cambio).

## 6. Fecha y hora en Expo Go

| Opción | Pros | Contras |
|---|---|---|
| **a. `@react-native-community/datetimepicker`** (la incluye Expo Go; se instalaría con la versión que fije el SDK del proyecto) | Calendario y reloj nativos, familiares | No restringe por horario ni plazo mínimo (hay que validar después); en Android son dos diálogos (fecha y hora); estilos distintos entre plataformas y difíciles de hacer coincidir con el diseño; permite elegir horas inválidas |
| **b. Selector propio (días + franjas horarias)** — recomendado | Sin dependencias nuevas; **solo muestra opciones válidas** (días dentro del horizonte, franjas dentro del horario y después del plazo mínimo); mismo estilo (`tipografia`, `FondoLavado`); fácil de probar con funciones puras; sin problemas de zona horaria del dispositivo | Hay que hacerlo y probarlo; no es un calendario libre (solo los próximos N días) |
| **c. `react-native-modal-datetime-picker`** | Envoltorio cómodo de (a) | Misma limitación de (a) + otra dependencia |
| **d. `react-native-date-picker`** | Rueda estilo iOS | **Módulo nativo: no funciona en Expo Go** → descartada |

**Recomendación: (b).** Los criterios del backlog piden «selección de fecha y hora»; (b) los cumple y hace imposible elegir una hora fuera de reglas. Se arma con aritmética explícita en **UTC-5** (Colombia no tiene horario de verano), se envía como instante UTC (ISO 8601 con `Z`) y se muestra en hora local de Colombia; el backend vuelve a validar todo.

## 7. Preguntas abiertas

Valores **provisionales, como constantes configurables y marcados como pendientes de Credilondon** (no son decisión mía; los pongo para poder avanzar):

| # | Pregunta | Valor provisional propuesto |
|---|---|---|
| P-1 | **Plazo mínimo de anticipación** para la hora de recogida | **2 horas** (coherente con la regla de cancelación de 2 h de la política) |
| P-2 | **Horario de atención** de la recogida (hora de Colombia) | Lunes a sábado, **7:00 a 17:00** (última recogida 17:00), franjas cada 30 min; domingos sin servicio |
| P-3 | **Horizonte máximo** de reserva | **14 días** |
| P-4 | **Zona de servicio** (¿solo una ciudad?) | Sin restricción geográfica en la HU06 (la dirección es texto libre); ¿quieres limitar a una ciudad/municipio? Si sí, ¿cuál? |
| P-5 | **Límite de solicitudes activas por cliente** (no finalizadas ni canceladas) | **3** (activas = los 10 estados distintos de `servicio_finalizado` y `cancelado`, verificado con el enum `estado_servicio`) — valor provisional pendiente de Credilondon |
| P-6 | **Precio que cambia entre que se ve y se confirma** | Propuesta: al entrar al resumen la app **vuelve a pedir el catálogo** y, si el precio cambió, avisa y muestra el vigente antes de confirmar; el servicio se crea siempre con el precio de la base (el cliente no lo envía) y la pantalla final muestra el precio de la respuesta |
| P-7 | **Doble toque / reintentos**: ¿cómo evitar dos servicios? | Propuesta de diseño (se detalla en la Fase 2): botón deshabilitado mientras envía y una **llave de idempotencia** generada por la app (un UUID por intento de confirmación) que el backend usa como `id` del servicio: un reenvío devuelve el mismo servicio. **Es un campo extra al contrato** («solo recibe…»), **Aprobada**; verificado: `id` es insertable (`gen_random_uuid()` solo es el valor por defecto) y `servicios_pkey` impide duplicados |
| P-8 | **Límites de texto**: dirección y instrucciones | Dirección 5 a 200 caracteres; instrucciones hasta **500** caracteres (opcionales) |
| P-9 | **Coordenadas**: opción A (recomendada), o B/C con cambio legal | ver §5 |
| P-10 | Coordenadas obligatorias en la base: ¿bloquear sin permiso de ubicación o migración para hacerlas opcionales? | **Resuelta (a):** son `NOT NULL`; sin permiso de ubicación no se crea la solicitud |
| P-11 | **Tras crear el servicio**, ¿a dónde lleva la pantalla de confirmación? | Propuesta: pantalla «Solicitud creada» con resumen (tipo, vehículo, dirección, hora, precio) y botón «Volver al inicio» (la lista de «Mis servicios» no está en el backlog actual; el seguimiento es de HU08 y siguientes) |
| P-12 | **Estado y notificaciones tras solicitar:** el servicio queda en `solicitado` sin conductor ni lavadero hasta HU07/HU08; ¿se avisa al cliente de que «aún no hay conductor asignado»? | Sí, con un texto fijo en la pantalla de confirmación |

Decisiones ya tomadas que **no** se reabren: creación solo por backend con llave de servicio (sin restaurar `cliente_solicita_servicio`), precio por trigger, entrega = recogida, sin seguimiento continuo, gancho para HU28, UTC-5 con `timestamptz`.

### Riesgos a vigilar
- **Resuelto:** `registrar_cambio_estado` usa `auth.uid()` (nulo con la llave de servicio) pero `cambiado_por` admite nulo, así que el INSERT no falla; el primer registro del historial queda con `cambiado_por` nulo, aceptado sin migración. `proteger_campos_servicio` solo corre en UPDATE.
- La dirección y las instrucciones son datos personales: no deben aparecer en logs del backend (el `Logger` de los casos de uso solo registrará ids), ni en mensajes de error.
- Si el servicio queda sin lavadero/conductor, otras pantallas futuras (HU07/HU08) dependen de que `estado = 'solicitado'` y `conductor_id` sea nulo (por eso la política original lo exigía); el backend lo fija, no el cliente.

Me detengo aquí a esperar tu aprobación y el resultado de la consulta de §4.1.
