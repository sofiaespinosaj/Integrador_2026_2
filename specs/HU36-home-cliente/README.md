# HU36 — Pantalla de inicio del cliente

Rediseño de Inicio para el rol **cliente** con encabezado, banner de dos estados, selector de vehículo, carrusel horizontal de servicios y barra inferior fija. Conductor y administrador conservan el Home anterior sin cambios. Solo app móvil: no hay cambios de backend, de esquema ni de `legal/`, ni dependencias nuevas.

Documentos: `diagnostico.md` · `requirements.md` · `design.md` · `tasks.md` · capturas de referencia en `diseno/`.

## 1. Qué cambió

| Qué | Dónde |
|---|---|
| Lógica pura (saludo, iniciales, progreso, servicio activo, tarjeta con espacios opcionales, destacado, vehículo, decisión de solicitar, estados de sección) | `frontend/src/features/home/domain/` |
| Hooks `useSeccion` y `useHomeCliente` | `features/home/application/` |
| Componentes (`HomeCliente`, `EncabezadoHome`, `BannerSuperior`, `BannerBienvenida`, `TarjetaServicioActiva`, `SelectorVehiculo`, `ListaVehiculos`, `CarruselServicios`, `TarjetaTipoLavado`, `SeccionConEstado`) | `features/home/presentation/` |
| Pantalla de notificaciones (estado vacío) | `app/notificaciones.tsx` |
| Inicio: el cliente va a `HomeCliente` | `app/(app)/index.tsx` |
| Barra inferior con 3 pestañas (arreglo `PESTANAS`) | `app/(app)/_layout.tsx` |
| `servicios` movido a `(app)` **sin cambiar las URLs** | `app/(app)/servicios/*` |

## 2. Qué datos son reales y de dónde

| Bloque | Fuente | Si falta o falla |
|---|---|---|
| Saludo e iniciales | perfil del cliente (`names`, `lastNames` de `/auth/me`) | «¡Hola!» y avatar con ícono |
| Banner con servicio activo | `GET /servicios?estado=activos` (estado en español de `nombreEstado`, tipo, vehículo y hora de recogida) | error con «Reintentar» (no se afirma «sin servicios») |
| Progreso «Paso N de 10» | estado real del servicio, secuencia derivada de `NOMBRES_ESTADO` | sin barra (estado desconocido, cancelado o finalizado) |
| Vehículo seleccionado y lista | `GET /servicios/vehiculos` | vacío con «Agregar vehículo» / error con «Reintentar» |
| Carrusel: nombre, descripción, precio | `GET /servicios/catalogo` (`tipos_lavado`, activos, por precio) | «Por ahora no hay servicios disponibles» / error con «Reintentar» |
| Precio | `formatearCop`; es informativo: la solicitud solo envía IDs y el precio lo fija la base | «Precio no disponible» y botón apagado |

El vehículo elegido es solo un id en memoria (no se guarda en el teléfono). Los tipos de lavado actuales son provisionales de prueba, pendientes de confirmar con Credilondon.

## 3. Qué se omitió del diseño de Stitch y por qué

| Elemento | Motivo |
|---|---|
| Selector de dirección y «Casa/Trabajo/Otra» | no existe fuente de datos (ver «Puntos de extensión») |
| Botón de destellos (IA) | fuera de los criterios |
| Bloque «Garantía Total» | promesa comercial/legal sin validar con Credilondon |
| «20% OFF…», «Aprovechar oferta», «en menos de 2 minutos», «Valets certificados» | sin base real |
| Viñetas de características, duración («Rápido · 35 min»), «COP» | no existen en `tipos_lavado` |
| «Más popular» | no hay dato de popularidad; se usa la etiqueta neutra «Recomendado» |
| Calificación y foto del conductor, ETA, «Rastrear en vivo», sede | no hay fuente; quedan como espacios opcionales ocultos |
| Estados «Activo» / «Listo para lavado» de los vehículos | no hay dato |
| Punto de la campana, punto verde del avatar, campana duplicada | serían datos falsos |
| Pestaña «Vehículos» | no hay pantalla propia (los vehículos se ven en Perfil) |

## 4. Puntos de extensión

Cada espacio aparece **solo si recibe datos reales** y no deja hueco ni botón muerto si no los recibe (lo demuestran las pruebas con y sin cada dato). Hoy Inicio no los pasa porque no hay fuente.

