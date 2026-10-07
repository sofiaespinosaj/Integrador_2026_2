# HU36 — Pantalla de inicio del cliente · Diseño (Fase 2)

Base: `requirements.md` aprobado (con los ajustes del 2026-10-07) y las capturas de `diseno/`. Este documento no implica código todavía.

## 1. Decisiones de diseño y confirmaciones

| # | Decisión |
|---|---|
| D1 | **Progreso del servicio.** Secuencia de 10 estados = las claves de `NOMBRES_ESTADO` (`domain/estados.ts`) que cumplen `esEstadoActivo`, en su orden de declaración (que es el orden real del flujo). **No se duplica ni se modifica `estados.ts`**: `features/home/domain/progreso.ts` la deriva de ahí, y una prueba fija el orden esperado para que un cambio de `estados.ts` no la rompa en silencio. `progreso = posición / 10` (solicitado 0 %, vehiculo_entregado 90 %). Estado desconocido, `cancelado` o `servicio_finalizado` → `null` (sin barra). Texto «Paso N de 10» (N = posición + 1) como `accessibilityLabel` y visible junto a la barra. |
| D2 | **Rutas** (ver §5): `solicitar`, `escanear-tarjeta` y la nueva `notificaciones` quedan **fuera de `(app)`**, sin barra. `reservar-lavado` sigue como ruta oculta dentro de `(app)`. `servicios` pasa a `(app)/servicios` **sin cambiar las URLs**. |
| D3 | **Solicitar desde Home replica exactamente a `reservar-lavado`** (ver §6). Hallazgo: `reservar-lavado` **no hace ninguna pre-comprobación** antes de `/solicitar/direccion` (ni máximo de servicios activos, ni reglas, ni horario). Solo exige tipo con precio válido y vehículo, guarda la selección y navega. `getReglas()` se llama después (`fecha-hora` y `resumen`) y el máximo de activas lo hace cumplir el servidor al crear el servicio. Home hace lo mismo y **no añade ni quita validaciones**. |
| D4 | **Sin vehículo seleccionado** al pulsar «Solicitar servicio»: `Alert` breve («Primero agrega tu vehículo») con un solo botón «Continuar» que navega a `/escanear-tarjeta`. Un único camino, sin «o». |
| D5 | **Notificaciones:** pantalla `app/notificaciones.tsx` **fuera de `(app)`**, protegida en la raíz con `conSesion`, con `FondoLavado encabezadoFijo` y flecha para volver (`router.canGoBack() ? back() : replace('/')`). Confirmado: así la barra inferior no aparece en una pantalla vacía y de paso hay un solo lugar donde ampliarla. |
| D6 | **Vehículo seleccionado** vive como estado local de Home guardando solo el **id** (no se guarda nada en el teléfono). Las pestañas de Expo Router mantienen montada la pantalla al cambiar de pestaña, y al cerrar sesión `(app)` se desmonta (`Stack.Protected`), así que se conserva «mientras la app esté abierta» y se descarta al cambiar de usuario sin crear un contexto nuevo. |
| D7 | **Servicio activo a mostrar:** el de `fechaHoraRecogida` más próxima (comparación de textos ISO UTC del mismo formato, sin `Date`: así se respeta la regla «sin el reloj del teléfono»). Si hay más, «Ver los N servicios activos» → `/servicios`. |
| D8 | **Tema:** sin tokens nuevos previstos (se usan `colores`, `degradado`, `radio`, `tipografia`). Si la implementación exige uno, se agrega de forma aditiva y se anota. |
| D9 | **Sin dependencias nuevas.** Íconos: `MaterialCommunityIcons`; carrusel: `FlatList` horizontal; lista de vehículos: `Modal` de React Native; esqueletos: vistas de altura fija. |

## 2. Estructura de componentes

