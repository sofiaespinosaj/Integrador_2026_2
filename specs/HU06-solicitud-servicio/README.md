# HU06 — Solicitud del servicio (dirección, hora e instrucciones)

Como cliente, quiero ingresar dirección, hora e instrucciones de acceso para coordinar la recogida sin contratiempos. **Must Have.** Ampliada el 2026-10-05: el cliente también **consulta, edita y cancela** sus solicitudes (ver «Consultar, editar y cancelar»).

- **Rama:** `feature/HU06-solicitud-servicio`, creada desde `feature/HU05-tipo-lavado` (`6fb4762`). Conserva el historial de la HU05 y el commit `987c174` de Santiago.
- **⚠ Orden de los PR: esta rama contiene la HU05 completa.** Un PR de esta rama a `develop` lleva la HU05 y la HU06 juntas; si la HU05 se une antes por su propio PR, la HU06 queda con solo sus commits. Si la HU05 cambia, se trae a esta rama con `git merge origin/feature/HU05-tipo-lavado` (nunca `rebase`).
- **Documentos:** [diagnostico.md](diagnostico.md) · [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md) · [casos-hora-recogida.json](casos-hora-recogida.json).

## Qué hace (y qué no)

El cliente, con la selección de la HU05 (tipo de lavado y vehículo), recorre cuatro pasos y **crea un servicio en estado `solicitado`**:

1. **Dirección** (`/solicitar/direccion`): dirección en texto, indicaciones de acceso (opcionales, hasta 500 caracteres) y «Usar mi ubicación actual» (una sola lectura, sin seguimiento).
2. **Fecha y hora** (`/solicitar/fecha-hora`): solo ofrece franjas válidas, calculadas con las reglas y la hora del **servidor**.
3. **Resumen** (`/solicitar/resumen`): tipo, precio vigente, vehículo, dirección, fecha y hora; confirma.
4. **Solicitud creada** (`/solicitar/confirmacion`): resumen tomado de lo que guardó el servidor.

**Fuera de alcance:** la política de servicio y su aceptación (HU28), el **cobro** de la tarifa de desplazamiento y su política (HU29; la cancelación en sí entra en esta HU), lavadero (HU07), conductor (HU08), pagos, chat, seguimiento GPS, reporte inicial (HU15), eliminación de cuenta (HU33) y entrega en otra dirección.

## API

Todas las rutas de `servicios`: JWT, **solo rol `cliente`**. Errores comunes: 401 sin sesión; 403 para conductor/administrador, sin rol o con políticas pendientes.

### `POST /servicios`

Cuerpo (es todo lo que viaja; **nunca precio**: cualquier otro campo → 400 `El campo "precio" no está permitido`):

```json
{
  "id": "uuid v4 generado por la app (idempotencia)",
  "tipoLavadoId": "uuid", "vehiculoId": "uuid",
  "direccion": "5 a 200 caracteres",
  "latitud": 5.0703, "longitud": -75.5138,
  "fechaHoraRecogida": "2026-10-07T12:00:00.000Z",
  "indicacionesAcceso": "opcional, hasta 500"
}
```

Respuesta (`ServicioCreado`): `{ id, estado, tipoLavado: { id, nombre }, precio, vehiculoId, direccion, latitud, longitud, fechaHoraRecogida, indicacionesAcceso | null, creadoAt }`. `precio` es un número: lo fija el trigger de la base con el del catálogo.

| Código | Cuándo |
|---|---|
| **201** | Servicio creado |
| **200** | Reintento: el `id` ya existe y es del mismo cliente (se devuelve ese servicio **sin aplicar otras reglas**) |
| 400 | Cuerpo inválido; hora fuera de plazo, horario u horizonte («La hora elegida ya no está disponible. Elige otra»); tipo inexistente o inactivo («El tipo de lavado no existe o no está disponible») |
| 403 | «Verifica tu identidad para solicitar un servicio» (sin `rostro_verificado`) y los de los guards |
| 404 | Vehículo inexistente **o ajeno** (misma respuesta: «No encontramos ese vehículo») |
| 409 | Límite de solicitudes activas; o `id` de **otro** cliente («No se pudo crear la solicitud. Intenta de nuevo», genérico) |
| 500 | «No pudimos crear tu solicitud. Intenta de nuevo» |

