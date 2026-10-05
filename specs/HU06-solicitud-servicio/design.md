# HU06 — Solicitud del servicio · Diseño

- **Estado:** Borrador para aprobación (Fase 2 SDD), 2026-10-04.
- **Requisitos:** [requirements.md](requirements.md) (aprobado, 31 requisitos). **Insumos:** [diagnostico.md](diagnostico.md) (esquema real verificado).
- **Regla de esta fase:** la migración de §3 está **propuesta, no ejecutada** (puerta de aprobación). Nada se aplica a la base compartida sin tu confirmación.

## 1. Decisiones de diseño

| ID | Decisión | Por qué |
|---|---|---|
| DD-1 | `POST /servicios` crea el servicio **solo con la llave de servicio** (repositorio propio, como HU03). No se restaura ninguna política INSERT para clientes. | Decisión del equipo (D-1). Las reglas (identidad, vehículo propio, tipo activo, plazo, límite, política de HU28) solo se aplican en el backend. |
| DD-2 | El cliente se resuelve **por `clientes.user_id` del JWT** (no con `mi_cliente_id()`, que usa `auth.uid()` y con la llave de servicio es nulo). La identidad se lee de `clientes.rostro_verificado`. | Verificado en el diagnóstico (§2 y §4.2). |
| DD-3 | **Idempotencia primero:** el caso de uso busca el `id` recibido antes de cualquier otra regla. Mismo cliente → 200 con ese servicio; otro cliente → 409 genérico; no existe → valida y crea (201). | RF-22 (ajuste aprobado). |
| DD-4 | **Reglas de horario, plazo, horizonte y límites en un solo archivo del backend** (`reglas-solicitud.ts`, «provisional, pendiente de Credilondon»), expuestas por `GET /servicios/reglas` junto con la **hora del servidor (UTC)**. La app calcula las franjas con esas reglas y esa hora, no con el reloj del celular. | Decisión del equipo (§5.1). |
| DD-5 | **Precio nunca enviado:** el INSERT omite `precio`; el trigger `servicios_precio` lo llena (corre antes de `NOT NULL`). El `INSERT … RETURNING` devuelve el precio guardado. | Verificado en el diagnóstico; se demuestra con una prueba real. |
| DD-6 | **Entrega = recogida:** el backend copia dirección y coordenadas a las columnas `*_entrega`. | D-4. |
| DD-7 | **Estado compartido de la app en memoria** (un proveedor de React en el `_layout` raíz) y varias rutas Expo Router. **No se persiste nada** (ni SecureStore ni AsyncStorage). | Decisión del equipo (§5.4); dirección y coordenadas son datos personales. |
| DD-8 | Identificador de la solicitud con **`expo-crypto` (`randomUUID`)**, generado una vez por intento de confirmación; se reutiliza en los reintentos de resultado incierto y se renueva tras un rechazo 4xx. | RF-27. |
| DD-9 | **Una sola ubicación**, por acción de la persona, con `expo-location` en primer plano (`getCurrentPositionAsync`). Sin `watchPositionAsync`, sin segundo plano, sin geocodificación. | D-5; `legal/`. |
| DD-10 | Se reutiliza lo de la HU05: `FondoLavado` (`encabezadoFijo`, `onVolver`), `tipografia`, `formatearCop`, `esPrecioValido`, `Aviso`, `Boton`, `CampoTexto`, `useSeleccionLavado`. | Interfaz acordada. |

## 2. Backend

### 2.1 Estructura (módulo `servicios`, Clean Architecture con puertos)

```
backend/src/servicios/
  domain/
    reglas-solicitud.ts            ← NUEVO  constantes (provisional) + funciones puras de validación de la hora
    servicio.ts                    ← NUEVO  ServicioCreado (respuesta) y DatosNuevoServicio
    servicios.repositorio.ts       ← NUEVO  puerto (clase abstracta)
    reloj.ts                       ← NUEVO  puerto Reloj { ahora(): Date }
  application/
    crear-servicio.use-case.ts     ← NUEVO
    obtener-reglas.use-case.ts     ← NUEVO  (devuelve las reglas + la hora del servidor)
  infrastructure/
    supabase-servicios.repositorio.ts ← NUEVO  adaptador con la llave de servicio
    reloj-sistema.ts               ← NUEVO
  presentation/
    dto/crear-servicio.dto.ts      ← NUEVO
    servicios.controller.ts        ← MODIFICAR: POST /servicios y GET /servicios/reglas
  servicios.module.ts              ← MODIFICAR: nuevos proveedores
backend/src/vehiculos/infrastructure/supabase-vehiculos.repositorio.ts ← MODIFICAR (RF-31, commit propio)
```
Sin cambios: el catálogo (`ServiciosGateway`) y `GET /servicios/vehiculos`.

### 2.2 Reglas (un solo archivo, provisional)

```ts
// backend/src/servicios/domain/reglas-solicitud.ts
// ⚠ VALORES PROVISIONALES, PENDIENTES DE CONFIRMAR CON CREDILONDON.
export const REGLAS_SOLICITUD = {
  zonaHoraria: 'America/Bogota',
  utcOffsetMinutos: -300,                 // Colombia, sin horario de verano
  plazoMinimoMinutos: 120,
  horizonteDias: 14,
  franjaMinutos: 30,
  diasHabiles: [1, 2, 3, 4, 5, 6],        // 0 = domingo … 6 = sábado (hora de Colombia)
  horario: { desde: '07:00', hasta: '17:00' },   // «hasta» incluida: última recogida
  maxActivas: 3,
  direccion: { min: 5, max: 200 },
  indicacionesMax: 500,
} as const;
export const ESTADOS_NO_ACTIVOS = ['servicio_finalizado', 'cancelado'] as const;
```

**Función pura** `esHoraRecogidaValida(instante: Date, ahora: Date): boolean` (la usa el caso de uso; la app tiene su espejo para generar franjas). Una hora es válida si, en hora de Colombia: es una franja exacta: minutos múltiplos de 30 y **segundos y milisegundos en cero** (por ejemplo, 16:30:00.500 es inválida); cae en un día hábil; está entre `desde` y `hasta` inclusive; y `ahora + plazoMinimo ≤ instante ≤ ahora + horizonte`.

#### `GET /servicios/reglas`

| | |
|---|---|
| Acceso | JWT, solo rol `cliente` (la clase ya lo exige); mismos guards que el resto |
| 200 | `{ ahoraUtc, zonaHoraria, utcOffsetMinutos, plazoMinimoMinutos, horizonteDias, franjaMinutos, diasHabiles, horario:{desde,hasta}, maxActivas, direccion:{min,max}, indicacionesMax }` (`ahoraUtc` es el instante del servidor en ISO 8601 con `Z`) |
| Errores | 401, 403 (rol, sin rol, políticas) |

### 2.3 `POST /servicios`

**DTO `CrearServicioDto`** (`class-validator` + `class-transformer`; el `ValidationPipe` global ya usa `whitelist` y `forbidNonWhitelisted`, así que `precio` o cualquier campo extra → 400 `El campo "precio" no está permitido`):