```
frontend/src/features/home/
  domain/                      ← lógica pura (con pruebas)
    saludo.ts                  primerNombre, saludo, iniciales
    progreso.ts                SECUENCIA_ACTIVA, progresoServicio, pasoServicio
    servicioActivo.ts          elegirServicioActivo, contarActivos, estadoBanner
    tarjetaActiva.ts           modeloTarjetaActiva (slots opcionales) + tipos de extensión
    destacado.ts               servicioDestacado (regla provisional)
    vehiculo.ts                resolverVehiculoSeleccionado
    notificaciones.ts          indicadorNotificaciones (contador opcional)
    solicitar.ts               decidirSolicitud (qué pasa al pulsar «Solicitar servicio»)
    seccion.ts                 EstadoSeccion y reductor (cargando / error / listo)
  application/                 ← hooks
    useSeccion.ts              carga una sección con su propio estado, reintento y recarga sin parpadeo
    useHomeCliente.ts          junta las tres secciones, el vehículo elegido y la acción de solicitar
  presentation/                ← componentes (props tipadas)
    HomeCliente.tsx            compone las secciones (ScrollView + RefreshControl, ancho máximo)
    EncabezadoHome.tsx         marca, campana (+ indicador opcional), avatar con iniciales, saludo
    BannerSuperior.tsx         elige entre BannerBienvenida y TarjetaServicioActiva
    BannerBienvenida.tsx
    TarjetaServicioActiva.tsx  estado, vehículo, hora, progreso y slots opcionales
    SelectorVehiculo.tsx       tarjeta «Vehículo seleccionado» + «Cambiar»
    ListaVehiculos.tsx         Modal con tarjetas de vehículos
    CarruselServicios.tsx      FlatList horizontal + «Ver todos»
    TarjetaTipoLavado.tsx      nombre, descripción, precio, «Recomendado», «Solicitar servicio»
    SeccionConEstado.tsx       esqueleto / error con «Reintentar» / vacío / contenido
    *.fuente.test.ts           contratos de fuente
frontend/src/app/notificaciones.tsx        pantalla mínima
frontend/src/app/(app)/index.tsx           cliente → <HomeCliente/>; conductor y admin: contenido actual intacto
```

### Tokens que usa cada pieza

| Pieza | Tokens |
|---|---|
| Encabezado | `colores.blanco` (fondo), `colores.azul`/`azulProfundo` (marca), `colores.espuma` (avatar y fondo de campana), `tipografia.seccion`/`cuerpo`/`ayuda` |
| BannerBienvenida | `degradado`, `colores.blanco`, `colores.espuma`, `radio.tarjeta`, `tipografia.seccion`/`cuerpo` |
| TarjetaServicioActiva | `colores.espuma` (fondo), `colores.azul` (badge y barra), `colores.borde` (pista), `radio.tarjeta`, `tipografia.etiqueta`/`cuerpoFuerte`/`ayuda` |
| SelectorVehiculo / ListaVehiculos | `colores.blanco`, `colores.borde`, `colores.azulMedio` (seleccionado), `colores.espuma`, `radio.campo`, `tipografia.cuerpoFuerte`/`etiqueta` |
| CarruselServicios / TarjetaTipoLavado | `colores.blanco`, `colores.borde`; destacado: `colores.azulProfundo`/`azul`, `colores.blanco`; `radio.tarjeta`, `tipografia.seccion`/`detalle`/`etiqueta` |
| SeccionConEstado | `colores.borde`, `colores.espuma` (esqueleto), `Aviso` y `Boton` compartidos |
| Barra inferior | ya definida en `(app)/_layout.tsx` (`colores.azul`, `textoSuave`, `borde`) |

## 3. Fuentes de datos y estados por sección

| Bloque | Origen (ya existe) | Estados |
|---|---|---|
| Saludo, iniciales | `useAuth().user.names` / `lastNames` | Sin carga; sin nombre → «¡Hola!» y avatar con ícono |
| Banner | `listarServicios('activos')` (`GET /servicios?estado=activos`) | cargando (altura fija) · error + «Reintentar» (no se muestra «sin servicios») · vacío → bienvenida · con datos → tarjeta |
| Vehículo seleccionado | `getVehiculosSeleccionables()` (`GET /servicios/vehiculos`) | cargando · error + «Reintentar» · vacío → «Agregar vehículo» · listo |
| Carrusel | `getCatalogo()` (`GET /servicios/catalogo`) | cargando · error + «Reintentar» · vacío → «Por ahora no hay servicios disponibles» · listo |
| Campana | sin fuente; slot `pendientes?: number` | sin dato → sin indicador |
| Slots del conductor | sin fuente; slots `conductor?`, `eta?`, `rastreo?` | sin dato → ocultos |