Orden de las reglas: cliente e identidad → **búsqueda del `id`** → vehículo → tipo → hora → límite → creación. El servicio se crea **solo desde el backend con la llave de servicio**; no existe ninguna política INSERT para clientes en `servicios`.

### `GET /servicios/reglas`

Reglas vigentes y la **hora del servidor** (`ahoraUtc`), para que la app no dependa del reloj del celular. Las constantes viven en un solo archivo: `backend/src/servicios/domain/reglas-solicitud.ts`.

### `DELETE /vehiculos/:id` (HU03, RF-31)

Si el vehículo tiene servicios asociados responde **409** «Este vehículo tiene servicios asociados y no se puede eliminar». Se detecta por el código de Postgres `23503` (verificado: `supabase-js` devuelve `23503` con la llave `servicios_vehiculo_id_fkey`).

## Consultar, editar y cancelar (ampliación del 2026-10-05)

Historia ampliada: «como cliente quiero crear, consultar, editar y cancelar mis solicitudes de reserva de lavado (dirección, fecha/hora e instrucciones de acceso)». Spec: [requirements.md](requirements.md) §6 (RF-32 a RF-49) y [design.md](design.md) §10.

**En la app** (cliente): el Home tiene el botón **«Mis servicios»** → `/servicios`:

- **Mis servicios** (`/servicios`): pestañas «Activos» (por hora de recogida, del más próximo al más lejano) e «Historial» (cancelados y finalizados, del más reciente al más antiguo; si trae 50 dice «Mostrando los últimos 50»). Tarjeta con tipo de lavado, estado, vehículo, fecha y hora, y dirección.
- **Detalle** (`/servicios/:id`): estado, tipo, precio, vehículo, dirección, recogida e indicaciones; «Editar reserva» y «Cancelar servicio».
- **Editar reserva** (`/servicios/:id/editar`): dirección (con «Usar mi ubicación actual»), fecha y hora e indicaciones. Es un `PATCH` con solo lo que cambió: **no usa el UUID ni la huella de idempotencia** de crear.

**Los botones y las alertas salen de `acciones`, que calcula el backend con su reloj**; la app no decide nada con la hora del teléfono (hay una prueba que lo vigila).

### Rutas

Todas: JWT, solo rol `cliente`, y los guards globales (incluido el de políticas pendientes: **ninguna ruta de servicios usa `@PermitePoliticasPendientes()`**). Un servicio ajeno y uno inexistente dan **el mismo 404** («Servicio no encontrado»); un identificador mal formado, 400 «Identificador no válido». Las rutas fijas (`catalogo`, `vehiculos`, `reglas`) se declaran antes que `:id`.

| Ruta | Qué hace | Identidad verificada |
|---|---|---|
| `GET /servicios?estado=activos\|historial` | Lista del cliente (por omisión `activos`; máximo 50) | No se exige |
| `GET /servicios/:id` | Detalle | No se exige |
| `PATCH /servicios/:id` | Edita `direccion` + `latitud` + `longitud` (juntas o ninguna), `fechaHoraRecogida`, `indicacionesAcceso` (vacío = borrar) | **Se exige** (403 «Verifica tu identidad…») |
| `POST /servicios/:id/cancelar` | Cancela (sin cuerpo) | **No se exige**: una persona siempre debe poder cancelar lo suyo |

Respuesta de lista, detalle, `PATCH` y cancelar (`ServicioDetalle`): `{ id, estado, tipoLavado: { id, nombre }, precio, vehiculo: { id, placa, marca, linea }, direccion, fechaHoraRecogida, indicacionesAcceso | null, creadoAt, acciones: { puedeEditar, motivoNoEditar, puedeCancelar, motivoNoCancelar } }`. **Sin coordenadas, cliente, conductor ni lavadero.** El `POST /servicios` de crear no cambió.

