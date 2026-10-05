# HU06 — Solicitud del servicio (dirección, hora e instrucciones)

Como cliente, quiero ingresar dirección, hora e instrucciones de acceso para coordinar la recogida sin contratiempos. **Must Have.**

- **Rama:** `feature/HU06-solicitud-servicio`, creada desde `feature/HU05-tipo-lavado` (`6fb4762`). Conserva el historial de la HU05 y el commit `987c174` de Santiago.
- **⚠ Orden de los PR: la HU06 se une a `develop` DESPUÉS de la HU05.** Si se uniera antes, arrastraría los commits de la HU05. Si la HU05 cambia, se trae a esta rama con `git merge origin/feature/HU05-tipo-lavado` (nunca `rebase`).
- **Documentos:** [diagnostico.md](diagnostico.md) · [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md) · [casos-hora-recogida.json](casos-hora-recogida.json).

## Qué hace (y qué no)

El cliente, con la selección de la HU05 (tipo de lavado y vehículo), recorre cuatro pasos y **crea un servicio en estado `solicitado`**:

1. **Dirección** (`/solicitar/direccion`): dirección en texto, indicaciones de acceso (opcionales, hasta 500 caracteres) y «Usar mi ubicación actual» (una sola lectura, sin seguimiento).
2. **Fecha y hora** (`/solicitar/fecha-hora`): solo ofrece franjas válidas, calculadas con las reglas y la hora del **servidor**.
3. **Resumen** (`/solicitar/resumen`): tipo, precio vigente, vehículo, dirección, fecha y hora; confirma.
4. **Solicitud creada** (`/solicitar/confirmacion`): resumen tomado de lo que guardó el servidor.

**Fuera de alcance:** la política de servicio y su aceptación (HU28), cancelación y tarifa de desplazamiento (HU29), lavadero (HU07), conductor (HU08), pagos, chat, seguimiento GPS, reporte inicial (HU15), eliminación de cuenta (HU33), entrega en otra dirección y la lista «Mis servicios».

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

## Base de datos

- **Migración de esta HU:** `supabase/migrations/20261005000200_hu06_servicios_vehiculo_fk.sql` (llave foránea `servicios_vehiculo_id_fkey` → `vehiculos(id)`, `NO ACTION`, idempotente). **Ya aplicada por Sofía el 2026-10-04.** Es la única; el `INSERT` funciona sin más cambios (trigger de precio y de historial).
- `fijar_precio_servicio` (BEFORE INSERT) copia el precio del tipo **activo** y sobrescribe cualquier precio recibido; si el tipo no existe o está inactivo lanza `El tipo de lavado no existe o no está activo`.
- Pruebas contra la base real: `npm run test:rls` encadena HU32, HU05 y HU06 (cuentas y filas temporales que borra al terminar).

## Cómo correrlo y probarlo

Backend (desde `backend/`): `npm test`, `npm run test:e2e` (hay 1 fallo previo: el 429 del registro), `npm run lint`, `npm run build` y, con Docker, **`docker restart lavacarti-backend`** (el contenedor monta `./backend/dist`: sin recompilar, el celular habla con la compilación anterior). `npm run test:rls` solo con confirmación (escribe filas temporales).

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

### SQL de limpieza para pruebas

**Solo para cuentas de prueba.** Antes de la HU29 no hay cancelación ni lista de servicios, y el límite de 3 activas bloquea las pruebas. Pasa a `cancelado` los servicios activos de **un** cliente de prueba (no borra nada; el historial registra el cambio). La vista previa y el `UPDATE` resuelven el cliente con la misma subconsulta (`clientes.correo`).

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

## Estado de las pruebas al cierre

Ver T26 en [tasks.md](tasks.md).