| Campo | Tipo y reglas | Mensaje de error (español) |
|---|---|---|
| `id` | UUID v4 | «El identificador de la solicitud no es válido» |
| `tipoLavadoId` | UUID | «El tipo de lavado no es válido» |
| `vehiculoId` | UUID | «El vehículo no es válido» |
| `direccion` | texto, `trim`, 5 a 200 | «La dirección es obligatoria» / «La dirección debe tener entre 5 y 200 caracteres» |
| `latitud` | número finito, −90 a 90 | «La ubicación no es válida» |
| `longitud` | número finito, −180 a 180 | «La ubicación no es válida» |
| `fechaHoraRecogida` | ISO 8601 estricto terminado en `Z` | «La fecha y hora no son válidas» |
| `indicacionesAcceso` | opcional; texto, `trim`, ≤ 500; vacío → ausente | «Las indicaciones no pueden pasar de 500 caracteres» |

**Respuesta** (`ServicioCreado`, solo datos del propio cliente):
```json
{
  "id": "uuid",
  "estado": "solicitado",
  "tipoLavado": { "id": "uuid", "nombre": "Estándar" },
  "precio": 45000,
  "vehiculoId": "uuid",
  "direccion": "Cra 23 # 45-12, torre 2",
  "latitud": 5.0703,
  "longitud": -75.5138,
  "fechaHoraRecogida": "2026-10-06T21:30:00.000Z",
  "indicacionesAcceso": "Llaves en portería",
  "creadoAt": "2026-10-05T19:10:04.120Z"
}
```
`precio` es un número (`Number(fila.precio)`), `indicacionesAcceso` es `null` si no hay, y las fechas son ISO en UTC. El mapeo se prueba con una fila real (lección de la HU05).

**Códigos y errores**

| Código | Cuándo | Mensaje |
|---|---|---|
| **201** | Servicio creado | — |
| **200** | Reintento idempotente: el `id` ya existe y es del mismo cliente | — (mismo cuerpo) |
| 400 | DTO inválido o campo no permitido | el del DTO / `El campo "…" no está permitido` |
| 400 | Hora fuera del plazo, horario u horizonte | «La hora elegida ya no está disponible. Elige otra» |
| 400 | Tipo de lavado inexistente o inactivo | «El tipo de lavado no existe o no está disponible» |
| 401 | Sin sesión válida | «Debes iniciar sesión» |
| 403 | Rol distinto de `cliente`, sin rol, políticas pendientes | los de los guards actuales |
| 403 | Sin identidad verificada (o sin perfil de cliente) | «Verifica tu identidad para solicitar un servicio» |
| 404 | Vehículo inexistente **o ajeno** (misma respuesta) | «No encontramos ese vehículo» |
| 409 | Límite de activas | «Ya tienes 3 solicitudes activas. Espera a que termine alguna para pedir otra» |
| 409 | `id` existente de **otro** cliente | «No se pudo crear la solicitud. Intenta de nuevo» (genérico) |
| 500 | Error inesperado | «No pudimos crear tu solicitud. Intenta de nuevo» |

### 2.4 Caso de uso `CrearServicioUseCase.execute(userId, dto)`

Orden exacto (cada paso solo corre si el anterior pasó):

1. **Cliente:** `repositorio.buscarClientePorUsuario(userId)` → `{ id, identidadVerificada }`. Si no existe o `identidadVerificada` es falso → 403 «Verifica tu identidad…».
2. **Idempotencia:** `repositorio.buscarPorId(dto.id)`.
   - Existe y `clienteId` coincide → devuelve `{ servicio, creado: false }` (**200**), **sin ninguna otra validación**.
   - Existe y es de otro cliente → 409 genérico.
3. **No existe → reglas:**
   a. `repositorio.vehiculoEsDelCliente(vehiculoId, clienteId)` → si no, 404 «No encontramos ese vehículo».
   b. `repositorio.tipoLavadoActivo(tipoLavadoId)` → si no, 400 «El tipo de lavado no existe o no está disponible».
   c. `esHoraRecogidaValida(fecha, reloj.ahora())` → si no, 400 «La hora elegida ya no está disponible. Elige otra».
   d. `repositorio.contarActivas(clienteId) >= maxActivas` → 409 «Ya tienes … solicitudes activas…».
4. **Crear:** `repositorio.crear({...})` con `estado: 'solicitado'`, entrega copiada de la recogida y **sin `precio`**. Devuelve el servicio con el precio que dejó el trigger → `{ servicio, creado: true }` (**201**).

**Carreras y errores del `INSERT`:**
- `23505` (clave duplicada del `id`; llegó otra solicitud igual entre la búsqueda y el INSERT): se vuelve a buscar; mismo cliente → 200 con ese servicio; otro cliente → 409 genérico. El historial no se duplica (el trigger del historial no corre en un INSERT fallido).
- Error del trigger de precio (`El tipo de lavado no existe o no está activo`): el tipo se desactivó entre la comprobación y el INSERT → 400 con el mensaje del paso 3b.
- Cualquier otro → 500 con mensaje fijo; el detalle va al log **sin datos personales**.
- La cuenta de activas y el INSERT no son atómicos: dos solicitudes **distintas** simultáneas podrían dejar un servicio más que el límite. Es aceptable para un límite provisional y se documenta.

**Privacidad en los registros:** el `Logger` solo escribe identificadores (`Solicitud <id> creada para el cliente <clienteId>`). Nunca dirección, coordenadas ni indicaciones. Se prueba con un espía del logger.

### 2.5 Puerto y adaptador (`ServiciosRepositorio`)

```ts
abstract class ServiciosRepositorio {
  abstract buscarClientePorUsuario(userId: string): Promise<{ id: string; identidadVerificada: boolean } | null>;
  abstract buscarPorId(id: string): Promise<(ServicioCreado & { clienteId: string }) | null>;
  abstract vehiculoEsDelCliente(vehiculoId: string, clienteId: string): Promise<boolean>;
  abstract tipoLavadoActivo(tipoLavadoId: string): Promise<boolean>;
  abstract contarActivas(clienteId: string): Promise<number>;
  abstract crear(datos: DatosNuevoServicio): Promise<ServicioCreado>;
}
```
`SupabaseServiciosRepositorio` usa `SUPABASE_SERVICE_ROLE_KEY` (como HU03). Lecturas: `clientes` por `user_id` (`id, rostro_verificado`); `vehiculos` por `id` y `cliente_id`; `tipos_lavado` por `id` y `activo`; conteo con `.not('estado','in','(servicio_finalizado,cancelado)')`. El `INSERT` pide de vuelta `id, estado, cliente_id, vehiculo_id, tipo_lavado_id, fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida, indicaciones_acceso, precio, created_at` y `tipos_lavado(nombre)` (llave foránea existente).

### 2.6 Controlador, guards y gancho de la HU28

```ts
@Post()
async crear(@CurrentUser() user: AuthUser, @Body() dto: CrearServicioDto, @Res({ passthrough: true }) res: Response) {
  const { servicio, creado } = await this.crearServicio.execute(user.id, dto);
  res.status(creado ? HttpStatus.CREATED : HttpStatus.OK);
  return servicio;
}
@Get('reglas') reglas() { return this.obtenerReglas.execute(); }
```
- **Guards:** los globales en su orden (JWT → rol `cliente` por `@Roles('cliente')` de la clase → políticas → aceptación). La identidad verificada se exige en el caso de uso porque necesita la base.
- **Gancho de la HU28 (sin reescribir):** agregar `@RequiereAceptacion('servicio')` a `crear` y un mensaje para `servicio` en `MENSAJES` de `requiere-aceptacion.guard.ts`. En la app, una casilla en la pantalla de resumen (el lugar queda marcado). Contrato: `GET /legal/politica-servicio-cancelacion`, `GET /aceptaciones/estado?tipo=servicio`, `POST /aceptaciones { tipo }`. El guard corre antes del caso de uso: un reintento idempotente tampoco pasaría sin aceptación (correcto).
- **Resolver el cliente:** `userId` sale de `@CurrentUser()` (JWT verificado, nunca del cuerpo).

