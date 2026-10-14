# HU05 — Selección del tipo de lavado · Diseño

- **Estado:** Aprobado (Fase 3 SDD) el 2026-10-04, con las decisiones de §8.
- **Requisitos:** [requirements.md](requirements.md) (aprobado). **Insumos:** [diagnostico.md](diagnostico.md), [investigacion-rls-vehiculos.md](investigacion-rls-vehiculos.md).
- **Regla de esta fase:** las migraciones de §4 están **propuestas, no ejecutadas**. No se aplica nada a la base compartida sin tu aprobación.

## 1. Decisiones de diseño

| ID | Decisión | Por qué |
|---|---|---|
| DD-1 | Se **conserva el módulo `servicios` de Santiago** (puerto `ServiciosGateway`, caso de uso del catálogo, controlador, pantalla y tarjetas) y se corrige sobre su base. | Decisión de integración ya tomada (autoría y trabajo previo). |
| DD-2 | El listado de vehículos para elegir es **`GET /servicios/vehiculos`** (misma ruta de Santiago), pero **reimplementada**: reutiliza `ListarVehiculosUseCase` de HU03 y devuelve solo `id, placa, marca, linea, modelo, color`. | Respuesta 3 y 4 del equipo: no tocar HU03, `@Roles('cliente')`, datos mínimos (RNF-02). |
| DD-3 | **No se modifica ningún archivo de HU03.** Para usar `ListarVehiculosUseCase` sin exportarlo desde `VehiculosModule`, `ServiciosModule` lo declara como proveedor junto con `VehiculosRepositorio → SupabaseVehiculosRepositorio` (mismas clases, instancia propia). | Cumple «no toques HU03». Costo: una segunda instancia del repositorio (otro cliente Supabase). Alternativa más limpia: agregar `exports: [ListarVehiculosUseCase]` en `vehiculos.module.ts` (1 línea) cuando HU03 se pueda tocar. |
| DD-4 | El catálogo se lee **con el token del usuario** (RLS: lectura pública de activos), como Santiago, y se **selecciona explícitamente** `id, nombre, descripcion, precio_base` (no `select('*')`). | Así la lectura depende de RLS y no se filtra ninguna columna futura. |
| DD-5 | La respuesta usa **camelCase** (`precioBase`), igual que `vehiculos`. Los errores internos devuelven un mensaje fijo en español; **no** se interpola `error.message` de Supabase (Santiago lo hacía). | Consistencia con HU03; no filtrar detalles de la base (RNF-05). |
| DD-6 | **Se elimina `POST /servicios/solicitar`**, su DTO, `GetVehiculosUseCase`, `domain/vehiculo.ts` y el método `getVehiculos` del gateway. | Respuesta 5 del equipo; la creación de la solicitud es HU06. |
| DD-7 | El estado de la selección vive en un **contexto de React** (`SeleccionLavadoProvider`) montado en el `_layout` raíz, dentro de `AuthProvider`, y se limpia al cambiar de usuario o cerrar sesión. | La HU06 puede ser una pantalla fuera de `(app)` (como `escanear-tarjeta`); el contexto raíz la alcanza. Sin dependencias nuevas (Expo Go). |
| DD-8 | El precio se formatea con una **función propia** (`formatearCop`), no con `Intl.NumberFormat`. | Resultado idéntico en todos los dispositivos de Expo Go (el soporte de `Intl` de Hermes varía). |
| DD-9 | Al volver de «Registrar vehículo» la pantalla **recarga con `useFocusEffect`** y descarta las selecciones que ya no existan. | RF-07: ver el vehículo nuevo sin reiniciar. |

## 2. Backend

### 2.1 Módulo `servicios` (Clean Architecture con puertos)

