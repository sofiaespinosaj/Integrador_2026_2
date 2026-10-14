# HU36 — Diagnóstico (Fase 0)

Fecha: 2026-10-07. Solo lectura: no se cambió código ni base de datos.

## 1. Estado de la rama

- `develop` = `origin/develop` = `36df3b7` (merge del PR #14). **La HU33 ya está fusionada en `develop`** (el prompt decía que no): `perfil.tsx`, `app/_layout.tsx` y las pantallas de cuenta ya vienen en la base. **No hay conflicto previsto con la HU33.**
- No hay ramas remotas con trabajo de Home/HU36 de otros compañeros (las ramas sin fusionar son `main` y dos `revert-*` de la HU32). Los commits antiguos de `feat(home)` ya están en `develop`.
- Rama creada: `feature/HU36-home-cliente`, desde `36df3b7`, subida a `origin`.
- Árbol local con cambios ajenos a esta HU (`.gitignore` modificado, `.agents/`, `skills-lock.json` sin seguimiento): no se tocan ni se incluyen en los commits.
- Línea base medida en `develop`: **tsc sin errores; 412 pruebas de la app pasan; `expo lint` 3 errores y 7 advertencias**. (Backend lint y e2e no se re-midieron: esta HU no debería tocar el backend.)

## 2. Hallazgos del código (verificados)

| Tema | Hallazgo |
|---|---|
| Home hoy | `frontend/src/app/(app)/index.tsx`. Es **compartido por los tres roles** (`POR_ROL`): cliente, conductor y admin. Encabezado degradado con «¡Hola, {primer nombre}!» y **el correo**; una tarjeta con «Reservar lavado» y «Mis servicios»; el admin tiene «Probar acceso admin»; conductor y admin tienen «Cerrar sesión». Hace `router.replace` a `/completar-registro` o `/perfil` según el estado. No carga datos. |
| Navegación | **Ya hay barra inferior**: `app/(app)/_layout.tsx` usa `Tabs` de Expo Router con **Inicio** y **Perfil**; `reservar-lavado` está oculta (`href: null`). La barra se oculta si `profileCompleted` es falso. «Mis servicios» (`app/servicios/*`) y «Solicitar» (`app/solicitar/*`) son **stacks fuera de `(app)`**, así que hoy no tienen pestaña ni la barra se ve en ellos. |
| Protección de rutas | `app/_layout.tsx`: `Stack.Protected` por `estado` (sinSesion, sinRol, politicasPendientes, sinVerificar, sinConexion, eliminacionPendiente, cuentaDesactivada, conSesion). `(app)`, `solicitar`, `servicios`, `escanear-tarjeta` solo con `conSesion`. La HU36 no tiene que tocar esto. |
| Tema | `core/ui/tema.ts`: `colores` (azulProfundo, azul, azulMedio, celeste, espuma, fondo, blanco, texto, textoSuave, borde, error…), `degradado`, `radio` (campo 14, tarjeta 28, boton 16), `tipografia` (titulo 30, seccion 20, cuerpo 15, cuerpoFuerte, etiqueta 14, detalle 14, ayuda 12). **No hay tokens de espaciado.** Faltan tokens para verde/ámbar de estados (hoy `perfil.tsx` usa hexadecimales sueltos). |
| `FondoLavado` | Marca «LavaCarTi» + tarjeta blanca; la usan todas las pantallas de formulario. Home **no** lo usa. No hace falta tocarlo. |
| Nombre | `user.names` y `user.lastNames` en `AuthUser` (viene de `/auth/me`). Hoy Home usa el primer nombre. |
| Foto de perfil | **No existe**: no hay campo de avatar en `AuthUser`, backend ni migraciones. |
| Ubicaciones guardadas | **No existen.** Ninguna tabla ni endpoint de direcciones por cliente. La dirección se escribe en cada solicitud (`SolicitudContext`, solo en memoria) y la ubicación GPS se pide una vez en `solicitar/direccion.tsx`. Las únicas direcciones persistidas son las de cada servicio (`servicios.direccion`, con coordenadas). |
| Conductor visible al cliente | **No existe.** `ServicioDetalle` dice expresamente «sin coordenadas, cliente, conductor ni lavadero»; el backend no expone conductor. |
| Vehículos | `getVehiculosSeleccionables()` → `GET /servicios/vehiculos` devuelve `{id, placa, marca, linea, modelo, color}`: justo lo que necesita el selector. (`obtenerMisVehiculos` de `vehiculosApi` es el pesado, usado en Perfil.) Pantalla de alta: `/escanear-tarjeta`. |
| Servicios del cliente | `listarServicios('activos')` → `GET /servicios?estado=activos` con `estado`, `tipoLavado`, `vehiculo`, `fechaHoraRecogida`, `direccion`, `precio`. Detalle en `/servicios/[id]`. `esEstadoActivo` y `nombreEstado` ya existen (`domain/estados.ts`); coinciden con la decisión 3: activo = todo menos `servicio_finalizado` y `cancelado`. |
| Tipos de lavado y precios | `getCatalogo()` → `GET /servicios/catalogo` → `tipos_lavado` (`id, nombre, descripcion, precio_base`, solo `activo = true`, **ordenado por precio ascendente**). No hay columna de «destacado» ni de orden. Los datos actuales son **provisionales de prueba** (Básico 30.000, Estándar 45.000, Premium 60.000, 10/10 90.000), pendientes de confirmar con Credilondon. |
| Formateador de moneda | `formatearCop` en `servicios/domain/precio.ts`, produce **`$ 45.000`** (con espacio; el diseño usa `$35.000`). Se reutiliza tal cual para no duplicar; si se quiere sin espacio es un cambio en un archivo de la HU05/06. |
| Solicitud con preselección | `reservar-lavado.tsx` guarda la selección con `SeleccionLavadoContext.guardar(construirSeleccion(tipo, vehiculo))` y hace `push('/solicitar/direccion')`. `useExigirSeleccion` devuelve al usuario a elegir si no hay selección. **Home puede llegar directo a la dirección sin tocar la HU06**: basta llamar `guardar(...)` con el vehículo y el tipo elegidos y navegar. El precio nunca viaja (el cuerpo de `POST /servicios` no lo incluye). |
| Dirección preseleccionada | `SolicitudContext.actualizar({ direccion, coordenadas })` ya permite precargarla. Pero hoy no hay de dónde sacar una «ubicación guardada» (ver arriba). |
| Notificaciones | No existe nada (ni backend, ni pantalla, ni tabla). |
| Librerías | Instaladas: `@expo/vector-icons` (MaterialCommunityIcons), `expo-linear-gradient`, `expo-image`, `react-native-reanimated`, `react-native-gesture-handler`, `expo-location`. Carrusel: basta `FlatList` horizontal con `snapToInterval`. **No hace falta ninguna dependencia nueva.** |
| Pruebas | 412 en 33 archivos (Vitest, sin librería de pruebas de componentes). Las «de contrato de fuente» (HU28, `PoliticaServicio.fuente.test.ts`) leen el `.tsx` con `readFileSync`, le quitan comentarios y verifican con `expect(codigo).toContain/not.toMatch`. |
| Reglas ya resueltas | Máximo de servicios activos (`maxActivas`) viene de `GET /servicios/reglas`: sirve para decidir si «Solicitar servicio» debe avisar antes de llegar al final del flujo. |

## 3. Inventario de bloques del diseño

| Bloque de Stitch | Criterio que lo cubre | Fuente de datos real | ¿Existe hoy? | Decisión propuesta | Razón |
|---|---|---|---|---|---|
| Logo + nombre en el encabezado | Encabezado | Marca de la app («LavaCarTi») | Sí (`FondoLavado`) | **Implementar** | El diseño dice «FlashWash»; la app y el código dicen «LavaCarTi». Pregunta 1. |
| Campana | Acceso a notificaciones | — | No | **Adaptar**: pantalla mínima con «Aún no tienes notificaciones», sin punto rojo | Decisión 7. Es una ruta nueva mínima. |
| Foto de perfil | (Encabezado) | No hay | No | **Adaptar**: iniciales | No hay foto en ninguna capa. |
| «¡Hola, Alejandro!» | Saludo personalizado | `user.names` | Sí | **Implementar** | Con respaldo «¡Hola!» sin nombre. |
| Botón de destellos (IA) | — | — | No | **Omitir** | No está en los criterios; HU de IA es otra. |
| Selector de dirección | (Añadido por Sofía) | **No existe fuente** | No | **Bloqueado: decidir** (pregunta 3) | No hay ubicaciones guardadas ni tabla. |
| Tarjeta «En camino al lavadero» (servicio activo) | Banner (estado con servicio) | `listarServicios('activos')` | Sí | **Adaptar** | Estado en español, vehículo y hora; lleva a `/servicios/[id]`. |
| ETA | — | No hay | No | **Preparado y oculto** | Decisión 2. |
| Conductor (nombre, foto) | — | No hay (el API lo excluye a propósito) | No | **Preparado y oculto** | Mostrarlo requiere backend + RLS nuevos (pregunta 2). |
| Barra de progreso | — | `estado` real (12 estados) | Sí, derivable | **Implementar** | Progreso = posición del estado en la secuencia real. |
| «Rastrear en vivo» | — | No hay | No | **Preparado y oculto** | Fuera de alcance. |
| Banner de bienvenida (sin servicio activo) | Banner dinámico | Texto propio | No | **Implementar** | Texto neutro, sin promesas. |
| «Mis vehículos» (tarjetas con placa y estado) | Selector de vehículo | `getVehiculosSeleccionables` | Sí | **Implementar** | El «estado» del diseño («Listo») no existe: se muestra marca/línea y placa; sin estado inventado. |
| «Nuestros servicios» (lista vertical) | Despliegue horizontal | `getCatalogo` | Sí | **Adaptar a carrusel horizontal** | Seguir el criterio (decisión 5). |
| Etiqueta «Más popular» | Servicio destacado | No hay dato | No | **Adaptar** (pregunta 4) | No se afirma popularidad sin base. |
| Bloque «Garantía Total» | — | — | No | **Omitir** | Promesa comercial/legal sin validar con Credilondon. |
| Barra inferior (Inicio / Mis servicios / Vehículos / Perfil) | Bottom Nav | Rutas | Parcial: Inicio y Perfil | **Adaptar** (pregunta 5) | «Mis servicios» existe; «Vehículos» no es una pantalla propia. |

## 4. Preguntas abiertas con mi recomendación

1. **Nombre de marca.** El diseño dice «FlashWash»; la app, «LavaCarTi». **Recomiendo «LavaCarTi»** (lo que ya ve el usuario en todas las pantallas y en `FondoLavado`).
2. **Conductor en camino (decisión 2).** Hoy el cliente no puede ver ningún dato del conductor y el API lo excluye a propósito. Los espacios opcionales se implementan en la tarjeta (nombre, ETA, rastreo) **pero no se alimentan**: aparecen cuando una HU futura entregue los datos. **Recomiendo ese camino** y documentar en el README qué falta (endpoint que entregue solo nombre de pila y foto del conductor asignado, y un campo de ETA). Varios servicios activos: mostrar el más próximo en fecha, y si hay más, un enlace «Ver los N servicios activos» a `/servicios`.
3. **Ubicaciones guardadas (decisión 15) — la más importante.** No existe nada que la respalde. Opciones:
   - **A (recomendada, sin migración):** omitir el selector de dirección en esta entrega y dejarlo para la HU que cree «Mis direcciones» (con su tabla y la inclusión en el inventario de la HU33).
   - **B (sin migración):** derivar «ubicaciones recientes» de la dirección de los servicios anteriores del cliente (`listarServicios('historial')`), con la misma regla de datos personales. Costo: ~1 tarea; limitación: solo muestra direcciones ya usadas, sin coordenadas en la respuesta (`ServicioDetalle` no las trae), así que la recogida preseleccionada solo precargaría el texto y la persona tendría que volver a tomar la ubicación GPS.
   - **C (con migración que tú apruebas):** tabla `direcciones_cliente` con RLS, endpoints CRUD, pantalla de alta y entrada en el inventario de la HU33. Es una HU en sí misma (3–4 entregas).
4. **Servicio destacado.** No hay columna. **Recomiendo** la etiqueta neutra «Recomendado» en el servicio de **precio intermedio** (el del medio de la lista ordenada) sin afirmar popularidad; requiere decidir una regla (con 4 tipos, el de índice `floor(n/2)`). Alternativa: columna `destacado` con migración. Tú decides.
5. **Barra inferior (decisión 9).** Hoy: Inicio y Perfil; Mis servicios es un stack aparte. **Recomiendo 3 pestañas: Inicio · Mis servicios · Perfil**, moviendo `servicios` bajo `(app)` (cambio en `app/_layout.tsx` y mover 3 archivos de ruta, con aviso al equipo por tocar el layout compartido). **«Vehículos» no se crea**: no hay pantalla propia (se ven en Perfil). Alternativa mínima: dejar solo Inicio y Perfil y que «Mis servicios» siga entrando por la tarjeta/enlace de Home.
6. **Home es compartido por los tres roles.** La nueva pantalla es del cliente. **Recomiendo** que `index.tsx` muestre la pantalla del cliente cuando `role === 'cliente'` y deje el contenido actual intacto para conductor y admin (sin tocarles nada).
7. **Formato de precio.** `formatearCop` da `$ 45.000`; el diseño, `$35.000`. **Recomiendo reutilizarlo** (consistencia con la pantalla de reservar y sus pruebas).
8. **Elementos del diseño omitidos por defecto (decisión 8):** botón de destellos (IA) y «Garantía Total». **Confirma que se omiten.**
9. **Corte en entregas (decisión 14).** **Recomiendo 3:** (1) estructura de Home con datos reales: encabezado, banner de dos estados, vehículos, carrusel con destacado y estados de carga/error; (2) vehículo y servicio elegidos llevan a la solicitud (`guardar` + dirección), campana y pantalla de notificaciones vacía; (3) barra inferior, pulido y pruebas manuales. El selector de ubicaciones se decide según la pregunta 3.

## 5. Consulta de solo lectura que necesito (opcional)

Con las respuestas anteriores no necesito ver la base para avanzar. Solo si eliges la opción C de la pregunta 3 o la columna `destacado` de la 4, te daré una consulta de catálogo (sin datos personales).

## 6. Archivos que tocaría esta HU y que son compartidos

- `app/(app)/index.tsx` (reemplazo parcial para el rol cliente).
- `app/(app)/_layout.tsx` y rutas de `servicios` (solo si apruebas la barra de 3 pestañas).
- `core/ui/tema.ts`: tokens aditivos (verde/ámbar de estado) si se necesitan.
- Ningún archivo de `legal/`, ningún cambio de backend ni de esquema (salvo opción C o `destacado`).

## 7. Decisiones de Sofía (2026-10-07)

Diagnóstico aprobado con estas decisiones (dos capturas de Stitch; la segunda es la base visual):

1. **Marca:** LavaCarTi.
2. **Ubicaciones guardadas: opción A.** Se omite el selector de dirección y los «Casa/Trabajo» del diseño (no existe fuente de datos). Queda como **punto de extensión documentado** para una futura HU «Mis direcciones», que además deberá entrar al inventario de la HU33.
3. **Servicio destacado:** etiqueta neutra «Recomendado» (nunca «Más popular»). La regla vive en una función pura aislada `servicioDestacado`, que hoy toma el índice `floor((n-1)/2)` de la lista ordenada por precio (con 4 tipos cae en el segundo). **Provisional** hasta que Credilondon defina el principal; se reemplazará por una columna sin tocar la pantalla.
4. **Barra inferior:** 3 pestañas (Inicio, Mis servicios, Perfil), moviendo `servicios` bajo `(app)` **sin cambiar las URLs**; actualizar pruebas y rutas, medir la línea base y anotarlo como **aviso al equipo** por tocar el layout compartido. «Vehículos» no se crea; la lista de pestañas debe ser fácil de ampliar.
5. **Home solo cambia para el rol cliente;** conductor y admin quedan intactos.
6. **Precio:** reutilizar `formatearCop`.
7. **Omitidos:** botón de destellos (IA), bloque «Garantía Total», punto verde del avatar, campana duplicada y todo lo que no tenga dato real («20% OFF…», «Aprovechar oferta», «en menos de 2 minutos», «Valets certificados», viñetas de características, duración «Rápido · 35 min»). Las tarjetas de servicio muestran solo nombre, descripción (de `tipos_lavado`) y precio. El banner de bienvenida lleva texto neutro propio y un botón «Solicitar un lavado» hacia el flujo existente. Sin punto rojo en la campana; la campana lleva a la pantalla mínima «Aún no tienes notificaciones».
8. **Selector de vehículo (segundo diseño):** tarjeta «Vehículo seleccionado» (marca, línea, placa) con botón «Cambiar» que abre una lista con las tarjetas de vehículos (las del primer diseño). Sin vehículos: estado vacío con «Agregar vehículo» hacia `/escanear-tarjeta`. «Ver todos» del carrusel de servicios lleva a `reservar-lavado`.
9. **Foto de perfil:** iniciales (no hay foto en el sistema).
10. **Arquitectura extensible:** Home se compone de secciones independientes con props tipadas y espacios opcionales previstos y documentados (conductor asignado, ETA, rastreo en vivo, selector de ubicación, contador de notificaciones). Cada espacio aparece solo si recibe datos reales y no deja huecos ni botones muertos si no. Pruebas que lo demuestren (con y sin cada dato) y sección «Puntos de extensión» en el README.
11. **Conductor en camino:** espacios opcionales ocultos. Varios servicios activos: el más próximo en fecha y enlace «Ver los N servicios activos» a `/servicios`.
12. **Entregas:** las 3 propuestas.