### 2.7 RF-31 · borrado de un vehículo con servicios (HU03, commit propio)

En `eliminar` del repositorio de vehículos (`supabase-vehiculos.repositorio.ts`, hoy líneas ~312-320): si `errDelete.code === '23503'` → `ConflictException('Este vehículo tiene servicios asociados y no se puede eliminar')`; el resto sigue en 500. **Se detecta por el código, no por el texto.**

**Verificación antes de implementar:** PostgREST devuelve el `SQLSTATE` de Postgres en `error.code` (`23503` para violación de llave foránea), pero **no lo doy por hecho**: con la llave ya aplicada, la prueba `test:rls` intenta borrar (con la llave de servicio) un vehículo temporal que tiene un servicio temporal y **muestra qué devuelve `supabase-js`**. Si no fuera `23503`, te lo informo antes de escribir el cambio. El frontend no cambia: `perfil.tsx` ya muestra `mensajeDeError(err)` en el `Alert` del borrado.

## 3. Base de datos — migración PROPUESTA (no ejecutada)

### `supabase/migrations/20261005000200_hu06_servicios_vehiculo_fk.sql`

```sql
-- HU06 — Llave foránea servicios.vehiculo_id → vehiculos(id).
-- La base no la tiene (desfase con el repositorio): hoy se podría borrar un vehículo con servicios y
-- dejar servicios.vehiculo_id apuntando a la nada. Acción de borrado: NO ACTION (conserva el historial;
-- borrar un vehículo con servicios falla con el código 23503, que HU03 traduce a un 409).
-- Precondición verificada el 2026-10-04: vehiculos.id es llave primaria y servicios tiene 0 filas.
-- Idempotente: si la llave ya existe no hace nada; si hubiera filas huérfanas, falla con un mensaje claro
-- y no cambia nada.
begin;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'servicios_vehiculo_id_fkey'
      and conrelid = 'public.servicios'::regclass
  ) then
    if exists (
      select 1 from public.servicios s
      where not exists (select 1 from public.vehiculos v where v.id = s.vehiculo_id)
    ) then
      raise exception 'Hay servicios con vehiculo_id que no existe en vehiculos; corrígelos antes de crear la llave';
    end if;

    alter table public.servicios
      add constraint servicios_vehiculo_id_fkey
      foreign key (vehiculo_id) references public.vehiculos(id) on delete no action;
  end if;
end
$$;

commit;
```
- **Es la única migración de la HU06.** El `INSERT` desde el backend ya funciona sin cambios (trigger de precio, trigger de historial con `cambiado_por` nulo).
- La tabla se bloquea un instante al crear la llave; con 0 filas es inocuo.
- **Sin índice sobre `vehiculo_id`:** el borrado de un vehículo revisará `servicios` sin índice, lo que con pocas filas no importa. Si el volumen crece, se agrega `servicios_vehiculo_idx` en otra migración.
- **No se agregan `CHECK`** (fecha futura, largo de texto): las reglas son provisionales y viven en el backend; una `CHECK` en la base obligaría a una migración cada vez que Credilondon cambie un valor.
- Se aplica **en una puerta de aprobación** (tú la ejecutas en el SQL Editor). Las tareas que dependen de ella (prueba `test:rls` completa y RF-31) vienen después.

## 4. App (Expo Go)

### 4.1 Rutas y estado compartido

```
frontend/src/app/solicitar/
  _layout.tsx        ← Stack sin encabezado (cada pantalla usa FondoLavado)
  direccion.tsx      ← paso 1
  fecha-hora.tsx     ← paso 2
  resumen.tsx        ← paso 3 (confirmar)
  confirmacion.tsx   ← «Solicitud creada»
frontend/src/app/_layout.tsx     ← MODIFICAR: <Stack.Screen name="solicitar" /> dentro del guard conSesion y SolicitudProvider
frontend/src/app/(app)/reservar-lavado.tsx ← MODIFICAR: «Continuar» navega a /solicitar/direccion
```
(La HU05 mostraba «Siguiente paso: … (próximamente)»; ese texto y su estado `continuado` se reemplazan.)

```
frontend/src/features/servicios/
  domain/
    solicitud.ts        tipos: DatosSolicitud, ReglasSolicitud, ServicioCreado, CrearServicioReq
    validaciones.ts     validarDireccion, validarIndicaciones (mensajes en español; límites de las reglas)
    horario.ts          diasConFranjas(reglas), esFranjaValida(...), aHoraColombia(...), formatearFechaHora(...) — sin Intl
    idempotencia.ts     debeReutilizarId(error): true si no hubo respuesta, hubo tiempo agotado o 5xx
  application/
    SolicitudContext.tsx    estado en memoria (ver abajo)
  infrastructure/
    servicios.api.ts        + getReglas(), crearServicio(req)
    ubicacion.ts            pedirUbicacionUnaVez(): lectura única con expo-location
  presentation/
    SelectorFechaHora.tsx, ResumenSolicitud.tsx
```

**Estado compartido (`SolicitudProvider`, en memoria, dentro de `SeleccionLavadoProvider`):**
```ts
interface DatosSolicitud {
  direccion: string;
  indicaciones: string;
  coordenadas: { latitud: number; longitud: number } | null;   // una lectura
  fechaHoraRecogida: string | null;                             // instante UTC (ISO, «Z»)
}
// valor del contexto
{ datos, actualizar(parcial), idSolicitud, asegurarId(), renovarId(), servicioCreado, registrarCreado(s), limpiar() }
```
Se descarta al cerrar sesión o cambiar de usuario (mismo patrón derivado de `SeleccionLavadoProvider`) y con `limpiar()`. **No se escribe en disco.** Si la app se cierra a medias, se pierde (intencional).

**Guardia de la selección:** un hook `useExigirSeleccion()` en las pantallas 1 a 3 lleva a `/reservar-lavado` si `useSeleccionLavado().seleccion` es `null` (RF-13). `confirmacion` no la exige (ya se descartó): si no hay `servicioCreado`, vuelve al Home.

### 4.2 Pantallas

Todas usan `FondoLavado` con `encabezadoFijo` y `onVolver`, `tipografia`, y textos en español.