```
backend/src/servicios/
  domain/
    tipo-lavado.ts                         ← MODIFICAR: { id, nombre, descripcion | null, precioBase }
    vehiculo-seleccionable.ts              ← NUEVO:   { id, placa, marca|null, linea|null, modelo|null, color|null }
    (vehiculo.ts)                          ← ELIMINAR
  application/
    servicios.gateway.ts                   ← MODIFICAR: solo getTiposLavado(accessToken)
    get-catalogo.use-case.ts               ← CONSERVAR
    listar-vehiculos-seleccionables.use-case.ts ← NUEVO (envuelve ListarVehiculosUseCase de HU03 y recorta campos)
    (get-vehiculos.use-case.ts)            ← ELIMINAR
  infrastructure/
    supabase-servicios.gateway.ts          ← MODIFICAR: select explícito, mapeo a camelCase, errores sin detalle
  presentation/
    servicios.controller.ts                ← MODIFICAR: @Roles('cliente'), 2 GET, sin POST
    (dto/solicitar-servicio.dto.ts)        ← ELIMINAR
  servicios.module.ts                      ← MODIFICAR: ver §2.4
```

`app.module.ts` ya importa `ServiciosModule` (merge de la Fase 1); no cambia.

### 2.2 Endpoints

Ambos: **solo rol `cliente`**, sin cuerpo, sin DTO (no hay entrada del cliente que validar). Pasan por los guards globales en este orden: `JwtAuthGuard` → `RolesGuard` → `PoliticasGuard` → `RequiereAceptacionGuard` (este último no aplica: no llevan `@RequiereAceptacion`). `identidadVerificada` **no** se exige (la exige la HU06).

#### `GET /servicios/catalogo`

| | |
|---|---|
| Auth | `Authorization: Bearer <accessToken>` |
| Respuesta 200 | `[{ "id": "uuid", "nombre": "Estándar", "descripcion": "texto" \| null, "precioBase": 45000 }]`, solo `activo = true`, ordenado por `precioBase` ascendente. `[]` si no hay ninguno. |
| 401 | `{ statusCode: 401, message: … }` token ausente, inválido o vencido |
| 403 | `No tienes permiso para esta acción` (conductor/administrador) · `Completa tu registro para continuar` (sin rol) · `Debes aceptar la nueva versión de nuestras políticas` |
| 500 | `No pudimos cargar los tipos de lavado. Intenta de nuevo` (el detalle va al log sin datos personales) |

#### `GET /servicios/vehiculos`

| | |
|---|---|
| Auth | igual |
| Respuesta 200 | `[{ "id": "uuid", "placa": "ABC123", "marca": "RENAULT" \| null, "linea": … \| null, "modelo": 2020 \| null, "color": … \| null }]`, del cliente autenticado, más recientes primero (orden de HU03). `[]` si no tiene o aún no tiene perfil de cliente. |
| 401 / 403 | iguales |
| 500 | `Error al consultar los vehículos registrados.` (mensaje que ya devuelve HU03) |

**Seguridad de este endpoint:** el `userId` sale del JWT (`@CurrentUser()`), nunca de la petición. HU03 lo convierte en `cliente_id` y filtra con la llave de servicio. Los campos sensibles (`cedulaPropietario`, `vin`, `numeroMotor`, `chasis`, `soatInfo`, `rtmInfo`, URL de la tarjeta…) **se descartan en el caso de uso** y nunca salen del backend en esta HU (RNF-02).

#### Rutas que dejan de existir
`POST /servicios/solicitar` → 404 (RF-14). No queda ninguna ruta de HU05 con cuerpo, así que **ninguna puede recibir un precio** (RF-15).

### 2.3 Casos de uso

- `GetCatalogoUseCase.execute(accessToken)` — ya existe; delega en `ServiciosGateway.getTiposLavado`.
- `ListarVehiculosSeleccionablesUseCase.execute(userId)` — llama `ListarVehiculosUseCase.execute(userId)` y mapea cada `VehiculoRegistrado` a `VehiculoSeleccionable`.

### 2.4 `ServiciosModule` (DD-3)

```ts
@Module({
  imports: [ConfigModule],
  controllers: [ServiciosController],
  providers: [
    { provide: ServiciosGateway, useClass: SupabaseServiciosGateway },
    GetCatalogoUseCase,
    ListarVehiculosSeleccionablesUseCase,
    // Reutilizados de HU03 sin modificarla (DD-3):
    ListarVehiculosUseCase,
    { provide: VehiculosRepositorio, useClass: SupabaseVehiculosRepositorio },
  ],
})
```