| Código | Cuándo |
|---|---|
| 200 | Lista, detalle, edición y cancelación (la cancelación también devuelve **200**, no 201, y es repetible: un servicio ya cancelado devuelve el mismo servicio sin duplicar el historial) |
| 400 | Cuerpo inválido; campo no permitido (`El campo "precio" no está permitido`, también `estado`, `vehiculoId`, `tipoLavadoId`…); dirección sin coordenadas o al revés («Para cambiar la dirección envía también la ubicación»); cuerpo vacío («Indica al menos un dato para modificar»); hora nueva que no cumple las reglas de crear |
| 403 | Guards (conductor/administrador, sin rol, políticas pendientes); al editar, identidad sin verificar |
| 404 | Servicio ajeno o inexistente |
| 409 | **Editar:** «Este servicio ya no se puede editar». **Cancelar:** «No es posible cancelar sin penalización o cargo según la política del servicio» (faltan menos de 2 h) o «Este servicio ya no se puede cancelar desde la app» (otro estado) |

### Reglas (una función pura por regla)

Viven en `backend/src/servicios/domain/reglas-acciones.ts` (`evaluarEdicion`, `evaluarCancelacion`, `limiteEdicion`, con el reloj como argumento): las usan la lista, el detalle y las rutas, y **la HU29 cambia `evaluarCancelacion` (cobro de la tarifa en lugar de bloqueo) sin tocar pantallas**.

| Situación (`solicitado`) | Editar | Cancelar |
|---|---|---|
| Faltan 2 h o más (**inclusive**) | Sí | Sí |
| Faltan menos de 2 h y la hora aún no pasó | No | **No** (alerta de cargo; 409) |
| La hora de recogida **ya pasó** (solicitud vencida) | No | **Sí**, sin cobro (nunca hubo servicio; así no queda ocupando un cupo) |
| Cualquier otro estado | No | No (409; lo definirá la HU29) |

- **Editar exige 2 h o más hasta la recogida actual** (además del estado), para no eludir la regla de cancelación moviendo la hora y cancelando después. La hora **nueva** cumple las mismas reglas que al crear.
- El vehículo y el tipo de lavado **no se editan** (para cambiarlos, se cancela y se crea otra solicitud). La entrega sigue igual a la recogida.
- **Mecanismo:** `UPDATE` atómico con la llave de servicio; el `WHERE` incluye cliente y estado `solicitado` (y, al editar, el plazo). Cero filas → 409. En el borde de las 2 h una cancelación admitida puede completarse unos milisegundos después de cruzarlo: es aceptable e inocuo. El historial queda con `cambiado_por` nulo (llave de servicio) y el actor en `cancelado_por`; `updated_at` lo mueve el trigger `servicios_updated_at` (el backend no lo escribe). No se reutiliza `cancelar_servicio` (depende de `auth.uid()`, nulo con la llave de servicio) y **no hay migración nueva**.
- **Límite conocido (decisión del equipo): quien tenga políticas pendientes debe aceptarlas antes de cancelar o editar.** Es la regla global de la HU32 y la app ya lleva a la pantalla de aceptación antes de cualquier acción.

## Valores provisionales, pendientes de Credilondon

Son constantes de **un solo archivo** (`reglas-solicitud.ts`). Si cambian, hay que actualizar también `reglasSupuestas` de `casos-hora-recogida.json` (la prueba lo exige).

| Regla | Valor provisional |
|---|---|
| Plazo mínimo de anticipación | 2 horas |
| Horario de recogida (hora de Colombia) | lunes a sábado, 7:00 a 17:00 (la última recogida es a las 17:00), franjas de 30 minutos |
| Horizonte máximo | 14 días |
| Máximo de solicitudes activas por cliente | 3 (activas = todos los estados menos `servicio_finalizado` y `cancelado`) |
| Largo de la dirección / de las indicaciones | 5 a 200 / hasta 500 caracteres |
| Zona de servicio | sin restricción geográfica (la dirección es texto libre) |
| Cancelar y editar | 2 horas o más (inclusive) hasta la recogida; solicitud vencida cancelable sin cobro; lista limitada a 50 |