**Combinación de estados.** Cada sección usa su propia instancia de `useSeccion` (`cargando | error | listo`, con `datos` previos conservados). Un fallo en vehículos **no** toca servicios ni catálogo. Se pide al abrir, al volver a enfocar la pantalla (`useFocusEffect`, sin spinner si ya hay datos) y con pull-to-refresh (las tres a la vez). Las respuestas fuera de orden se descartan con un contador por sección (mismo patrón que `servicios/index.tsx`). Sin conexión: el mensaje sale de `mensajeDeError` y «Reintentar» recarga solo esa sección.

**Cambio mínimo en la solicitud:** ninguno. Se usa `SeleccionLavadoContext.guardar(construirSeleccion(tipo, vehiculo))` y `router.push('/solicitar/direccion')`, igual que `reservar-lavado`. No hay backend ni SQL nuevos.

## 4. Comportamiento

### 4.1 Banner (máquina de estados)

```mermaid
stateDiagram-v2
    [*] --> Cargando
    Cargando --> Error: falla la carga
    Cargando --> Bienvenida: 0 activos
    Cargando --> ServicioActivo: >= 1 activo
    Error --> Cargando: Reintentar
    Bienvenida --> Cargando: refresco / volver a Inicio
    ServicioActivo --> Cargando: refresco / volver a Inicio
    ServicioActivo --> Bienvenida: el servicio termina o se cancela
    Bienvenida --> ServicioActivo: se crea un servicio
```

Con datos previos, `Cargando` no vacía el banner (se conserva lo anterior hasta que llegue lo nuevo; si la recarga falla, se mantiene lo anterior y no se muestra error bloqueante).

### 4.2 Tarjeta del servicio activo y slots opcionales

`modeloTarjetaActiva(servicio, extras)` devuelve un modelo plano: `estadoTexto`, `tipoLavado`, `vehiculo`, `fechaHora`, `progreso: { fraccion, paso, accesible } | null`, y los slots `conductor | null`, `eta | null`, `rastreo | null`, `otrosActivos: number`. Reglas:

- `conductor`: solo si `extras.conductor?.nombre` es un texto no vacío. El tipo es `{ nombre: string; fotoUrl?: string }`: **no admite** cédula, teléfono, licencia ni calificación. Sin foto → iniciales.
- `eta`: solo si `extras.eta` es un número finito mayor o igual a 0 (minutos), mostrado «Llega en N min».
- `rastreo`: solo si `extras.rastreo?.onPress` es una función.
- La barra solo si `progresoServicio(estado) !== null`.
- Hoy Home no pasa `extras` (no hay fuente): los tres slots están ocultos en producción.

### 4.3 Selector de vehículo

`resolverVehiculoSeleccionado(vehiculos, idElegido)`: devuelve el que coincide con el id; si no existe (o no hay id), el primero; sin vehículos, `null`. «Cambiar» abre `ListaVehiculos` (Modal con `FlatList`, cierra con la X, tocando fuera o con el botón Atrás de Android). Elegir otro guarda el id y cierra. El seleccionado se marca con color, un ícono de verificación y `accessibilityState={{ selected: true }}`; no hay etiquetas de estado inventadas.

### 4.4 Botones y navegación

| Elemento | Destino |
|---|---|
| Campana | `/notificaciones` |
| Avatar | `/perfil` (pestaña) |
| «Solicitar un lavado» (bienvenida) | `/reservar-lavado` |
| Tarjeta del servicio activo | `/servicios/[id]` |
| «Ver los N servicios activos» | `/servicios` |
| «Agregar vehículo» | `/escanear-tarjeta` |
| «Ver todos» (carrusel) | `/reservar-lavado` |
| «Solicitar servicio» | `decidirSolicitud` (ver §6) |
| «Rastrear en vivo» | solo con slot `rastreo` |