### 2.5 Sesión y guards actuales
- Usa `req.accessToken` y `@CurrentUser()` (ya definidos en `current-user.decorator.ts`); **no lee `user_metadata`**.
- `@Roles('cliente')` va en la clase: `RolesGuard` ya devuelve 403 para otros roles (sin tocar el guard).
- `PoliticasGuard` se aplica solo; la app ya redirige a `aceptar-politicas` en ese estado (`estado === 'politicasPendientes'`).

## 3. App (Expo Go)

### 3.1 Archivos

```
frontend/src/features/servicios/
  domain/
    tipos.ts                 ← MODIFICAR: TipoLavado { id, nombre, descripcion|null, precioBase }, VehiculoSeleccionable, SeleccionLavado
    precio.ts                ← NUEVO: formatearCop(n) → "$ 45.000"
    seleccion.ts             ← NUEVO: construirSeleccion(tipo, vehiculo), etiquetaVehiculo(v)  (funciones puras, con prueba)
  infrastructure/
    servicios.api.ts         ← MODIFICAR: getCatalogo(), getVehiculosSeleccionables(); se quita solicitarServicioLavado
  application/
    SeleccionLavadoContext.tsx ← NUEVO: provider + useSeleccionLavado()
  presentation/
    WashTypeCard.tsx         ← MODIFICAR: precio con formatearCop; descripción sin «Sin descripción» inventado → solo si existe
    VehicleSelector.tsx      ← MODIFICAR: usa VehiculoSeleccionable; el estado vacío lo resuelve la pantalla
frontend/src/app/(app)/reservar-lavado.tsx ← MODIFICAR (estados, Continuar, sin Alert de éxito)
frontend/src/app/_layout.tsx               ← MODIFICAR: envolver con SeleccionLavadoProvider (1 cambio)
```
Sin cambios: `(app)/_layout.tsx` y `(app)/index.tsx` (el botón de Santiago ya solo sale al rol `cliente`).

### 3.2 Estado compartido de la selección (contrato con la HU06)

```ts
interface SeleccionLavado {
  tipoLavadoId: string;      // uuid del catálogo
  vehiculoId: string;        // uuid de un vehículo del cliente
  resumen: { tipoNombre: string; precioMostrado: number; vehiculoEtiqueta: string }; // solo para pintar; nunca se envía
}
interface SeleccionLavadoCtx {
  seleccion: SeleccionLavado | null;
  guardar(s: SeleccionLavado): void;
  limpiar(): void;
}
```
- `SeleccionLavadoProvider` usa `useAuth()` y llama `limpiar()` cuando cambia `user?.id` (cierre de sesión o cambio de cuenta).
- La HU06 lee `useSeleccionLavado().seleccion`; si es `null`, redirige a `/reservar-lavado`.
- La selección vive **solo en memoria** (se pierde al cerrar la app; es intencional: los precios pueden cambiar).

### 3.3 Pantalla `reservar-lavado`

Estado local: `fase` (`cargando` | `error` | `listo`), `tipos`, `vehiculos`, `tipoElegido`, `vehiculoElegido`, `mensajeError`, `continuado`.

| Situación | Qué ve el cliente |
|---|---|
| Primera carga | Indicador de carga |
| Falla la carga (red, 403, 500) | Mensaje en español (`mensajeDeError`) + «Reintentar». **Las selecciones ya hechas se conservan** (el estado vive en la pantalla, que sigue montada). |
| Catálogo vacío | «Por ahora no hay tipos de lavado disponibles» + «Reintentar»; «Continuar» deshabilitado |
| Sin vehículos | Aviso «Aún no tienes vehículos registrados» + botón **«Registrar vehículo»** → `router.push('/escanear-tarjeta')`; el catálogo se sigue mostrando; «Continuar» deshabilitado |
| Listo | 1. Vehículo (lista) · 2. Tipo de lavado (tarjetas con precio COP) |
| Ambos elegidos | Resumen (tipo, precio, vehículo) y «Continuar» habilitado |
| Tras «Continuar» | Se guarda la selección en el contexto y se muestra «Siguiente paso: dirección y hora (próximamente)». **No navega y no llama a la API.** Cambiar cualquier elección llama a `limpiar()` y oculta el texto. |