| Pantalla | Qué hace | Validaciones y estados |
|---|---|---|
| **1. Dirección** (`direccion`) | Campo «Dirección de recogida» (≤ 200), botón **«Usar mi ubicación actual»**, aviso «Usaremos tu ubicación actual como punto de recogida. Confirma que estás en esa dirección», campo amplio multilínea «Indicaciones de acceso (opcional)» con contador (≤ 500) | «Continuar» deshabilitado hasta tener dirección válida **y** coordenadas. Ubicación: cargando; ok («Ubicación guardada», se puede volver a pedir); permiso negado (mensaje + «Reintentar»; si no se puede volver a preguntar, «Abrir ajustes»); GPS apagado; tiempo agotado (15 s) |
| **2. Fecha y hora** (`fecha-hora`) | Pide `GET /servicios/reglas`; muestra **días** (solo los que tienen alguna franja válida) y **franjas** del día elegido; nota «Hora de Colombia» | Carga/error con «Reintentar». Solo ofrece opciones válidas calculadas con `ahoraUtc` del servidor. «Continuar» hasta elegir una franja |
| **3. Resumen** (`resumen`) | Al entrar pide **en paralelo** reglas y catálogo. Muestra tipo, precio (`formatearCop`), vehículo, dirección, fecha y hora (hora local), indicaciones, la nota «El vehículo se devolverá en la misma dirección» y «Editar» en dirección y en fecha/hora. Aquí iría la casilla de la HU28 | Si la franja elegida ya no cumple (plazo) → vuelve a `fecha-hora` con el mensaje, **sin llamar** a la API. Si el precio cambió → aviso «El precio de este lavado cambió» y muestra el vigente. Si el precio no es válido → «Precio no disponible» y no deja confirmar. «Confirmar solicitud» |
| **4. Confirmación** (`confirmacion`) | «Solicitud creada» con el resumen **tomado de la respuesta** (incluido el precio guardado), «Aún no hay un conductor asignado; te avisaremos cuando lo haya» y «Volver al inicio» (`router.replace('/')`) | Descarta selección, datos e identificador |

**Confirmar (pantalla 3):**
1. Una referencia (`useRef`) impide el doble envío además de deshabilitar el botón (el estado tarda un ciclo en reflejarse).
2. `asegurarId(datos, seleccion)` calcula la huella de los campos que viajan al backend y **reutiliza el UUID solo si la huella no cambió** (si cambió cualquier dato o la selección, genera uno nuevo con `expo-crypto`).
3. `crearServicio(...)` envía **solo** `id, tipoLavadoId, vehiculoId, direccion, latitud, longitud, fechaHoraRecogida, indicacionesAcceso`.
4. Éxito (201 o 200) → `registrarCreado(servicio)`, se descartan selección y datos, `router.replace('/solicitar/confirmacion')`.
5. Error: se muestra `mensajeDeError(error)`. Si `debeReutilizarId(error)` es verdadero (sin respuesta, tiempo agotado o 5xx) se **conserva el identificador** y todo lo escrito, con «Reintentar»; si el servidor **rechazó** (4xx) se llama `renovarId()` (no se creó nada). Un rechazo por la hora ofrece «Cambiar fecha y hora». El 401 lo resuelve el interceptor existente.

### 4.3 Fecha y hora (hora de Colombia, sin `Intl`)

- Todo se calcula con aritmética explícita sobre `ahoraUtc` del servidor y `utcOffsetMinutos` (−300): `local = utc + offset`, con `Date.UTC` y los `getUTC*`; no se usa la zona del celular.
- `diasConFranjas(reglas)`: para cada día dentro del horizonte que sea hábil, genera franjas cada `franjaMinutos` entre `desde` y `hasta` (incluida) y conserva solo las que cumplen `ahora + plazo ≤ franja ≤ ahora + horizonte`; los días sin franjas no se muestran.
- Se guarda `fechaHoraRecogida` como instante UTC ISO con `Z`; se muestra con `formatearFechaHora` («mar 6 oct · 4:30 p. m.») con nombres de días y meses escritos a mano.
- **Espejo del backend:** `esFranjaValida` (app) y `esHoraRecogidaValida` (backend) se prueban con **la misma tabla de casos** (ahora, franja → válido o no) para que no diverjan. La tabla vive en **un solo archivo** (`specs/HU06-solicitud-servicio/casos-hora-recogida.json`) que leen las pruebas de ambos paquetes, y exige segundos y milisegundos en cero.

### 4.4 Ubicación y configuración

- `ubicacion.ts`: `requestForegroundPermissionsAsync()` → `hasServicesEnabledAsync()` → `getCurrentPositionAsync({ accuracy: Balanced })` con tiempo máximo de 15 s. **Nada de `watchPositionAsync`, segundo plano ni geocodificación.** Devuelve coordenadas o un error tipado (`permiso_negado`, `no_puede_preguntar`, `gps_apagado`, `tiempo_agotado`) con mensajes en español. Las coordenadas no se registran.
- **Instalación (npm 11, versión que fija el SDK):** `npx npm@11 install expo-location@~57.0.20 expo-crypto@~57.0.3` (revisar que `package-lock.json` solo agregue esas dos).
- **`frontend/app.json`:** se agrega el plugin con el texto del permiso en español:
  ```json
  ["expo-location", { "locationWhenInUsePermission": "LavaCarTi usa tu ubicación una sola vez, cuando lo pides, para marcar el punto de recogida de tu servicio. No la seguimos ni la usamos en segundo plano." }]
  ```
  Ese texto aplica a las compilaciones propias; **en Expo Go el cuadro del sistema muestra el texto de Expo Go**, por eso la pantalla de dirección incluye su propio aviso explicativo antes de pedir el permiso.

## 5. Diagrama de secuencia

```mermaid
sequenceDiagram
    actor C as Cliente
    participant A as App (rutas /solicitar)
    participant API as Backend (guards + caso de uso)
    participant DB as Supabase (llave de servicio)

    C->>A: «Continuar» en Reservar lavado (selección de la HU05)
    A->>A: ¿hay selección? (si no, vuelve a reservar-lavado)
    C->>A: Paso 1: dirección, indicaciones y «Usar mi ubicación actual»
    A->>A: una lectura de ubicación (expo-location, en memoria)
    C->>A: Paso 2: fecha y hora
    A->>API: GET /servicios/reglas
    API-->>A: reglas + ahoraUtc del servidor
    A->>A: calcula días y franjas válidas (hora de Colombia)
    C->>A: Paso 3: resumen
    par En paralelo
        A->>API: GET /servicios/reglas
    and
        A->>API: GET /servicios/catalogo
    end
    A->>A: ¿la franja sigue válida? ¿cambió el precio?
    C->>A: «Confirmar solicitud» (botón deshabilitado, un solo envío)
    A->>API: POST /servicios {id, tipoLavadoId, vehiculoId, direccion, latitud, longitud, fechaHoraRecogida, indicaciones}
    API->>API: JWT → rol cliente → políticas
    API->>DB: cliente por user_id (id, rostro_verificado)
    alt Sin identidad verificada
        API-->>A: 403 «Verifica tu identidad…»
    else Identidad verificada
        API->>DB: ¿existe servicios.id = id?
        alt Existe y es del mismo cliente
            DB-->>API: servicio
            API-->>A: 200 mismo servicio (sin más validaciones)
        else Existe y es de otro cliente
            API-->>A: 409 genérico
        else No existe
            API->>DB: ¿vehículo del cliente? ¿tipo activo?
            API->>API: hora válida (plazo, horario, horizonte)
            API->>DB: ¿activas del cliente < 3?
            API->>DB: INSERT (sin precio; entrega = recogida; estado solicitado)
            Note over DB: trigger servicios_precio fija el precio del catálogo<br/>trigger servicios_historial crea el 1.er registro (cambiado_por nulo)
            DB-->>API: servicio con precio guardado
            API-->>A: 201 servicio
        end
    end
    alt Se perdió la respuesta (sin red, tiempo agotado o 5xx)
        A->>API: reintento con el MISMO id
        API->>DB: ¿existe servicios.id = id?
        DB-->>API: sí, del mismo cliente
        API-->>A: 200 el mismo servicio (no se duplica)
    end
    A->>A: descarta selección, datos e id
    A-->>C: Paso 4: «Solicitud creada» (resumen del servidor, aún sin conductor)
```