## Supuestos

- **Dirección de entrega = dirección de recogida.** El esquema exige ambas y el backlog pide una; el backend copia la recogida a la entrega. Una entrega en otra dirección sería otra HU.
- **Coordenadas por «Usar mi ubicación actual»:** una sola lectura, en primer plano, por acción de la persona; las columnas son `NOT NULL`, así que **sin permiso de ubicación no se crea la solicitud**. No hay seguimiento ni geocodificación (los textos de `legal/` no declaran ningún proveedor de mapas). La persona debe estar en el lugar de recogida.
- **Hora de Colombia (UTC-5, sin horario de verano)** en pantalla; el servidor guarda UTC (`timestamptz`).
- **Nada se guarda en el teléfono:** los datos de la solicitud viven solo en memoria.
- Los textos «te avisaremos cuando lo haya» de la confirmación prometen un aviso que **todavía no existe** (es de la HU08).

## Contrato para la HU28 (política de servicio)

La HU28 debe agregar la aceptación previa **antes de publicar**, sin reescribir esta HU:

1. **Backend:** `@RequiereAceptacion('servicio')` en `crear` de `servicios.controller.ts` (hay un comentario marcando el lugar) y un mensaje para `servicio` en `MENSAJES` de `backend/src/legal/presentation/requiere-aceptacion.guard.ts` (hoy solo tiene el de `biometria`; sin él cae en «Debes aceptar este documento para continuar»). El guard corre antes del caso de uso: un reintento idempotente tampoco pasa sin aceptación (es lo correcto).
2. **App:** una casilla «Acepto la política de servicio y cancelación» en `frontend/src/app/solicitar/resumen.tsx` (hay un comentario en el lugar y `puedeConfirmar` es donde se suma su estado).
3. **Endpoints** (ya existen, contrato de HU32): `GET /legal/politica-servicio-cancelacion`, `GET /aceptaciones/estado?tipo=servicio` y `POST /aceptaciones { tipo: 'servicio' }`.

## Para la HU33 (eliminación de cuenta)

Borrar un cliente **elimina sus vehículos en cascada** (`vehiculos_cliente_id_fkey ON DELETE CASCADE`), pero **`servicios` no tiene cascada** hacia clientes ni hacia vehículos (`servicios_cliente_id_fkey` y `servicios_vehiculo_id_fkey` son `NO ACTION`). **La eliminación de una cuenta con servicios fallará** hasta decidir qué pasa con ese historial (conservarlo anonimizado, borrarlo o impedir la eliminación).

## Riesgos y notas conocidas

- **Privacidad (decisión del equipo y revisión legal): `conductor_ve_asignados_y_disponibles`** permite que **cualquier conductor verificado lea dirección, coordenadas e indicaciones de acceso de todos los servicios en `solicitado` sin conductor**. Es insumo para la HU07/HU08; no se modificó en esta HU.
- **`conductor_acepta_y_actualiza`:** cualquier conductor verificado puede hacer `UPDATE` de un servicio `solicitado` sin conductor (con `with_check` de que quede como su conductor); sin lógica de negocio en el backend, la aceptación se podría hacer directamente por la API de Supabase. Es tema de la HU08.
- **`cambiado_por` queda nulo** en el primer registro de `historial_estados`: el trigger usa `auth.uid()`, que es nulo con la llave de servicio. Aceptado, sin migración.
- **Sin `CHECK` en la base:** la base no valida fecha, largo de texto ni coordenadas; todo depende del backend.
- **El límite de activas no es atómico:** dos solicitudes **distintas** simultáneas podrían dejar un servicio más que el límite.
- **Sin limitador de frecuencia en `POST /servicios`:** no hay un limitador global (solo `@UseGuards(ThrottlerGuard)` en login, registro y sesión de licencia); el tope de activas limita la creación pero no los intentos rechazados.
- **Permisos amplios por defecto de Supabase** (`anon` y `authenticated` con todos los privilegios, incluido `TRUNCATE`, sobre `servicios` e `historial_estados`): lo que protege es RLS (la API de Supabase no expone `TRUNCATE`).
- **Android 12 o superior: ubicación aproximada.** La persona puede conceder solo la ubicación aproximada (`permiso.android.accuracy === 'coarse'`); la app la acepta como válida y el punto de recogida quedaría impreciso (la dirección en texto sigue siendo lo que ve el conductor). Pendiente de decidir si se exige la precisa o se avisa; importa para la asignación por distancia de la HU08.
- **Texto del permiso de ubicación:** el de `app.json` aplica a compilaciones propias; en **Expo Go** el cuadro del sistema muestra el texto de Expo Go, por eso la pantalla de dirección explica antes el uso.
- Pendientes previos de la HU05 que siguen: el OCR de cédula apunta a un endpoint que ya no existe, y el e2e `429 en el registro número 11…` ya fallaba en `develop`.