### 4.5 Teclado y safe area

Home no tiene campos de texto. La barra de pestañas respeta el safe area (ya calcula `height: 60 + insets.bottom`); se añade `tabBarHideOnKeyboard: true` (aditivo, lo necesitan «Mis servicios» → «editar», que ahora queda con barra). El encabezado usa `insets.top`. El contenido tiene `paddingBottom` propio y ancho máximo (560 dp) centrado en tabletas.

## 5. Rutas: cómo queda cada una

| Ruta (URL) | Archivo hoy → después | Barra inferior |
|---|---|---|
| `/` Inicio | `(app)/index.tsx` (cambia: cliente → `HomeCliente`) | Sí, pestaña 1 |
| `/servicios`, `/servicios/[id]`, `/servicios/[id]/editar` | `servicios/*` → **`(app)/servicios/*`** (`git mv`; la carpeta con su `_layout` Stack interno es la pestaña 2) | Sí, pestaña 2 |
| `/perfil` | `(app)/perfil.tsx` (sin cambios) | Sí, pestaña 3 |
| `/reservar-lavado` | `(app)/reservar-lavado.tsx`, `href: null` (sin cambios) | Dentro de `(app)`, pestaña oculta: la barra se ve |
| `/notificaciones` | **nueva** `app/notificaciones.tsx` | No |
| `/solicitar/*` | `solicitar/*` (sin cambios) | No (flujo a pantalla completa) |
| `/escanear-tarjeta` | sin cambios | No |
| `/cuenta/*`, `/legal/[doc]`, demás | sin cambios | No |

Cambios en compartidos (aviso al equipo):

1. `app/_layout.tsx`: se quita `<Stack.Screen name="servicios" />` del bloque `conSesion` (ahora vive en `(app)`) y se agrega `<Stack.Screen name="notificaciones" />`.
2. `app/(app)/_layout.tsx`: nueva pestaña «Mis servicios» (orden: Inicio, Mis servicios, Perfil), `tabBarHideOnKeyboard`. Las pestañas se declaran con un arreglo `PESTANAS` (nombre, título, ícono activo e inactivo) para ampliarlas sin copiar bloques.
3. Mover `app/servicios/*` a `app/(app)/servicios/*`. Las URLs no cambian; se verifican los empujes existentes (`/servicios` desde Home, `cuenta/eliminar`, `cuenta/revocar`, `servicios/index` → `[id]`).
4. **Pruebas que leen esas rutas** (`features/servicios/presentation/sin-reloj-del-telefono.test.ts` lee `../../../app/servicios/...` y **se salta en silencio** si el archivo no existe): hay que actualizar las rutas a `app/(app)/servicios/...`, y reemplazar ese «si no existe, no pasa nada» por un fallo para estos tres archivos, de modo que mover rutas no desactive la prueba sin avisar.

## 6. «Solicitar servicio» desde Home = lo mismo que `reservar-lavado`

`reservar-lavado.continuar` hoy: (a) exige `tipoElegido` y `vehiculoElegido` (tipo con precio válido); (b) `guardar(construirSeleccion(tipo, vehiculo))`; (c) `router.push('/solicitar/direccion')`. Al elegir tipo o vehículo llama `limpiar()` de la selección. No hace más.

`decidirSolicitud(tipo, vehiculo)` (puro) devuelve:

| Situación | Resultado | Acción de Home |
|---|---|---|
| `tipoSeleccionable(tipo)` falso | `{ tipo: 'bloqueada' }` | el botón ya está deshabilitado: no hace nada |
| Vehículos aún cargando o con error | el botón está deshabilitado | nada |
| Vehículos cargados y ninguno | `{ tipo: 'sinVehiculo' }` | `Alert` «Primero agrega tu vehículo» → «Continuar» → `/escanear-tarjeta` |
| Hay tipo válido y vehículo | `{ tipo: 'continuar', seleccion }` | `limpiar()`; `guardar(seleccion)`; `router.push('/solicitar/direccion')` |