## 6. Plan de pruebas

**Backend (unitarias, Vitest)**
- `reglas-solicitud`: tabla de casos de `esHoraRecogidaValida` (día hábil/domingo, 7:00 y 17:00 incluidas, 17:30 no, 06:30 no, plazo de 2 h justo y 1 min antes, horizonte de 14 días, **segundos distintos de cero y milisegundos distintos de cero, p. ej. una franja válida con `.500` ms es inválida**, zona horaria fija) — **la misma tabla se usa en la app**.
- `CrearServicioUseCase`: sin identidad (403); sin perfil (403); **id existente del mismo cliente → 200 aun con el límite alcanzado, la hora vencida o el vehículo borrado** (un caso por cada una); id de otro cliente → 409; vehículo ajeno e inexistente → la misma respuesta 404; tipo inactivo/inexistente → 400; hora inválida → 400; límite → 409; creación → se llama a `crear` **sin `precio`** y con entrega = recogida y estado `solicitado`; `23505` con el mismo cliente → 200 y con otro → 409; error del trigger de precio → 400; error inesperado → 500; el `Logger` **no recibe** dirección, coordenadas ni indicaciones.
- `SupabaseServiciosRepositorio` (cliente Supabase simulado): consultas, conteo de activas, `INSERT` sin `precio`, mapeo de la fila a `ServicioCreado` (`precio` número, fechas ISO, `indicacionesAcceso` nulo), traducción de errores por código.
- RF-31: `eliminar` responde 409 cuando el error trae `code: '23503'` y 500 con cualquier otro; **no** depende del texto.

**Backend (e2e, `crearApp` con repositorio simulado)**
- `POST /servicios`: 201 con la forma exacta; 200 en reintento con el mismo `id`; **400 `El campo "precio" no está permitido`**; 400 por cada campo del DTO; 403 sin identidad verificada; 403 conductor y administrador; 403 sin rol; 403 con políticas pendientes; 401 sin token; 404 vehículo ajeno = inexistente (cuerpos idénticos); 400 tipo inactivo; 400 hora; 409 límite; 409 id de otro cliente; 500 con mensaje fijo.
- **Un e2e por cada caso de la regla del identificador** (RF-22): (a) existe y es del mismo cliente → 200 aunque se supere el límite, (b) aunque la hora ya no cumpla el plazo o el horario, (c) existe de otro cliente → 409 genérico, (d) no existe → se aplican las demás reglas.
- `GET /servicios/reglas`: 200 con la forma exacta y `ahoraUtc` del reloj inyectado; 403 para conductor y administrador.
- **Contrato con forma real (lección de la HU05):** la fila del `INSERT … RETURNING` capturada de la base real se usa como fixture para comprobar las claves exactas de la respuesta y que `precio` es un número.

**RLS (`npm run test:rls`, nuevo `probar-rls-hu06.mjs` encadenado)** — crea cuentas, clientes, vehículo y tipo inactivo temporales; **requiere tu confirmación para correrlo**:
1. Un cliente con su token **no puede insertar** en `servicios`; tampoco **actualizar ni borrar** los suyos; solo **ve los suyos** (el otro cliente ve 0).
2. Un INSERT con la llave de servicio **omitiendo `precio`** funciona y queda con el precio del catálogo.
3. Un INSERT mandando un **precio distinto** termina con el precio del catálogo.
4. Un tipo **inactivo** falla con «El tipo de lavado no existe o no está activo».
5. El historial tiene un registro `solicitado` con `cambiado_por` nulo; un `id` repetido falla con `23505` y no duplica el historial.
6. Con la llave foránea aplicada: borrar un vehículo con servicios devuelve el error **`23503`** (aquí se muestra qué entrega `supabase-js`; es la verificación previa de RF-31); sin la llave, la comprobación se omite con una nota.
7. Limpieza en orden (servicios, vehículo, clientes, tipos temporales, cuentas) y conteos finales en 0.

**App (Vitest, funciones puras)**
- `horario`: la misma tabla de casos del backend, generación de franjas y días, conversión y formato en hora de Colombia, cambio de día por el desfase de −5 h.
- `validaciones`: dirección (vacía, corta, larga, solo espacios) e indicaciones (vacías, 500 y 501).
- `idempotencia`: `debeReutilizarId` (sin respuesta, tiempo agotado, 500 → sí; 400, 404, 409 → no).
- `servicios.api` (cliente simulado): rutas y cuerpo de `crearServicio` (**sin `precio`**), `getReglas`; y la prueba de contrato con las respuestas reales.
- Los componentes se cubren con pruebas manuales (el repositorio no tiene pruebas de componentes).

**Manuales en Expo Go (celular físico, backend recompilado y reiniciado)** — lista completa en la tarea final: permiso de ubicación concedido/negado/GPS apagado; dirección corta y larga; indicaciones con contador; franjas (solo válidas, sin domingos, plazo de 2 h); cambio de hora entre pasos; precio cambiado entre resumen y confirmación; doble toque en «Confirmar»; **modo avión al confirmar y reintento** (un solo servicio en la base); límite de 3 activas; cliente sin identidad verificada; conductor/administrador sin acceso; confirmación y «Volver al inicio»; encabezado fijo; textos en ~320 dp; ningún «NaN» ni «undefined»; verificación en la base con una consulta de solo lectura (estado `solicitado`, precio del catálogo, historial).

## 7. Documentación que deja la HU06 (README, tarea final)

- **Contrato de la HU28:** `@RequiereAceptacion('servicio')` en `POST /servicios`, el mensaje del guard y la casilla en `resumen.tsx`; endpoints de `legal` y `aceptaciones`.
- **Supuestos:** entrega = recogida; coordenadas por una sola lectura de ubicación; sin zona geográfica; reglas provisionales.
- **Pendientes de Credilondon:** plazo mínimo (2 h), horario (lunes a sábado 7:00 a 17:00), horizonte (14 días), límite de activas (3), largos de texto (5 a 200 y 500), zona de servicio.
- **Para la HU33:** borrar un cliente elimina sus vehículos en cascada (`vehiculos_cliente_id_fkey ON DELETE CASCADE`), pero `servicios` no tiene cascada hacia clientes ni hacia vehículos; la eliminación de cuenta con servicios fallará hasta decidir qué pasa con ese historial.
- **Riesgos:** `conductor_ve_asignados_y_disponibles` (cualquier conductor verificado lee dirección, coordenadas e indicaciones de los servicios `solicitado` sin conductor; decisión del equipo y revisión legal) y `conductor_acepta_y_actualiza`; `cambiado_por` nulo en el primer registro del historial; sin `CHECK` en la base; límite de activas no atómico.
- **Orden de PR:** la HU06 se une a `develop` después de la HU05.
- Cómo correr y probar, y el recordatorio de recompilar el backend (`npm run build` y `docker restart lavacarti-backend`) tras cambiar su código.

## 8. Puntos que quedan para tu aprobación