- **Riesgo de `cancelar_servicio` (para la HU29):** la función de la base tiene `EXECUTE` para `authenticated`. En `solicitado` no hay conductor, así que cancelar por la API con menos de 2 h **no genera cobro** (coincide con el documento legal), pero **sí se salta el bloqueo de 2 h de la HU06 (D-14)**. Comprobado contra la base real (`test:rls`, comprobación informativa): con su token, un cliente canceló un servicio con recogida en 1 h (estado `cancelado`, `cobro_desplazamiento` falso). La función permite cancelar en `solicitado`, `conductor_asignado` y `en_camino_recogida`, y marca `cobro_desplazamiento` solo si hay conductor y faltan menos de 2 h. **No se cambió ni se revocó el permiso.** La HU29 decide cuál regla gana y si se cierra el `EXECUTE` para clientes. **RF-42 (el bloqueo de 2 h) vale para la ruta del backend, no para la base.**
- **Conflicto con la política legal (pendiente de Credilondon y del responsable legal):** `legal/politica-servicio-cancelacion.md` dice que con menos de 2 h **y sin conductor asignado no hay cobro** (y que con conductor se cobra la tarifa de desplazamiento). La HU06 (D-14) **bloquea** la cancelación con menos de 2 h, más estricto que el texto legal y que la propia base (que solo cobra con conductor). La HU29 permitirá cancelar pagando la tarifa. **No se tocó el documento legal.**
- **Solicitud vencida cancelable sin cobro (supuesto pendiente de Credilondon):** si la hora de recogida ya pasó y el servicio sigue en `solicitado`, el cliente puede cancelarlo; así no queda atrapado en el límite de 3 activas.
- **Historial limitado a 50** y sin paginación (provisional). La lista de activos también se limita a 50, pero la app solo lo avisa en el historial.
- **Políticas pendientes:** editar y cancelar quedan bloqueadas con 403 hasta aceptarlas (ver arriba).

## Base de datos

- **Migración de esta HU:** `supabase/migrations/20261005000200_hu06_servicios_vehiculo_fk.sql` (llave foránea `servicios_vehiculo_id_fkey` → `vehiculos(id)`, `NO ACTION`, idempotente). **Ya aplicada por Sofía el 2026-10-04.** Es la única, **también para consultar, editar y cancelar**: esos `UPDATE` funcionan con la llave de servicio sin tocar la base (`proteger_campos_servicio` solo actúa con tokens de `authenticated` y `anon`; comprobado con `test:rls`).
- `fijar_precio_servicio` (BEFORE INSERT) copia el precio del tipo **activo** y sobrescribe cualquier precio recibido; si el tipo no existe o está inactivo lanza `El tipo de lavado no existe o no está activo`.
- Pruebas contra la base real: `npm run test:rls` encadena HU32, HU05 y HU06 (cuentas y filas temporales que borra al terminar). La parte de la HU06 incluye las escrituras del backend para editar y cancelar, `updated_at` por trigger, el historial con `cambiado_por` nulo y la comprobación informativa de `cancelar_servicio`.