Equivalencias: se usan las mismas funciones (`tipoSeleccionable`, `construirSeleccion`), el mismo contexto y la misma ruta. No se llama a `getReglas()` ni se comprueba el máximo de activas, porque `reservar-lavado` tampoco: eso lo valida el servidor al crear (y `resumen.tsx` ya muestra su error). Una prueba de contrato de fuente verifica que `useHomeCliente`/`HomeCliente` no importan `getReglas` ni mencionan `maxActivas`, y que usan `construirSeleccion` y `tipoSeleccionable` (si alguien añade una pre-comprobación en `reservar-lavado`, esta prueba y el README obligan a replicarla).

## 7. Diagramas

### 7.1 Flujo «Home → solicitar servicio con vehículo y servicio elegidos»

```mermaid
flowchart TD
    A[Home: tarjeta del carrusel] -->|Solicitar servicio| B{¿Tipo con precio válido?}
    B -- No --> B1[Botón deshabilitado: no hace nada]
    B -- Sí --> C{¿Vehículos cargados?}
    C -- Cargando o error --> C1[Botón deshabilitado: reintentar la sección]
    C -- Sí --> D{¿Hay vehículo seleccionado?}
    D -- No --> E[Alert: Primero agrega tu vehículo]
    E -->|Continuar| F[/escanear-tarjeta/]
    D -- Sí --> G[limpiar selección anterior]
    G --> H["guardar(construirSeleccion(tipo, vehículo))"]
    H --> I[/solicitar/direccion/]
    I --> J[fecha-hora: getReglas]
    J --> K[resumen: getReglas + getCatalogo]
    K --> L[POST /servicios: el servidor fija el precio y valida el máximo de activos]
    F -.->|vuelve y Home recarga vehículos| A
```

### 7.2 Composición de la pantalla

```mermaid
flowchart TB
    subgraph HomeCliente [HomeCliente: ScrollView con RefreshControl, ancho máximo 560]
        direction TB
        E1["EncabezadoHome: marca · campana (+ indicador opcional) · avatar · saludo"]
        B1["BannerSuperior (useSeccion servicios)"]
        B1a["BannerBienvenida: texto neutro + «Solicitar un lavado»"]
        B1b["TarjetaServicioActiva: estado · vehículo · hora · barra «Paso N de 10»<br/>slots opcionales: conductor · ETA · rastreo<br/>«Ver los N servicios activos»"]
        V1["SelectorVehiculo (useSeccion vehículos): tarjeta + «Cambiar» → ListaVehiculos (Modal)"]
        S1["CarruselServicios (useSeccion catálogo): FlatList horizontal + «Ver todos»<br/>TarjetaTipoLavado × n, una con «Recomendado»"]
        E1 --> B1
        B1 -.-> B1a
        B1 -.-> B1b
        B1 --> V1 --> S1
    end
    TABS["Barra inferior fija (Tabs de (app)): Inicio · Mis servicios · Perfil"]
    HomeCliente --- TABS
```

## 8. Plan de pruebas

Marco: Vitest, sin librería de componentes (no se agrega). Los componentes se prueban con (a) **modelos puros** que deciden qué se muestra y (b) **contratos de fuente** al estilo de la HU28.

### 8.1 Unitarias de la lógica pura (`features/home/domain/*.test.ts`)