1. **`GET /servicios/reglas` como una ruta aparte** (en vez de incluir las reglas en otra respuesta): sigue tu decisión, pero confirma el nombre.
2. **Sin límite de frecuencia (`throttle`) en `POST /servicios`:** el tope de 3 activas ya limita la creación, pero no los intentos rechazados. ¿Lo dejamos así en esta HU?
3. **Rechazos 4xx renuevan el identificador:** es la regla que adopté (garantiza que no se creó nada); afina RF-27, ya reflejado en `requirements.md`.
4. **Paso de la hora en el resumen:** la app vuelve a validar la franja con la hora del servidor antes de confirmar y, si ya no vale, regresa a `fecha-hora` sin llamar a la API (afina RF-29).
5. **`expo-crypto` y `expo-location`:** son las únicas dependencias nuevas, ambas incluidas en Expo Go.

## 9. Decisiones tomadas tras la aprobación del diseño (2026-10-04)

1. **`GET /servicios/reglas`:** nombre confirmado.
2. **Sin limitador propio en `POST /servicios`.** Verificado en el código: **no existe un limitador global**. `ThrottlerModule` está configurado con tres límites con nombre (`login`, `registro`, `didit_session`), que solo se aplican donde la ruta lleva `@UseGuards(ThrottlerGuard)` (login y registro de `auth`, y la sesión de licencia de `didit`); el comentario de `app.module.ts` lo dice («Solo aplican en las rutas con @UseGuards(ThrottlerGuard)»). Los guards globales son solo JWT, rol, políticas y aceptación. **No se desactiva nada** y `POST /servicios` queda sin límite de frecuencia más allá del tope de activas.
3. **Todo rechazo 4xx renueva el identificador** (incluido el 409 de `id` ajeno).
4. **La app revalida la franja con la hora del servidor** antes de confirmar.
5. **Dependencias:** `expo-location@~57.0.20` y `expo-crypto@~57.0.3` (versiones de `expo/bundledNativeModules.json`), con npm 11.20. Simulado sobre una copia del `package-lock.json`: se **agrega** `node_modules/expo-location` y `node_modules/expo-crypto` en la raíz, y se **quita** `node_modules/expo-auth-session/node_modules/expo-crypto`, que es la misma versión (`57.0.3`) que `expo-auth-session` ya traía anidada: al instalarla en la raíz solo se sube de nivel. Es decir, el único paquete realmente nuevo es `expo-location`.
6. **Ajuste A:** `esHoraRecogidaValida` y su espejo exigen segundos y milisegundos en cero; una única tabla de casos compartida (`casos-hora-recogida.json`) lo cubre, incluido el caso `.500` ms.
7. **Ajuste B:** el README incluye un SQL de limpieza para pruebas (pasa a `cancelado` los servicios activos de un cliente de prueba, sin borrar nada), que ejecuta Sofía.

## 10. Ampliación: consultar, editar y cancelar (diseño del 2026-10-05)

Cubre RF-32 a RF-49 de `requirements.md` §6 (aprobada con ajustes). **Fase 2 de la ampliación.** Lo único que queda abierto es el mecanismo de la cancelación en la base (§10.8), que depende de una consulta de solo lectura.

### 10.1 Decisiones de diseño

| # | Decisión |
|---|---|
| A-1 | **Una función pura por regla**, con el reloj inyectado, en un archivo nuevo del dominio: `evaluarEdicion(servicio, ahora)` y `evaluarCancelacion(servicio, ahora)`. La usan la lista, el detalle, `PATCH` y `cancelar`. La HU29 cambia solo `evaluarCancelacion`. |
| A-2 | **El backend decide y la app muestra:** cada servicio trae `acciones` calculadas con el reloj del servidor (RF-48). La app no usa el reloj del celular para permisos. |
| A-3 | **El POST de creación no cambia** (su contrato se probó con la fila real en T24). Lista y detalle usan una forma nueva, `ServicioDetalle`. |
| A-4 | **Lista y detalle no devuelven coordenadas** (mínimo de datos personales: la tarjeta no las necesita). La edición solo las envía cuando cambia la dirección (RF-37). |
| A-5 | **Escrituras solo con la llave de servicio**, con `UPDATE` condicionado (cliente, estado y plazo en el propio `WHERE`), nunca leer y luego escribir sin condición. |
| A-6 | **Editar y cancelar no llevan el gancho de la HU28**: la aceptación de la política se exige al crear, que es lo que dice el contrato de la HU32. |
| A-7 | **Edición de una pantalla** (no el asistente de tres pasos), que reutiliza los componentes y funciones de la creación. |

### 10.2 Reglas puras (`backend/src/servicios/domain/reglas-acciones.ts`)

```ts
type Decision = { permitido: true; motivo: null } | { permitido: false; motivo: string };
evaluarEdicion(s: { estado: string; fechaHoraRecogida: string }, ahora: Date): Decision
evaluarCancelacion(s: { estado: string; fechaHoraRecogida: string }, ahora: Date): Decision
limiteEdicion(ahora: Date): Date   // ahora + 2 h; lo usa también el WHERE del UPDATE
```
`faltan = fechaHoraRecogida − ahora`. El plazo es `REGLAS_SOLICITUD` (2 h, un solo lugar).

| Caso | `evaluarEdicion` | `evaluarCancelacion` |
|---|---|---|
| estado ≠ `solicitado` | no: «Este servicio ya no se puede editar» | no: «Este servicio ya no se puede cancelar desde la app» |
| `solicitado`, `faltan` ≥ 2 h (incluye exactamente 2 h) | sí | sí |
| `solicitado`, 0 ≤ `faltan` < 2 h | no: «Este servicio ya no se puede editar» | no: «No es posible cancelar sin penalización o cargo según la política del servicio» |
| `solicitado`, `faltan` < 0 (vencida, D-17) | no: «Este servicio ya no se puede editar» | **sí** (sin cobro) |

La prueba es una **tabla** con los bordes: exactamente 2 h, 2 h menos 1 ms, 0, −1 ms y cada estado. El caso «ya cancelado» no es una regla: lo resuelve el caso de uso con 200 (RF-43).

### 10.3 API

Todas con `@Roles('cliente')` de la clase y los guards globales. **Orden de rutas:** `reglas`, `catalogo` y `vehiculos` (GET) se declaran antes que `:id`. `:id` lleva `ParseUUIDPipe` (identificador mal formado → 400 «Identificador no válido»; bien formado pero ajeno o inexistente → 404 igual).

| Ruta | Qué hace | Respuestas |
|---|---|---|
| `GET /servicios?estado=activos\|historial` | Lista del cliente de la sesión; por omisión `activos` | 200 lista; 400 si `estado` es otro valor |
| `GET /servicios/:id` | Detalle | 200; 404 «Servicio no encontrado» |
| `PATCH /servicios/:id` | Edita dirección, coordenadas, fecha y hora, indicaciones | 200 con el detalle; 400 validación; 403; 404; 409 |
| `POST /servicios/:id/cancelar` | Cancela | 200 con el detalle (también si ya estaba cancelado); 403; 404; 409 |

**`ServicioDetalle` (lista y detalle):**
```ts
{ id, estado, tipoLavado: { id, nombre }, precio /*número*/,
  vehiculo: { id, placa, marca, linea },
  direccion, fechaHoraRecogida /*ISO UTC*/, indicacionesAcceso: string | null, creadoAt,
  acciones: { puedeEditar: boolean, motivoNoEditar: string | null,
              puedeCancelar: boolean, motivoNoCancelar: string | null } }
```
Sin cliente, conductor, lavadero ni coordenadas. Lectura: `servicios` con `tipos_lavado(nombre)` y `vehiculos(placa, marca, linea)` (relación posible gracias a la llave `servicios_vehiculo_id_fkey`). **Orden:** activos por `fecha_hora_recogida` ascendente; historial por `fecha_hora_recogida` descendente y luego `created_at` descendente. **Tope del historial: 50** (provisional; la paginación queda fuera de alcance).