## Cómo correrlo y probarlo

Backend (desde `backend/`): `npm test`, `npm run test:e2e` (hay 1 fallo previo: el 429 del registro), `npm run lint`, `npm run build` y, con Docker, **`docker restart lavacarti-backend`** (el contenedor monta `./backend/dist`: sin recompilar, el celular habla con la compilación anterior; si el contenedor arranca después del build ya trae las rutas nuevas). `npm run test:rls` solo con confirmación (escribe filas temporales).

App (desde `frontend/`): `npx tsc --noEmit`, `npm test`, `npx expo lint`. Dependencias nuevas (npm 11): `expo-location` y `expo-crypto`; hay que correr `npx npm@11 install` y reiniciar Expo (`npx expo start --clear`).

### Pruebas manuales en Expo Go (celular físico, con el backend recompilado y reiniciado)

1. Cliente con identidad verificada y al menos un vehículo: Reservar lavado → elegir vehículo y tipo → **Continuar** pasa a «Dirección de recogida» (ya no dice «próximamente»).
2. **Ubicación:** concederla; negarla (aparece el mensaje y «Reintentar»; si el sistema ya no deja preguntar, «Abrir ajustes»); con el GPS apagado; «Continuar» solo se habilita con dirección válida y ubicación.
3. **Dirección e indicaciones:** una dirección corta («Cra1») muestra el error; el contador de indicaciones marca 500; las indicaciones son opcionales.
4. **Fecha y hora:** solo se ven días y franjas válidas (sin domingos, la primera franja de hoy respeta las 2 h); «Las horas son de Colombia».
5. **Resumen:** muestra tipo, precio (`$ 45.000`), vehículo, dirección, fecha y hora, y la nota de entrega. Cambiar el precio en la base entre el resumen y la confirmación muestra el aviso y «Entendido, seguir».
6. **Confirmar:** crea **un solo** servicio (doble toque incluido) y lleva a «Solicitud creada» con el precio guardado.
7. **Modo avión:** llega al resumen con todo cargado, activa el modo avión y confirma → «No se pudo conectar con el servidor» **en el resumen** y «Reintentar»; al recuperar la red y reintentar se crea **un solo servicio**. Si editas algo antes de reintentar, se crea uno nuevo con ese dato.
8. **Límite:** a la cuarta solicitud activa, el aviso «Ya tienes 3 solicitudes activas…» (usa el SQL de limpieza de abajo para seguir probando).
9. **Roles:** conductor y administrador no acceden; un cliente sin identidad verificada recibe 403.
10. **Salir de la confirmación:** «Volver al inicio»; el botón atrás de Android y el gesto de iOS llevan al inicio y no crean otro servicio.
11. **Interfaz:** encabezado fijo al desplazar; ningún texto se sale en una pantalla de ~320 dp; nunca «NaN» ni «undefined».
12. **Base (solo lectura):** el servicio quedó en `solicitado`, con el precio del catálogo y un registro en `historial_estados`.

**Android:** el código se revisó contra el código nativo de `expo-location` (los errores de Android llevan códigos `ERR_*`, ya traducidos) y el bundle de Android compila, pero no se probó en un dispositivo desde el entorno de desarrollo: probar los puntos 2, 7, 10 y 11 en un Android real.

### Pruebas manuales de consultar, editar y cancelar (T42)

En iPhone y en Android real, con el backend recompilado y reiniciado:

1. **Lista:** el Home muestra «Mis servicios»; «Activos» muestra los servicios por hora de recogida; «Historial» los cancelados y finalizados; los vacíos dicen «Aún no tienes servicios activos» / «Tu historial está vacío».
2. **Tarjeta y detalle:** la tarjeta trae tipo, estado, vehículo, fecha y hora de Colombia y dirección; el detalle suma precio e indicaciones; nunca coordenadas, «NaN» ni «undefined».
3. **Cancelar con más de 2 h:** pide «¿Seguro que quieres cancelar?»; al confirmar pasa a «Historial» y libera un cupo (se puede crear otra solicitud con 3 activas).
4. **Cancelar con menos de 2 h:** sale la alerta «No es posible cancelar sin penalización o cargo según la política del servicio» y el servicio sigue activo.
5. **Solicitud vencida:** con la hora de recogida en el pasado, «Cancelar servicio» sí cancela (sin alerta de cargo) y «Editar reserva» no aparece. Para prepararla, ver la consulta de abajo (solo con un servicio de tu cuenta de prueba).
6. **Editar:** cambiar solo la hora, solo las indicaciones (incluso dejarlas vacías) y la dirección. Con la dirección cambiada, «Guardar» no se activa hasta pulsar «Usar mi ubicación actual». Sin cambios, «Guardar» está desactivado.
7. **Editar bloqueado:** con una recogida a menos de 2 h no aparece «Editar reserva» y se ve el motivo del servidor.
8. **Modo avión:** al guardar y al cancelar, el mensaje de conexión con «Reintentar» / «Reintentar cancelación», sin perder lo escrito.
9. **Doble toque** en «Guardar» y en «Cancelar servicio»: una sola petición.
10. **Reloj del teléfono:** con la hora del teléfono adelantada o atrasada, los botones y las alertas siguen lo que dice el servidor.
11. **Android:** el botón atrás desde el detalle y la edición; el teclado no tapa el campo de indicaciones; nada se sale de la pantalla.
12. **Políticas pendientes:** con políticas por aceptar, editar y cancelar responden 403 (la app lleva a la pantalla de aceptación).

**Consulta para preparar una solicitud vencida (solo para pruebas; ejecútala tú sobre un servicio de tu cuenta de prueba):** crea un servicio con la app, copia su `id` y cambia el correo.

```sql
-- 1) Vista previa: debe devolver UNA fila (tu servicio, en «solicitado»).
select s.id, s.estado, s.fecha_hora_recogida
from public.servicios s
where s.id = '00000000-0000-0000-0000-000000000000'
  and s.cliente_id = (select id from public.clientes where correo = 'cliente-de-prueba@ejemplo.com')
  and s.estado = 'solicitado';

-- 2) Solo si la vista previa devolvió UNA fila: deja la hora de recogida 3 horas en el pasado.
update public.servicios
set fecha_hora_recogida = now() - interval '3 hours'
where id = '00000000-0000-0000-0000-000000000000'
  and cliente_id = (select id from public.clientes where correo = 'cliente-de-prueba@ejemplo.com')
  and estado = 'solicitado';
```

### SQL de limpieza para pruebas

**Solo para cuentas de prueba.** Ahora la app cancela de a un servicio (con las reglas de 2 h), pero este SQL sigue sirviendo para limpiar varios de golpe cuando el límite de 3 activas bloquea las pruebas, o servicios que la app no deja cancelar (por ejemplo, con menos de 2 h). Pasa a `cancelado` los servicios activos de **un** cliente de prueba (no borra nada; el historial registra el cambio). La vista previa y el `UPDATE` resuelven el cliente con la misma subconsulta (`clientes.correo`).

```sql
-- 1) Vista previa (cambia el correo por el del cliente de prueba):
select s.id, s.estado, s.created_at
from public.servicios s
where s.cliente_id = (select id from public.clientes where correo = 'cliente-de-prueba@ejemplo.com')
  and s.estado not in ('servicio_finalizado', 'cancelado');

-- 2) Cancelar (no borra filas):
update public.servicios
set estado = 'cancelado', cancelado_at = now()
where cliente_id = (select id from public.clientes where correo = 'cliente-de-prueba@ejemplo.com')
  and estado not in ('servicio_finalizado', 'cancelado');
```

## Estado de las pruebas al cierre (2026-10-05)

Resultados reales de la revisión final (T26):