- La carga corre en `useFocusEffect` (primera vez y al volver de `escanear-tarjeta`); el spinner de pantalla completa solo se muestra si aún no hay datos (al volver se refresca en silencio).
- Tras recargar, si `tipoElegido`/`vehiculoElegido` ya no están en las listas nuevas, se descartan.
- Los dos GET se piden en paralelo (`Promise.all`).
- Si un conductor/administrador llega a la ruta a mano, la API responde 403 y se muestra «No tienes permiso para esta acción».

### 3.4 Textos (todos en español)
«Reservar lavado» · «1. Selecciona tu vehículo» · «2. Elige el tipo de lavado» · «Aún no tienes vehículos registrados» · «Registrar vehículo» · «Por ahora no hay tipos de lavado disponibles» · «Reintentar» · «Continuar» · «Siguiente paso: dirección y hora (próximamente)».

### 3.5 Diagrama de secuencia

```mermaid
sequenceDiagram
    actor C as Cliente
    participant A as App (reservar-lavado)
    participant API as Backend NestJS
    participant G as Guards globales
    participant DB as Supabase

    C->>A: Toca «Reservar un Lavado»
    par En paralelo
        A->>API: GET /servicios/catalogo (Bearer)
        API->>G: JwtAuth → Roles('cliente') → Politicas
        G-->>API: ok
        API->>DB: select id,nombre,descripcion,precio_base de tipos_lavado (token del usuario, RLS)
        DB-->>API: filas activas
        API-->>A: 200 [{id,nombre,descripcion,precioBase}]
    and
        A->>API: GET /servicios/vehiculos (Bearer)
        API->>G: JwtAuth → Roles('cliente') → Politicas
        G-->>API: ok
        API->>DB: ListarVehiculosUseCase (HU03, llave de servicio, cliente_id del JWT)
        DB-->>API: vehículos del cliente
        API-->>A: 200 [{id,placa,marca,linea,modelo,color}]
    end
    alt Falla la carga
        A-->>C: Mensaje en español + «Reintentar» (conserva lo elegido)
    else Catálogo vacío
        A-->>C: «Por ahora no hay tipos de lavado disponibles»
    else Sin vehículos
        A-->>C: «Aún no tienes vehículos registrados» + «Registrar vehículo»
        C->>A: Registra un vehículo (escanear-tarjeta) y vuelve
        A->>API: GET /servicios/vehiculos (recarga por foco)
    end
    C->>A: Elige tipo de lavado
    C->>A: Elige vehículo
    A-->>C: Resumen + «Continuar» habilitado
    C->>A: Toca «Continuar»
    A->>A: guardar(SeleccionLavado) en el contexto
    A-->>C: «Siguiente paso: dirección y hora (próximamente)»
    Note over A,API: No se llama a la API ni se escribe en la base. La HU06 leerá la selección y enviará solo los IDs.
```

## 4. Base de datos — migraciones PROPUESTAS (no ejecutadas)

### 4.1 `supabase/migrations/20261005000000_hu05_vehiculos_select.sql` — lectura de vehículos propios (RF-19)

```sql
-- HU05 — Restaura SOLO la lectura de los vehículos propios del cliente (RLS).
-- Contexto: vehiculos tiene RLS activo y ninguna política (ver specs/HU05-tipo-lavado/investigacion-rls-vehiculos.md).
-- No concede insert/update/delete por token: la escritura sigue haciéndose solo desde el backend (llave de servicio).
-- La política de lectura del conductor (conductor_ve_vehiculos_asignados) y el INSERT en servicios
-- (cliente_solicita_servicio) quedan para la HU06.
begin;

drop policy if exists cliente_ve_sus_vehiculos on public.vehiculos;
create policy cliente_ve_sus_vehiculos on public.vehiculos
  for select to authenticated
  using (cliente_id = (select public.mi_cliente_id()));

commit;
```
- Es idempotente (`drop policy if exists` + `create`) y toca solo `vehiculos`.
- **Usa `public.mi_cliente_id()`**, función que ya existe en la base y que usan las políticas de `servicios` (decisión del equipo, §8). `(select …)` hace que se evalúe una vez por consulta, no por fila. La prueba RLS (§6) verifica que funcione; si `mi_cliente_id()` no devolviera el cliente del usuario, la política devolvería 0 filas y la prueba lo mostraría.
- No se modifica la migración vieja de HU03 (`20261003000000_hu03_vehiculos.sql`); la deriva queda documentada, no se corrige aquí.