**`PATCH` — cuerpo (`ActualizarServicioDto`):** `direccion?`, `latitud?`, `longitud?`, `fechaHoraRecogida?`, `indicacionesAcceso?`; mismas validaciones y mensajes que `CrearServicioDto`. Reglas del DTO:
- al menos un campo (si no, 400 «Indica al menos un dato para modificar»);
- `direccion`, `latitud` y `longitud` van **juntos o ninguno** (RF-37; 400 «Para cambiar la dirección envía también la ubicación»);
- `indicacionesAcceso` vacía la borra (se guarda nulo, como al crear);
- cualquier otro campo (`precio`, `estado`, `vehiculoId`, `tipoLavadoId`, `clienteId`…) → 400 `El campo "x" no está permitido` (`whitelist` + `forbidNonWhitelisted` globales, RF-16/RF-38).

### 10.4 Casos de uso

**`ListarServiciosUseCase(userId, filtro)` y `ObtenerServicioUseCase(userId, id)`:** resuelven el cliente por `userId` (cliente inexistente → 403 como al crear; **no** exigen identidad verificada, RF-45), leen, adjuntan `acciones` con `evaluarEdicion` / `evaluarCancelacion` y el `Reloj` inyectado, y devuelven `ServicioDetalle`. El detalle de un servicio ajeno o inexistente es **el mismo 404**.

**`ActualizarServicioUseCase(userId, id, dto)`:**
1. Cliente de la sesión + **identidad verificada** (403, como RF-19; aquí sí se exige).
2. Buscar el servicio del cliente; si no existe o es ajeno → 404.
3. `evaluarEdicion(servicio, reloj.ahora())`; si no permite → **409 «Este servicio ya no se puede editar»**.
4. Si viene `fechaHoraRecogida`: `esHoraRecogidaValida` de la creación → si no, 400 «La hora elegida ya no está disponible. Elige otra» (RF-40).
5. `repositorio.actualizar(...)`: `UPDATE servicios SET … WHERE id = :id AND cliente_id = :cliente AND estado = 'solicitado' AND fecha_hora_recogida >= :limiteEdicion RETURNING …`. **Cero filas → 409 con el mismo mensaje** (otro proceso cambió el estado o el plazo entre el paso 2 y el 5, RF-39). La condición de plazo usa `limiteEdicion(ahora)` de la misma función pura (una sola fuente).
6. Si cambió la dirección, el mismo `UPDATE` copia dirección y coordenadas a la **entrega** (D-4). No toca `precio`, `estado`, `created_at`, vehículo ni tipo. No escribe `updated_at`: lo mantiene el trigger `servicios_updated_at` (verificado en la base, §10.8).
7. Devuelve el detalle recalculado.

**`CancelarServicioUseCase(userId, id)`:**
1. Resuelve el cliente de la sesión (sin perfil de cliente → 403). **No exige identidad verificada** (RF-45): una persona siempre debe poder cancelar lo suyo.
2. Buscar el servicio del cliente; ajeno o inexistente → 404.
3. Si ya está `cancelado` → **200** con el detalle, sin escribir (RF-43).
4. `evaluarCancelacion(...)`; si no permite → **409 con el motivo** (el mensaje de RF-42 o el de estado).
5. Cancelar de forma atómica (mecanismo en §10.8): `estado = 'cancelado'`, `cancelado_at = ahora`, `cancelado_por = userId`, solo donde `estado = 'solicitado'`. **Cero filas:** se relee; si ahora está `cancelado`, 200 (la otra petición ganó); si no, 409 «Este servicio ya no se puede cancelar desde la app».
6. El trigger `registrar_cambio_estado` deja el registro en `historial_estados` (con `cambiado_por` nulo con la llave de servicio, D-11; el actor queda en `cancelado_por`).

**Por qué la regla de plazo no está en el `WHERE` de la cancelación:** el reloj avanza, así que se puede pasar de «permitido» a «bloqueado» entre la evaluación y el `UPDATE`: en el borde de las 2 h, una cancelación admitida al llegar puede completarse unos milisegundos después de cruzarlo. Es aceptable e inocuo (no hay cobro en esta HU y la diferencia es de milisegundos). Lo que sí puede cambiar de verdad entre pasos, el estado (por la HU08 más adelante), está en el `WHERE`. Moverle la hora a un servicio para eludir las 2 h tampoco funciona: editar exige 2 h o más (D-16).

### 10.5 Puerto y adaptador

Se agregan a `ServiciosRepositorio`:
```ts
listarDelCliente(clienteId: string, filtro: 'activos' | 'historial'): Promise<ServicioDetalleGuardado[]>;
buscarDetalle(id: string, clienteId: string): Promise<ServicioDetalleGuardado | null>;   // propio, o null
actualizar(datos: DatosActualizacion): Promise<ServicioDetalleGuardado | null>;          // null = cero filas
cancelar(datos: { id; clienteId; userId; ahora }): Promise<ServicioDetalleGuardado | null>;
```
`buscarDetalle` filtra por `id` **y** `cliente_id`: el ajeno y el inexistente son indistinguibles desde el repositorio. Los errores traen solo el código de la base, nunca dirección, coordenadas ni instrucciones (RNF-02). Se mantiene el límite de que ni logs ni mensajes llevan datos personales.

### 10.6 App (Expo Go)

```
frontend/src/app/servicios/
  _layout.tsx           ← Stack sin encabezado
  index.tsx             ← «Mis servicios» (pestañas Activos / Historial)
  [id]/index.tsx        ← detalle
  [id]/editar.tsx       ← editar reserva
frontend/src/app/_layout.tsx        ← MODIFICAR: Stack.Screen name="servicios" dentro del guard de sesión
frontend/src/app/(app)/index.tsx    ← MODIFICAR: acceso «Mis servicios» (opción acordada para el inicio)
frontend/src/features/servicios/
  domain/estados.ts                 NOMBRES_ESTADO de los 12 estados + nombreEstado() (confirmacion.tsx lo reutiliza)
  domain/detalle.ts                 tipos ServicioDetalle, Acciones, FiltroServicios
  infrastructure/servicios.api.ts   + listarServicios(filtro), getServicio(id), actualizarServicio(id, cambios), cancelarServicio(id)
  presentation/TarjetaServicio.tsx  tarjeta de resumen (vehículo, tipo, fecha/hora, dirección, estado)
```
Nombres en español: Solicitado, Conductor asignado, En camino a recoger tu vehículo, Inspección inicial, En camino al lavadero, En el lavadero, Lavado en proceso, Lavado terminado, En camino de regreso, Vehículo entregado, Finalizado, Cancelado; un estado desconocido se muestra tal cual.