| Espacio | Prop / función | Qué falta para encenderlo |
|---|---|---|
| **Conductor asignado** | `ExtrasTarjeta.conductor: { nombre: string; fotoUrl?: string }` en `modeloTarjetaActiva` (`domain/tarjetaActiva.ts`), por `BannerSuperior` → `extras` | Un endpoint o campo que entregue **solo el nombre de pila y la foto** del conductor asignado al cliente dueño del servicio, con RLS/DTO que **no** exponga cédula, teléfono, licencia ni calificación (hoy `ServicioDetalle` excluye al conductor a propósito). El tipo ya descarta cualquier otro campo. |
| **ETA** | `ExtrasTarjeta.eta: number` (minutos) | Un dato de tiempo estimado de llegada en el servicio (o su cálculo) y un campo en la respuesta. Muestra «Llega en N min» solo con un número finito ≥ 0. |
| **Rastreo en vivo** | `ExtrasTarjeta.rastreo: { onPress }` | Una pantalla de seguimiento y una fuente de ubicación del conductor (con su política de privacidad). Sin acción no hay botón. |
| **Contador de notificaciones** | `EncabezadoHome` prop `pendientes?: number` (`indicadorNotificaciones`, tope «9+») | Un modelo de notificaciones y un endpoint de pendientes; luego ampliar `app/notificaciones.tsx`. Sin dato, la campana no pinta ningún indicador. |
| **Ubicaciones guardadas** (selector bajo el saludo) | no implementado | Una HU «Mis direcciones»: tabla por cliente con RLS, endpoints, pantalla de alta/edición y que la elegida llegue como recogida preseleccionada (`SolicitudContext.actualizar({ direccion, coordenadas })` ya lo admite). **Debe entrar al inventario de la HU33**, porque las direcciones son datos personales que se anonimizan al eliminar la cuenta. |
| **Columna de destacado** | `servicioDestacado` (`domain/destacado.ts`) | Hoy toma el índice `floor((n-1)/2)` de la lista por precio y lo marca «Recomendado» (provisional hasta que Credilondon defina el principal). Para reemplazarlo: una columna (p. ej. `destacado`) en `tipos_lavado` con **migración que aprueba Sofía**, leerla en `getTiposLavado` y cambiar solo el cuerpo de esa función; la pantalla no se toca. |
| **Nueva pestaña** | `PESTANAS` en `app/(app)/_layout.tsx` | Crear la ruta dentro de `(app)` y agregar una fila al arreglo. |

## 5. Cómo funciona «Solicitar servicio»

Igual que «Reservar lavado»: `decidirSolicitud` usa `tipoSeleccionable` y `construirSeleccion`, guarda la selección (`SeleccionLavadoContext`) y navega a `/solicitar/direccion`. **No hay pre-comprobaciones**: el máximo de servicios activos lo valida el servidor al crear el servicio (se ve en el resumen). Sin vehículo: aviso «Primero agrega tu vehículo» y «Continuar» a `/escanear-tarjeta`. Una prueba (`solicitar.fuente.test.ts`) vigila que Inicio y Reservar sigan alineados; si alguien agrega una pre-comprobación en `reservar-lavado`, hay que replicarla en `useHomeCliente`.

## 6. Cómo probar

Automático (desde `frontend/`): `npx tsc --noEmit` · `npx vitest run` · `npx expo lint` · `npx expo export --platform android`.

Manual en Expo Go (con `--tunnel` si se entra con Google): lista completa en `design.md` §9 y su registro en `tasks.md`. Los puntos que necesitan **cuentas o servicios reales** (sin vehículos, nombre largo o sin nombre, servicio activo, varios activos, máximo de activos) se hacen con una **cuenta desechable** y se **cancela lo creado** al terminar; las cuentas se limpian con «Eliminar mi cuenta».

## 7. Estado

- Automático: tsc sin errores; 648 pruebas pasan (412 de partida + 236 nuevas); `expo lint` 3 errores y 7 advertencias (igual que `develop`); export Android sin errores.
- iPhone: E1 probada por Sofía. **Pendientes de Sofía:** T15 (solicitar con ese tipo y vehículo, campana y los puntos con servicios reales) y T19 (barra inferior, teclado, enlaces a `/servicios`, pasada completa). **Android no se pudo probar en dispositivo**: solo export y revisión de código.
- El PR se abre al final, después de E3 y de esas pruebas.

## 8. Cambio adicional: se quitó la «declaración de importación» de la tarjeta de propiedad

Pedido por Sofía dentro de esta HU. Se eliminó el campo en todas las capas: servicio OCR (`ocr_service`: esquema, extractor y fusión de caras), backend (`vehiculos`: entidad, DTO, controlador, repositorio, pasarela del OCR y la lista de campos de confirmación), app (tipos, escáner, confirmación y Perfil) y la base de datos.

- La **migración** `supabase/migrations/20261007000000_hu36_quitar_declaracion_importacion.sql` borra la columna `vehiculos.declaracion_importacion`. **No está ejecutada**: la ejecuta Sofía. Es irreversible (se pierden los valores guardados).
- **Orden de despliegue:** primero backend y OCR nuevos, después la migración (el backend viejo todavía lee y escribe esa columna).
- **Versiones viejas de la app:** el backend usa `forbidNonWhitelisted`, así que una app que aún envíe `declaracionImportacion` al confirmar un vehículo recibiría 400. La app nueva ya no lo envía.
- Se dejaron las palabras «IMPORTACION»/«DECLARACION» en las listas de etiquetas del OCR que sirven para saber dónde termina el valor de otro campo (la tarjeta impresa conserva ese texto). `fecha_importacion` es otro campo y no se tocó.