### 4.2 `supabase/migrations/20261005000100_hu05_tipos_lavado_pruebas.sql` — datos provisionales (RF-18)

```sql
-- HU05 — Tipos de lavado PROVISIONALES para pruebas.
-- ⚠ VALORES DE PRUEBA, PENDIENTES DE CONFIRMAR CON CREDILONDON (nombre, descripción y precio):
--     · Estándar — $45.000   (provisional)
--     · 10/10    — $90.000   (provisional)
-- La tabla no tiene columna para marcarlos; esta nota y specs/HU05-tipo-lavado/README.md son el registro.
-- Idempotente: no duplica filas si se ejecuta más de una vez (compara por nombre).
begin;

insert into public.tipos_lavado (id, nombre, descripcion, precio_base, activo)
select gen_random_uuid(), v.nombre, v.descripcion, v.precio_base, true
from (values
  ('Estándar', 'Lavado exterior e interior básico. [Descripción provisional de prueba]', 45000),
  ('10/10',    'Lavado completo premium con detalle de interior y exterior. [Descripción provisional de prueba]', 90000)
) as v(nombre, descripcion, precio_base)
where not exists (select 1 from public.tipos_lavado t where t.nombre = v.nombre);

commit;
```
- Tras aplicarla, el catálogo de pruebas queda en 4 filas, de menor a mayor: Básico $30.000, **Estándar $45.000**, Premium $60.000, **10/10 $90.000**.
- No usa `on conflict` porque `nombre` no es único (confirmado, §8); `where not exists` evita duplicados.
- Pone el `id` explícito con `gen_random_uuid()` para no depender del valor por defecto. Las únicas columnas `NOT NULL` sin valor por defecto conocidas son `nombre` y `precio_base`, ambas cubiertas.
- Las descripciones llevan la marca «[Descripción provisional de prueba]»: deben quitarse cuando Credilondon confirme los valores (se registra en el README).
- Reversa de pruebas: `delete from public.tipos_lavado where nombre in ('Estándar','10/10');` (no forma parte de la migración).

### 4.3 Sin otros cambios de esquema
Nada más. Tampoco se toca el trigger del precio (pertenece a la HU06) ni `servicios`.

## 5. Contrato para la HU06 (resumen; detalle en `requirements.md` §3)
La HU06 recibe `SeleccionLavado` desde `useSeleccionLavado()`, envía **solo** `{ tipoLavadoId, vehiculoId, …sus datos }` y en el backend debe: leer el precio de `tipos_lavado`, comprobar que el tipo está activo y que el vehículo es del cliente, y exigir `identidadVerificada = true`. El INSERT en `servicios` y su política RLS son de la HU06.

## 6. Plan de pruebas

**Backend (unitarias, Vitest)**
- `GetCatalogoUseCase` delega en el gateway.
- `ListarVehiculosSeleccionablesUseCase`: mapea y **descarta** los campos sensibles (aserción sobre las claves devueltas).
- `SupabaseServiciosGateway` (cliente Supabase simulado): selecciona solo columnas explícitas, filtra `activo`, ordena, mapea `precio_base → precioBase`, y ante error lanza el mensaje fijo sin `error.message`.

**Backend (e2e, `test/servicios.e2e-spec.ts`)** — AppModule real con `ServiciosGateway` y repositorio de vehículos simulados (se agrega un parámetro opcional a `crearApp` para sobrescribir proveedores, sin cambiar las pruebas actuales):
- Catálogo y vehículos: 200 para cliente con políticas al día; forma exacta del JSON.
- 401 sin token; 403 para `conductor` y `admin`; 403 sin rol; 403 con políticas pendientes.
- `POST /servicios/solicitar` → 404 (RF-14).
- Un cliente con otro `userId` recibe solo lo que devuelve el repositorio para **su** id (el caso de uso se invoca con el `sub` del token, no con un parámetro del cliente).
- `GET /servicios/catalogo?precio=1` ignora el parámetro y devuelve lo que entrega el gateway (RF-15).
- El cuerpo de `/servicios/vehiculos` nunca contiene `cedulaPropietario`, `vin`, `numeroMotor`, `chasis`, `soatInfo`, `rtmInfo`.