| Pantalla | Qué hace | Estados y errores |
|---|---|---|
| **Mis servicios** | Dos pestañas. Carga con `useFocusEffect` (siempre al volver). Lista de `TarjetaServicio`; toque → detalle. Si el historial trae 50, muestra «Mostrando los últimos 50» | Cargando; vacío («Aún no tienes servicios activos» / «Tu historial está vacío»); error de red con «Reintentar» (sin tapar datos ya cargados, la lección de `bcc2afe`); 401 como en el resto |
| **Detalle** | Tarjeta completa + precio + indicaciones. **«Editar reserva»** solo si `acciones.puedeEditar`; si no y el servicio está activo, muestra `motivoNoEditar` como nota. **«Cancelar servicio»** visible mientras el servicio esté activo | 404 → vuelve a la lista con aviso; recarga al enfocar |
| **Cancelar** | Si `puedeCancelar`: `Alert` «¿Seguro que quieres cancelar?» con «Cancelar servicio» / «Volver»; al confirmar, `POST …/cancelar` y vuelve a la lista. Si no: `Alert` con `motivoNoCancelar` (la alerta de las 2 h) y no llama al servidor | Botón deshabilitado con indicador mientras envía; error de red con «Reintentar»; 409 → muestra el mensaje y refresca el detalle |
| **Editar** | Una pantalla: dirección (con «Usar mi ubicación actual»), `SelectorFechaHora` y indicaciones, con las mismas validaciones y los mismos componentes que la creación. Parte de los valores actuales. Cambiar la dirección exige pulsar «Usar mi ubicación actual» de nuevo (RF-37); si no cambió, no se envían dirección ni coordenadas. Solo envía lo que cambió | «Guardar» deshabilitado sin cambios válidos; error de red con «Reintentar» sin perder lo escrito; 409 → mensaje y vuelta al detalle refrescado; 400 de hora → mensaje en el selector |

Principios: **ninguna decisión con el reloj del celular** (el selector de fecha ya usa la hora del servidor de `GET /servicios/reglas`); no se persiste nada en disco; ningún texto del detalle sale de su casilla (RNF-06). Si la pantalla de editar duplicara más de unas pocas líneas de `direccion.tsx`, se extrae solo lo imprescindible (por ejemplo un hook de ubicación) sin cambiar el comportamiento de la creación, que está pendiente de las pruebas manuales T23.

### 10.7 Plan de pruebas de la ampliación

- **Dominio:** tabla de `reglas-acciones` (bordes de §10.2); una prueba comprueba que `limiteEdicion` y `evaluarEdicion` coinciden.
- **Casos de uso (unitarias):** lista y detalle (filtro, orden, `acciones`, ajeno = inexistente); actualizar (403 sin identidad verificada, 404, 409 por estado y por plazo, 400 de hora, dirección sin coordenadas, cero filas → 409, no toca precio/estado); cancelar (**funciona con identidad no verificada**; 3 caminos: normal, vencida, bloqueada < 2 h; ya cancelado → 200 sin escribir; carrera → releer).
- **DTO:** al menos un campo, dirección con coordenadas, campos prohibidos (`precio`, `estado`, `vehiculoId`…), indicaciones vacías.
- **Repositorio:** filtros y orden de las consultas, `WHERE` del `UPDATE` (cliente, estado, plazo), `updated_at`, solo códigos en los errores.
- **E2E:** rutas con guards (401, 403 conductor/administrador/sin rol/identidad no verificada/políticas), 404 idéntico, 409 con cada mensaje, 200 idempotente de cancelar, y un **contrato con la forma real** de `ServicioDetalle` (claves exactas, `precio` numérico, fechas ISO, sin `cliente_id` ni coordenadas), como se hizo en T24.
- **`test:rls` ampliado** (`probar-rls-hu06.mjs`, **puerta**: con confirmación antes de correrlo). Confirma con la base real, no solo por lectura del código: con su token, el cliente **no** puede `UPDATE` ni `DELETE` su propia fila por la API; con la llave de servicio sí se puede editar y cancelar (`proteger_campos_servicio` no bloquea); `updated_at` cambia solo por el trigger `servicios_updated_at`; el historial recibe el registro `cancelado` con `cambiado_por` nulo y `cancelado_por` con el usuario; una **comprobación informativa** del riesgo (un cliente con su token puede llamar `cancelar_servicio` sobre un servicio de prueba suyo, §10.9); y se limpia todo lo creado.
- **App:** `estados.ts`, funciones de `servicios.api.ts` (rutas, cuerpo solo con lo que cambió, nunca precio), una prueba que garantiza que los botones salen de `acciones` y no de la hora del celular.
- **Manuales (README):** cancelar con más de 2 h, con menos de 2 h (alerta), vencida; editar permitido y bloqueado; editar dirección sin pedir ubicación; modo avión en cada acción; iPhone y Android.

### 10.8 Mecanismo de cancelación (CERRADO con la consulta de solo lectura, 2026-10-05)

**Decisión: `UPDATE` atómico desde el backend con la llave de servicio (§10.4). No se reutiliza `cancelar_servicio`. No hay migración.**

| Hallazgo de la base | Consecuencia |
|---|---|
| `cancelar_servicio` depende de `es_cliente_de()` y `es_admin()`, que usan `auth.uid()` (nulo con la llave de servicio) | Con la llave de servicio respondería «No autorizado»: no sirve desde el backend |
| `proteger_campos_servicio` solo actúa si `es_usuario_app()` (`current_user` en `authenticated`, `anon`); `service_role` no cuenta | **No bloquea** el `UPDATE` del backend: sin migración |
| Existe el trigger `servicios_updated_at` | El backend **no** escribe `updated_at` |
| `registrar_cambio_estado` usa `auth.uid()` | El historial queda con `cambiado_por` nulo y el actor en `cancelado_por` (D-11) |

**Esto se confirma con una prueba real, no solo por lectura del código:** en el e2e (con el cliente de Supabase simulado solo se prueba la forma del `UPDATE`) y, sobre todo, en `test:rls` ampliado contra la base (T36, ejecución en la puerta T37).

### 10.9 Riesgos y pendientes de la ampliación

- **Conflicto con la política legal** (`legal/politica-servicio-cancelacion.md` y la HU29): con menos de 2 h el texto legal cobra la tarifa si hay conductor y no cobra si no lo hay; esta HU bloquea. Va al README como pendiente de Credilondon y del responsable legal; no se toca el documento legal.
- **Solicitud vencida cancelable sin cobro** (D-17): supuesto pendiente de Credilondon.
- **Historial limitado a 50** y sin paginación.
- **Estados posteriores a `solicitado`:** hoy ninguno se puede alcanzar sin HU08; editar y cancelar los rechazan con 409 y la lista los muestra con su nombre.
- **HU33:** un cliente con servicios cancelados sigue sin poder borrar su cuenta (sin cascada); ya está en el README.
- **Carga de la HU06:** `confirmacion.tsx` pasa a usar `domain/estados.ts` (cambio mínimo y con prueba).
- **Riesgo nuevo (para el README y la HU29):** `cancelar_servicio` tiene `EXECUTE` para `authenticated`, así que un cliente con su token puede cancelar su servicio directo por la API de Supabase, **saltándose el bloqueo de 2 h**. La función permite cancelar en `solicitado`, `conductor_asignado` y `en_camino_recogida`, y marca `cobro_desplazamiento` solo si hay conductor y faltan menos de 2 h (igual que la política legal; D-14 es más estricto). **No se cambia ni se revoca el permiso ahora.** La HU29 decide si revoca el permiso o reutiliza la función; **RF-42 vale para la ruta del backend, no para la base.** También es evidencia para el conflicto con la política legal.
- **Políticas pendientes (decidido):** el guard global bloquea también la cancelación y la edición; **no se usa `@PermitePoliticasPendientes()` en ninguna ruta de servicios**. Límite conocido para el README: quien tenga políticas pendientes debe aceptarlas antes de cancelar o editar.