| Qué | Resultado |
|---|---|
| Backend: `npm run build` y `tsc` | Limpios |
| Backend: pruebas unitarias | 510 en 32 archivos, todas en verde |
| Backend: e2e | 229 de 230; **solo falla el 429 del registro número 11, que ya fallaba antes** (HU01/HU05) |
| Backend: lint | 3 advertencias, las mismas de antes (sin nuevas) |
| App: `tsc` | Limpio |
| App: pruebas | 273 en 24 archivos, todas en verde |
| App: lint | 3 errores y 7 advertencias, **los mismos de antes** (HU03/OCR/legal; sin nuevos) |
| App: bundle de Android | Compila (`npx expo export --platform android`) |
| `npm run test:rls` (2026-10-05) | HU32 15/15, HU05 22/22, **HU06 39/39**; limpieza en 0 (servicios, historial, vehículos, clientes, tipos temporales y cuentas de Auth) |
| Pruebas manuales en el celular (T23 y T42) | Confirmadas por Sofía el 2026-10-05 («las pruebas funcionaron»); sin detalle por caso en esta nota |

Qué se comprobó contra la base real con `test:rls` (sin migración nueva): el `UPDATE` de editar y el de cancelar con la llave de servicio funcionan; `updated_at` lo mueve el trigger; el historial recibe «cancelado» con `cambiado_por` nulo y el actor queda en `cancelado_por`; con su token el cliente no puede editar, cancelar, deshacer una cancelación ni borrar; borrar un vehículo con servicios devuelve `23503`.

### Lo que sigue pendiente (no lo resuelve esta HU)

- **Credilondon / responsable legal:** los valores provisionales (plazo de 2 h, horario, horizonte, límite de 3 activas, textos); el **conflicto del bloqueo de 2 h con la política de servicio y cancelación**; y la **solicitud vencida cancelable sin cobro**.
- **HU29:** qué regla gana (bloqueo o cobro) y si se cierra el `EXECUTE` de `cancelar_servicio` para clientes.
- **Android 12 o superior:** decidir si se exige la ubicación precisa o solo se avisa de la aproximada; probar en un Android real los puntos 2, 7, 10 y 11 de la lista de creación y los de T42 si no se hizo.
- **Heredado:** OCR de cédula con endpoint inexistente; el e2e del 429; 500 de Didit por cédula repetida y fallo de inserción en `verificaciones_rostro` (diagnosticados, sin arreglar: van en una rama aparte desde `develop`).
- **HU33:** la eliminación de cuenta con servicios fallará hasta decidir qué pasa con ese historial.

### Qué avisar al equipo

1. Esta rama contiene la HU05 completa: un PR a `develop` lleva la HU05 y la HU06; si la HU05 se une antes, el PR de la HU06 queda con solo sus commits.
2. **La migración de la llave foránea de `servicios.vehiculo_id` ya está aplicada** en la base compartida (único cambio de esquema).
3. `DELETE /vehiculos/:id` responde **409** si el vehículo tiene servicios (cambio mínimo en HU03).
4. Dependencias nuevas de la app: `expo-location` y `expo-crypto` → `npx npm@11 install` y `npx expo start --clear`.
5. **Recompilar el backend** (`npm run build`) y reiniciar el contenedor (`docker restart lavacarti-backend`): el contenedor monta `./backend/dist`.
6. Rutas nuevas: `GET /servicios`, `GET /servicios/:id`, `PATCH /servicios/:id`, `POST /servicios/:id/cancelar`; en la app, «Mis servicios» en el Home.
7. **Cancelar no exige identidad verificada; editar sí.** Quien tenga políticas pendientes debe aceptarlas antes de cancelar o editar.
8. Riesgo de `cancelar_servicio` (EXECUTE para clientes: salta el bloqueo de 2 h) y conflicto con la política legal: **pendientes de Credilondon, del responsable legal y de la HU29**.
9. Límite de 3 solicitudes activas durante las pruebas; el SQL de limpieza de este README sirve para seguir probando con una cuenta de prueba.
10. Riesgos de las políticas de conductor (`conductor_ve_asignados_y_disponibles` y `conductor_acepta_y_actualiza`): sin tocar, para la HU07/HU08.