- `saludo`: «María José» → «¡Hola, María!»; `undefined`, `''`, `'   '` → «¡Hola!»; nombre con varios espacios; iniciales con nombre y apellido, solo nombre, nada (→ `null`, ícono); nombre largo no cambia el texto (el recorte es visual).
- `progreso`: **una prueba por cada uno de los 12 estados** (los 10 con fracción `i/10` y «Paso i+1 de 10»; `cancelado`, `servicio_finalizado` → `null`) + estado desconocido y cadena vacía → `null`. Prueba que fija el orden de la secuencia con un literal (protege contra reordenar `estados.ts`). Prueba de que `SECUENCIA_ACTIVA` tiene longitud 10 y coincide con `esEstadoActivo`.
- `servicioActivo`: ninguno → `bienvenida`; uno; varios (el más próximo por texto ISO; empate estable); `otrosActivos = n-1`; lista con estados no activos se ignoran.
- `tarjetaActiva` (slots): **con y sin cada dato** — conductor (con nombre, sin nombre, nombre vacío, con y sin foto, con campos extra que se ignoran), ETA (válido, 0, negativo, `NaN`, `Infinity`, ausente), rastreo (con y sin función), barra (estado válido / desconocido), y el caso «sin ningún extra» (los tres `null`, sin huecos).
- `destacado`: `floor((n-1)/2)` para n = 0 (ninguno), 1, 2, 3, 4 (segundo), 5; el elegido sin precio válido → ninguno; no muta la lista.
- `vehiculo`: id existente, id inexistente (→ primero), sin id, lista vacía, lista con un elemento.
- `notificaciones`: `undefined`, `0`, negativo, `NaN`, 3, 12 (→ «9+»).
- `solicitar` (`decidirSolicitud`): tipo no seleccionable, sin vehículo, caso feliz (la `seleccion` coincide con `construirSeleccion`).
- `seccion`: transiciones del reductor (con datos previos, un error no los borra).

### 8.2 Contratos de fuente (`features/home/presentation/*.fuente.test.ts`)

Con comentarios quitados, sobre todos los archivos de `features/home/` y `app/notificaciones.tsx`:

- Usan `tipografia` y tokens de `tema`; **sin hexadecimales sueltos** (`/#[0-9a-fA-F]{3,8}\b/`; los `rgba(` del tema se evalúan caso a caso) y sin `fontFamily`.
- **Sin textos de ejemplo del diseño:** `Alejandro`, `ABC-123`, `XYZ-789`, `Carlos`, `ETA: 15`, `Garantía`, `Más popular`/`Más Popular`, `20% OFF`, `Aprovechar oferta`, `menos de 2 minutos`, `Valets`, `Rápido ·`, `35 min`, `Medellín`, `Mazda`, `Toyota`, estrellas (`star`, `4.9`) y calificaciones.
- **Sin rol ni correo:** no aparece `Tu rol`, `user.role` en texto visible ni `user.email`.
- **Sin reloj del teléfono:** ni `Date.now`, `new Date`, `Date.parse`.
- **Sin datos personales en logs:** ni `console.`.
- **Sin dependencias nuevas:** `package.json` de la app no cambia (se compara con la lista de dependencias fijada en la prueba).
- **Misma solicitud que `reservar-lavado`:** importan `construirSeleccion`, `tipoSeleccionable`, `useSeleccionLavado`, navegan a `/solicitar/direccion` y a `/escanear-tarjeta`; **no** importan `getReglas` ni mencionan `maxActivas`.
- **Precio:** usan `formatearCop`; no hay `toLocaleString` ni cifras escritas a mano.
- **Accesibilidad y táctil:** campana, «Cambiar», tarjetas y botones con `accessibilityLabel` y `minHeight`/`width` de 44; la barra lleva «Paso» con `accessibilityLabel`.
- **Slots opcionales:** `TarjetaServicioActiva` renderiza conductor, ETA y «Rastrear en vivo» **solo** dentro de condicionales sobre el modelo (`modelo.conductor &&`, etc.) y no hay literales «Rastrear en vivo» fuera de ellos; `EncabezadoHome` solo pinta el indicador cuando `indicadorNotificaciones(...)` no es `null`.
- **Home solo cambia para el cliente:** `(app)/index.tsx` conserva `POR_ROL` conductor/admin, «Cerrar sesión» y «Probar acceso admin», y usa `HomeCliente` solo con `user.role === 'cliente'`.
- **Rutas:** `(app)/_layout.tsx` declara `index`, `servicios`, `perfil` (y `reservar-lavado` con `href: null`) y `tabBarHideOnKeyboard`; `app/_layout.tsx` ya no declara `servicios` en el bloque raíz y declara `notificaciones`; existen los cuatro archivos bajo `app/(app)/servicios/`; `sin-reloj-del-telefono.test.ts` apunta a las rutas nuevas y falla si faltan.

### 8.3 Estados con datos simulados (sin componentes)