**RLS (`npm run test:rls`)** — nuevo `backend/scripts/probar-rls-hu05.mjs`, y `test:rls` pasa a ejecutar ambos scripts en cadena. Igual que el de HU32, crea cuentas temporales y las borra al terminar. Comprobaciones:
1. Cliente A ve su vehículo con su token; cliente B ve 0 filas del vehículo de A.
2. Sin sesión (llave pública sola): 0 filas.
3. `insert`, `update` y `delete` sobre `vehiculos` con token de usuario → rechazados / 0 filas afectadas.
4. `tipos_lavado`: con la llave pública solo se ven filas activas; un usuario **no** puede insertar, actualizar ni desactivar.
5. Limpieza: cuentas, cliente y vehículos temporales borrados (se informa el conteo restante).
Solo se ejecuta **después** de que apruebes y se aplique la migración 4.1, y escribe filas temporales en la base compartida (como el de HU32), por lo que te pediré confirmación antes de correrlo.

**App (Vitest, entorno node — el repositorio no tiene pruebas de componentes)**
- `formatearCop`: 0, 45000 → `$ 45.000`, 1250000 → `$ 1.250.000`, redondeo sin decimales.
- `construirSeleccion` / `etiquetaVehiculo`: solo IDs + resumen; etiqueta con y sin marca/línea.
- `servicios.api`: rutas y mapeo (con el cliente `api` simulado, estilo `didit-licencia-api.test.ts`); ya no existe `solicitarServicioLavado`.

**Manuales en Expo Go (celular físico, backend local)** — lista completa en la tarea final; cubre: ver catálogo con precio COP, elegir tipo y vehículo, resumen y «Continuar», sin vehículos → registrar → volver, catálogo vacío, modo avión + «Reintentar», conductor/administrador sin botón y 403 por API, cierre de sesión limpia la selección.

## 7. Ajustes a `requirements.md` (aprobados el 2026-10-04 y ya aplicados)
1. **RF-15 / CA-09:** como ya no queda ninguna ruta de HU05 con cuerpo, «responder 400 si el cuerpo trae `precio`» no se puede probar en esta HU. Propongo reescribirlo así: *«El sistema no debe tener ninguna ruta de esta HU que reciba cuerpo; el precio no se acepta ni se usa desde el cliente»*, verificado con la prueba de 404 en `/servicios/solicitar` y la de `?precio=` ignorado. La prueba de 400 con campo extra se hará en la HU06, que sí tiene DTO, usando el `ValidationPipe` global (`whitelist` + `forbidNonWhitelisted`).
2. **CA-03 (vehículo ajeno):** la parte «en HU06 será rechazado» es contrato, no prueba de HU05; se queda como nota.

## 8. Decisiones del equipo sobre el diseño (2026-10-04)
1. `tipos_lavado`: solo `nombre` y `precio_base` son `NOT NULL` sin valor por defecto conocido; `nombre` no es único. El INSERT lleva `id` explícito con `gen_random_uuid()`.
2. `clientes` tiene la política `cliente_ve_su_perfil` (SELECT, `user_id = auth.uid()`). Además existe `mi_cliente_id()` (la usan las políticas de `servicios`): la política de `vehiculos` usa `cliente_id = (select public.mi_cliente_id())`, y la prueba RLS lo verifica.
3. Para el script RLS: `clientes` exige `user_id`, `nombre`, `apellido`, `cedula`, `correo` y `rostro_verificado`; `vehiculos` exige `cliente_id` y `placa`. `cedula`, `correo` y `placa` son únicos: se usan valores aleatorios y se borra todo al terminar.
4. Ajustes de §7 aprobados (el 400 por campo extra se prueba en la HU06).
5. DD-3 aprobada: el caso de uso de HU03 se declara en `ServiciosModule`, sin tocar HU03.