Sobre los modelos puros: sin servicios / con uno / con varios / error de servicios; sin vehículos / uno / varios / error; catálogo vacío / uno / varios / con tipo sin precio / error; cada sección falla sin afectar a las otras (`seccion.ts` + `estadoBanner`); y cada slot opcional con y sin dato (8.1).

### 8.4 Verificaciones de línea base (por entrega)

`npx tsc --noEmit` sin errores; `npx vitest run` (412 + nuevas) todo en verde; `npx expo lint` ≤ 3 errores y 7 advertencias; `npx expo export --platform android` sin errores. En E3 se repiten tras mover las rutas.

## 9. Pruebas manuales en Expo Go (👤 Sofía)

Marcar en iPhone y Android:

1. Cliente con servicio activo → tarjeta con estado en español, vehículo, hora y barra «Paso N de 10»; tocarla abre el detalle; **no** hay ETA, conductor, «Rastrear en vivo» ni estrellas.
2. Cliente sin servicios activos → banner de bienvenida; «Solicitar un lavado» abre `reservar-lavado`.
3. Varios servicios activos → el más próximo y «Ver los N servicios activos» a `/servicios`.
4. Sin vehículos → estado vacío; «Agregar vehículo» abre el escáner; al volver, Home recarga.
5. Con 2 o más vehículos: «Cambiar» abre la lista; el seleccionado se resalta; al elegir otro, la tarjeta cambia; ir a «Mis servicios» y volver conserva la elección; cerrar sesión y entrar con otra cuenta no la conserva.
6. «Solicitar servicio» con el vehículo elegido llega a la dirección con **ese** tipo y **ese** vehículo en el encabezado de la pantalla; sin vehículo → aviso y escáner.
7. Con el máximo de servicios activos ya alcanzado: «Solicitar servicio» llega hasta el resumen y el servidor rechaza con su mensaje, igual que desde «Reservar lavado».
8. Carrusel: una tarjeta con «Recomendado», precio con formato, sin viñetas ni «Más popular»; se desliza y asoma la siguiente; «Ver todos» abre `reservar-lavado`; tipo sin precio válido deshabilitado (si lo hay).
9. Campana: abre «Aún no tienes notificaciones», sin punto rojo, con flecha para volver.
10. Sin conexión (modo avión): cada sección muestra su error con «Reintentar»; al volver la red y reintentar, solo esa se recarga; pull-to-refresh recarga las tres.
11. Nombre largo (cuenta de prueba con nombre largo): el saludo se recorta sin tapar la campana. Sin nombre: «¡Hola!». Sin foto: iniciales.
12. Texto grande del sistema: nada se sale de su casilla, los botones siguen visibles y el carrusel se puede usar.
13. Pantalla angosta (~320 dp o emulador pequeño), teléfono mediano y, si se puede, tableta: el contenido se centra con ancho máximo.
14. Barra inferior: 3 pestañas, la activa se distingue; no se tapa con el gesto/teclado; al abrir «editar servicio» y el teclado, la barra se oculta; tocar «Mis servicios» estando en un detalle vuelve a la lista.
15. Conductor y administrador: Home sin cambios.
16. Cuentas en estados especiales (sin verificar, políticas pendientes, desactivada): sus pantallas de siempre, sin Home.
17. Entrada a `/servicios` desde «Eliminar mi cuenta» y «Revocar» sigue funcionando.

## 10. Riesgos y preguntas abiertas

1. **Mover `servicios` a `(app)`** cambia la jerarquía de navegación: las pantallas siguen en el mismo Stack interno, pero ahora con barra inferior. Riesgo bajo; lo cubren las pruebas manuales 14 y 17.
2. **Orden de claves como secuencia:** correcto hoy; la prueba que fija el orden lo protege. Si prefieres una constante explícita en `estados.ts` (cambio aditivo en un archivo de la HU06), dímelo.
3. **Comparar fechas como texto ISO** supone que el backend siempre responde `…Z` con el mismo formato; así lo documenta `detalle.ts` («ISO 8601 en UTC»). Una prueba lo comprueba con ejemplos.
4. Los datos del conductor, ETA, rastreo, contador de notificaciones y ubicaciones guardadas **no tienen fuente**; el README listará qué hace falta en backend para cada uno.
