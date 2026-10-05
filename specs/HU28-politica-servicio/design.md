# HU28 — Política de servicio: aceptación previa a solicitar el lavado · Diseño

- **Cubre:** RF-01 a RF-28 y RNF-01 a RNF-10 de [requirements.md](requirements.md) (aprobado el 2026-10-05).
- **Estado:** Aprobado (Fase 2 SDD) el 2026-10-05, con los seis puntos de §9 tal cual y tres añadidos: la nota de caché y la advertencia de `legal:sync` en la puerta de §7.2, y la revisión de `Casilla` en las pruebas manuales de §7.1.
- **Sin migración.** La única acción en la base compartida es la **puerta** de §7 (activar y revertir una versión de prueba de la política), que ejecuta Sofía.
- **Resumen:** una casilla y un enlace en el resumen; la aceptación se registra **al solicitar** (con la versión que se mostró); el backend rechaza crear un servicio sin aceptación vigente con un 403 distinguible; editar, consultar y cancelar no cambian; y el 403 de aceptación **conserva** el `id` de la solicitud para no duplicar servicios.

## 1. Decisiones de diseño

| # | Decisión |
|---|---|
| A-1 | **La puerta es el guard que ya existe** (`RequiereAceptacionGuard`): se agrega `@RequiereAceptacion('servicio')` solo a `crear` y un mensaje con **código** para `servicio`. No hay guard nuevo. |
| A-2 | **El `code` viaja por el filtro de errores solo cuando la excepción lo trae.** Los demás errores no cambian de forma (una prueba lo fija). |
| A-3 | **`POST /aceptaciones` acepta `version` opcional** (opción (b)). Sin `version` se comporta exactamente como hoy. Con `version` distinto del vigente: 409 con `code`, sin registrar nada. |
| A-4 | **`GET /aceptaciones/estado` agrega `aceptadoAt`** (campo nuevo; nada se quita ni se renombra). |
| A-5 | **La app encapsula todo en un hook** (`usePoliticaServicio`) y un componente (`PoliticaServicio`): `resumen.tsx` cambia lo mínimo. La lógica pura (textos, códigos, cuándo se puede solicitar) va en `domain/` y se prueba sin pantalla. |
| A-6 | **La aceptación se registra al pulsar «Solicitar servicio»**, no al marcar la casilla, y **antes** de crear el servicio. Si la creación falla después, la aceptación queda registrada (es correcto). |
| A-7 | **El 403 con `POLITICA_SERVICIO_PENDIENTE` no renueva el `id`** de la solicitud (cambio acotado en `idempotencia.ts`). |
| A-8 | **La línea de cancelación** («Puedes cancelar sin cargo hasta 2 horas antes de la recogida.») es una constante de la app, siempre visible. |
| A-9 | **La fecha de aceptación se muestra con `fechaLegible`** (la función que ya usa la app para los documentos legales: «5 de octubre de 2026», hora de Colombia, sin `Intl`), no `dd/mm/aaaa`. Es la única desviación de redacción de los requisitos (RF-04 dice «fecha legible»). |

## 2. Backend

### 2.1 La puerta en `POST /servicios` (RF-10 a RF-16)

`backend/src/servicios/presentation/servicios.controller.ts`: se agrega el decorador a `crear` (el comentario que dejó la HU06 marca el lugar):

```ts
@Post()
@RequiereAceptacion('servicio')
async crear(...) { ... }
```

**Nada más en ese archivo.** Editar, consultar y cancelar siguen sin decorador (RF-14); `reglas`, `catalogo` y `vehiculos` tampoco.

**Orden de evaluación** (no cambia, solo se agrega el último eslabón para esta ruta): JWT → rol `cliente` → políticas generales pendientes → **aceptación de la política de servicio** → caso de uso (identidad verificada, `id` repetido, vehículo, tipo, hora, límite, creación). Por eso:

| Situación | Respuesta |
|---|---|
| Sin sesión | 401 |
| Conductor, administrador o sin rol | 403 con **su** mensaje de rol (no el de aceptación) |
| Políticas generales pendientes | 403 «Debes aceptar la nueva versión de nuestras políticas» (sin `code`) |
| **Sin aceptación vigente de la política de servicio** | **403** `{ statusCode: 403, message: 'Debes aceptar la política de servicio y cancelación', code: 'POLITICA_SERVICIO_PENDIENTE' }` |
| Con aceptación pero identidad sin verificar | 403 «Verifica tu identidad para solicitar un servicio» (en el caso de uso, sin `code`) |
| Todo bien | 201 (200 si es el reintento idempotente) |

Un cliente con identidad sin verificar **y** sin aceptación ve primero el 403 de aceptación (borde sin importancia: la app no lo deja llegar al resumen sin identidad verificada).

**`requiere-aceptacion.guard.ts`** (`backend/src/legal/presentation/`):

```ts
const MENSAJES: Partial<Record<TipoAceptable, string>> = {
  biometria: 'Debes autorizar el tratamiento de tus datos biométricos antes de verificar tu identidad',
  servicio: 'Debes aceptar la política de servicio y cancelación',
};
// Solo los tipos con código lo llevan; `biometria` sigue sin él (su cuerpo no cambia).
const CODIGOS: Partial<Record<TipoAceptable, string>> = { servicio: CODIGO_POLITICA_SERVICIO_PENDIENTE };

// ...
const message = MENSAJES[tipo] ?? 'Debes aceptar este documento para continuar';
const code = CODIGOS[tipo];
throw new ForbiddenException(code ? { message, code } : message);
```

Los códigos viven en `backend/src/legal/domain/codigos.ts`: `CODIGO_POLITICA_SERVICIO_PENDIENTE = 'POLITICA_SERVICIO_PENDIENTE'` y `CODIGO_VERSION_NO_VIGENTE = 'VERSION_NO_VIGENTE'`.

**`http-exception.filter.ts`** (`backend/src/common/`): se agrega la lectura opcional del código, sin tocar lo demás.

```ts
res.status(statusCode).json(
  codigo ? { statusCode, message: extraerMensaje(exception), code: codigo } : { statusCode, message: extraerMensaje(exception) },
);

function extraerCodigo(exception: HttpException): string | undefined {
  const body = exception.getResponse();
  if (typeof body === 'string') return undefined;
  const code = (body as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}
```

Solo los dos errores nuevos llevan `code`; todos los demás conservan **exactamente** `{ statusCode, message }` (RF-12; prueba en §6).

**Sin versión vigente (RF-16):** `aceptoVigente` ya devuelve falso (el guard responde el mismo 403) y `GET /aceptaciones/estado` responde 404 «No hay una versión vigente de ese documento»; la app muestra «Por ahora no se puede solicitar: no pudimos cargar la política de servicio» con «Reintentar» y **sin** casilla.

### 2.2 `POST /aceptaciones` con `version` opcional (RF-27, RF-28)

- **DTO:** el cuerpo del `POST` pasa a su propio DTO, `AceptarDto` (`backend/src/legal/presentation/dto/aceptacion.dto.ts`), con `tipo` (igual que hoy) y `version` **opcional**: `@IsOptional() @IsString() @Matches(/^[0-9A-Za-z.\-]{1,20}$/)` con el mensaje «La versión no es válida» (largo máximo 20, como la columna). `AceptacionDto` (sin `version`) sigue sirviendo a `GET /aceptaciones/estado`: un `version` ahí sigue siendo un campo no permitido (400).
- **Servicio:** `aceptar(accessToken, userId, rol, tipo, version?)`:

```ts
const aceptable = this.validarTipo(rol, tipo);
const vigente = await this.vigente(aceptable);
if (version !== undefined && version !== vigente.version) {
  throw new ConflictException({
    message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala',
    code: CODIGO_VERSION_NO_VIGENTE,
  });
}
const aceptacion = await this.aceptaciones.registrar(accessToken, userId, aceptable, vigente.version);
this.cachePendientes.delete(userId);
return aceptacion;
```

- **Qué se registra:** siempre `vigente.version` (la decide el servidor); `version` solo sirve para **negarse** a registrar si ya no coincide. No se escribe nada en la base en ese caso.
- **Quién llama sin `version` (no cambia):** el registro y «Completa tu registro» (`prepararAlta`/`registrarEnAlta`, que ni siquiera pasan por `aceptar`), la autorización biométrica (`aceptar('biometria')`), la pantalla de re-aceptación (`aceptar(p.tipo)`) y el conductor. Todos envían `{ tipo }` y reciben lo de siempre. Una prueba lo fija en el backend y otra en la app (§6).
- **Respuesta 409:** `{ statusCode: 409, message, code: 'VERSION_NO_VIGENTE' }`.

### 2.3 `GET /aceptaciones/estado` con `aceptadoAt` (RF-18)

`EstadoAceptacion` agrega `aceptadoAt: string | null`:

```ts
const aceptadas = await this.aceptaciones.deUsuario(userId);
const delVigente = aceptadas.find((a) => a.tipo === aceptable && a.version === vigente.version);
const versionAceptada = versionAceptadaDe(aceptadas, aceptable, vigente);
return {
  aceptada: versionAceptada === vigente.version,
  versionVigente: vigente.version,
  versionAceptada,
  aceptadoAt: delVigente?.aceptadoAt ?? null,   // fecha y hora de la aceptación de la versión vigente
};
```

El valor es el que entrega la base (el mismo formato que ya devuelve `POST /aceptaciones`). **Compatible:** nada se quita ni se renombra. Las pruebas existentes que comparan el cuerpo completo (`legal.e2e-spec.ts`, líneas 50 y 57) se actualizan para incluir el campo nuevo.

### 2.4 Interacción con la idempotencia de la HU06 (decisión 7)

El guard corre **antes** del caso de uso, así que **no** mira si el `id` ya existe. Análisis de los escenarios:

| # | Escenario | Qué pasa | ¿Duplica? |
|---|---|---|---|
| 1 | Primer envío no creó nada (403 de aceptación); la persona acepta y reenvía | La app conserva el `id` (A-7); el reintento crea el servicio (201) | No |
| 2 | El primer envío **sí** creó el servicio y la respuesta se perdió; la política **no** cambió | Reintento con el mismo `id`: guard pasa, caso de uso devuelve 200 con el mismo servicio | No |
| 3 | Igual que 2, pero la política **cambió** antes del reintento | El guard responde 403 con `code`; la app **conserva el `id`**, pide aceptar, y el reintento con el mismo `id` devuelve **200 con el servicio ya creado** | **No** (con A-7; sin A-7, sí) |
| 4 | Como 3, pero la persona **no** acepta | El servicio queda creado en «solicitado»; lo verá y podrá cancelarlo en «Mis servicios» | No; residuo aceptado |
| 5 | Tras el 403 la persona vuelve atrás y **cambia datos** (dirección, hora…) | La huella cambia, el `id` se **renueva** (regla de la HU06) y, si el servicio anterior sí se había creado, **podría duplicarse** | **Límite que ya existía**; va al README |
| 6 | Carrera: la versión cambia entre la consulta del estado y la aceptación | `POST /aceptaciones` con la `version` mostrada responde 409; no se registra nada (opción (b)) | No aplica |

La alternativa de evaluar la aceptación dentro del caso de uso (después de buscar el `id`) eliminaría el residuo 4 pero **rompe D-2** (la puerta en el guard) y dejaría pasar un reintento sin aceptación; no se adopta.

## 3. App (Expo Go)

### 3.1 Lógica pura (`frontend/src/features/servicios/domain/politica-servicio.ts`)

```ts
export const SLUG_POLITICA_SERVICIO = 'politica-servicio-cancelacion';   // nombre del documento (contrato de la HU32)
export const CODIGO_POLITICA_PENDIENTE = 'POLITICA_SERVICIO_PENDIENTE';
export const CODIGO_VERSION_NO_VIGENTE = 'VERSION_NO_VIGENTE';
export const ETIQUETA_CASILLA = 'Acepto la política de servicio y cancelación';
// Texto de la APP (no del documento legal): lo cambiará la HU29 y está pendiente de Credilondon.
export const TEXTO_CANCELACION = 'Puedes cancelar sin cargo hasta 2 horas antes de la recogida.';

export interface EstadoPolitica { aceptada: boolean; versionVigente: string; aceptadoAt: string | null }

esPoliticaPendiente(error): boolean      // 403 con code POLITICA_SERVICIO_PENDIENTE
esVersionNoVigente(error): boolean       // 409 con code VERSION_NO_VIGENTE
puedeSolicitarPolitica(fase, estado, marcada): boolean   // fase 'listo' y (ya aceptada o casilla marcada)
mensajeVersionNueva(version): string     // «La política de servicio se actualizó (versión X). Léela y acéptala para continuar»
textoAceptada(version, aceptadoAt): string   // «Aceptaste la política de servicio v1.0 el 5 de octubre de 2026» (fechaLegible; sin fecha, solo la versión)
```

Ninguna de estas funciones usa el reloj del teléfono ni toca la red.

### 3.2 Hook `usePoliticaServicio` (`features/servicios/application/usePoliticaServicio.ts`)

Estado: `fase` (`cargando` | `error` | `listo`), `estado` (`EstadoPolitica | null`), `marcada`, `errorCarga` (texto), `aviso` (texto: cambio de versión o fallo de red al aceptar), `aceptando`.

| Función | Qué hace |
|---|---|
| `cargar()` | `GET /aceptaciones/estado?tipo=servicio`. Éxito: `fase = listo`, guarda el estado; si la versión vigente cambió respecto de la que había, **desmarca** la casilla. Fallo: si ya había estado en pantalla lo conserva y solo avisa; si no, `fase = error` con el mensaje (404 → «Por ahora no se puede solicitar: no pudimos cargar la política de servicio»). **No** usa `useEffect`: lo llama `resumen.tsx` desde su `useFocusEffect` (al abrir y al volver). |
| `marcar(valor)` | Marca o desmarca la casilla (empieza **sin marcar**; no se recuerda entre visitas si la versión cambió). |
| `aceptarSiHaceFalta()` | Si ya está aceptada → `'ok'`. Si no: `POST /aceptaciones { tipo: 'servicio', version: estado.versionVigente }`. Éxito → guarda `aceptada = true` con la versión y el `aceptadoAt` de la respuesta → `'ok'`. **409 `VERSION_NO_VIGENTE`** → `cargar()`, desmarca, `aviso = mensajeVersionNueva(...)` → `'cambio'`. **Sin red / otro error** → `aviso = mensajeDeError(...)`, conserva la casilla → `'error'`. Nunca lanza. |
| `alPoliticaPendiente()` | Para el 403 de `POST /servicios`: `cargar()`, desmarca y `aviso = mensajeVersionNueva(...)` con la versión vigente que devolvió. |
| `puedeSolicitar` | `puedeSolicitarPolitica(fase, estado, marcada)`. |

### 3.3 Componente `PoliticaServicio` (`features/servicios/presentation/PoliticaServicio.tsx`)

Solo presentación (recibe el estado del hook por props). De arriba abajo, **siempre** en este orden:

1. **La línea fija de cancelación** (`TEXTO_CANCELACION`), siempre visible, también cuando ya aceptó (RF-26).
2. Según la fase:
   - `cargando`: un indicador pequeño (el resto del resumen ya se ve).
   - `error`: aviso con el mensaje y «Reintentar» (no tapa los datos del resumen; el botón de solicitar queda deshabilitado).
   - `listo` y **ya aceptada**: «Aceptaste la política de servicio v1.0 el 5 de octubre de 2026» (`textoAceptada`) y el enlace **«Leer la política completa»**; sin casilla.
   - `listo` y **no aceptada**: `Casilla` **sin marcar** con `ETIQUETA_CASILLA` y, pegado debajo, el enlace «Leer la política completa».
3. Si hay `aviso` (cambio de versión o fallo de red), un `Aviso` con ese texto.

**El enlace** abre el visor existente: `router.push({ pathname: '/legal/[doc]', params: { doc: SLUG_POLITICA_SERVICIO } })`, que muestra el texto **desde el endpoint** (D-5) con su reintento y su manejo de errores. El enlace es un `Pressable` con área táctil de al menos 44 dp.

**No se obliga a leer** (S-2): el enlace es visible junto a la casilla y nada más.

### 3.4 Cambios en `resumen.tsx` (mínimos)

- Usa el hook y llama `politica.cargar()` dentro del `useFocusEffect` que ya pide reglas y catálogo.
- `puedeConfirmar` suma `politica.puedeSolicitar` (aquí estaba el comentario de la HU06).
- El comentario de la HU28 se reemplaza por `<PoliticaServicio ... />`, entre el resumen y el bloque de error.
- El botón dice **«Solicitar servicio»** (RF-24) y, tras un fallo (de envío o de aceptación), «Reintentar».
- `confirmar()`: después de la comprobación de la hora y **antes** de `asegurarId`:

```ts
const aceptacion = await politica.aceptarSiHaceFalta();      // no lanza
if (aceptacion !== 'ok') { /* libera envioEnCurso y enviando; el aviso ya está en pantalla */ return; }
// ... asegurarId + crearServicio, como hoy
```

- En el `catch` de `crearServicio`: si `esPoliticaPendiente(error)`, `registrarFalloDeEnvio(error)` (**conserva el `id`**, A-7) y `politica.alPoliticaPendiente()`; **no** se muestra el error genérico ni «Cambiar fecha y hora». Los demás errores siguen como hoy.
- **Todo lo escrito y la selección se conservan** en cualquier rama (viven en `SolicitudContext`).

### 3.5 Cambio acotado en `idempotencia.ts` (RF-20)

`debeReutilizarId(error)` agrega, **antes** de las reglas actuales: `if (esPoliticaPendiente(error)) return true;`. Con eso `idTrasError` conserva el `id` solo para ese 403; **los demás 4xx siguen renovándolo** (incluido el 409 de un `id` ajeno). Las pruebas existentes de la HU06 deben seguir en verde y se agrega la secuencia completa del escenario 3 de §2.4.

### 3.6 `core/legal/aceptaciones.ts`

- `EstadoAceptacion` agrega `aceptadoAt: string | null`.
- `aceptar(tipo, version?)` envía **exactamente** `{ tipo }` si no hay `version`, y `{ tipo, version }` si la hay, y **devuelve** la aceptación registrada (`{ tipo, version, aceptadoAt }`). Los llamadores actuales (`aceptar-politicas.tsx`, `ConAutorizacionBiometrica.tsx`) ignoran el valor de retorno: no cambian.

### 3.7 `Casilla` (componente compartido; cambio mínimo)

La fila de `Casilla` hoy no tiene alto mínimo (la caja mide 24 dp, `hitSlop` 6): con una etiqueta de una sola línea el área táctil queda en ~36 dp. Se agrega `minHeight: 44` a `styles.fila` (RNF-05). Efecto en las demás pantallas (registro, biometría, re-aceptación): solo un poco más de aire cuando la etiqueta cabe en una línea.

### 3.8 Textos (todos en español)

| Dónde | Texto |
|---|---|
| Etiqueta de la casilla | «Acepto la política de servicio y cancelación» |
| Enlace | «Leer la política completa» |
| Ya aceptada | «Aceptaste la política de servicio v1.0 el 5 de octubre de 2026» |
| Línea fija | «Puedes cancelar sin cargo hasta 2 horas antes de la recogida.» |
| Cambio de versión | «La política de servicio se actualizó (versión X). Léela y acéptala para continuar» |
| Sin versión vigente | «Por ahora no se puede solicitar: no pudimos cargar la política de servicio» |
| 403 del backend | «Debes aceptar la política de servicio y cancelación» |
| 409 del backend | «La versión que viste ya no es la vigente. Léela de nuevo y acéptala» |
| Botón | «Solicitar servicio» / «Reintentar» |

## 4. Diagramas de secuencia

**Flujo normal (la persona aún no aceptó la versión vigente):**

```mermaid
sequenceDiagram
    actor P as Cliente
    participant A as App (resumen)
    participant B as Backend
    participant D as Base (Supabase)

    P->>A: Abre el resumen
    A->>B: GET /servicios/reglas, /catalogo y GET /aceptaciones/estado?tipo=servicio
    B->>D: versión vigente y aceptaciones del usuario
    B-->>A: { aceptada: false, versionVigente: "1.0", versionAceptada: null, aceptadoAt: null }
    A-->>P: Línea de cancelación, casilla SIN marcar, enlace; botón deshabilitado
    P->>A: Toca «Leer la política completa»
    A->>B: GET /legal/politica-servicio-cancelacion
    B-->>A: texto y versión vigentes
    P->>A: Marca la casilla y pulsa «Solicitar servicio»
    A->>B: POST /aceptaciones { tipo: "servicio", version: "1.0" }
    B->>D: INSERT con el token del usuario (RLS: a su nombre y versión activa)
    B-->>A: 201 { tipo, version: "1.0", aceptadoAt }
    A->>B: POST /servicios (mismo id de la HU06)
    Note over B: Guard: ¿aceptó la vigente? sí → caso de uso
    B->>D: INSERT servicio (trigger de precio e historial)
    B-->>A: 201 servicio creado
    A-->>P: «Solicitud creada»
```

**La política cambia de versión (409 al aceptar y 403 al solicitar):**

```mermaid
sequenceDiagram
    actor P as Cliente
    participant A as App (resumen)
    participant B as Backend

    Note over P,A: A) No había aceptado y la política pasa a 1.1 mientras lee
    P->>A: Marca la casilla (leyó la 1.0) y pulsa «Solicitar servicio»
    A->>B: POST /aceptaciones { tipo: "servicio", version: "1.0" }
    B-->>A: 409 { message, code: "VERSION_NO_VIGENTE" } (no registra nada)
    A->>B: GET /aceptaciones/estado?tipo=servicio
    B-->>A: { aceptada: false, versionVigente: "1.1" }
    A-->>P: Casilla desmarcada + «La política se actualizó (versión 1.1)…»; conserva lo escrito

    Note over P,A: B) Había aceptado la 1.0 y la política pasa a 1.1 antes de confirmar
    P->>A: Pulsa «Solicitar servicio» (la app cree que ya aceptó)
    A->>B: POST /servicios (id X)
    B-->>A: 403 { message, code: "POLITICA_SERVICIO_PENDIENTE" }
    Note over A: El id X se CONSERVA (no se renueva)
    A->>B: GET /aceptaciones/estado?tipo=servicio
    B-->>A: { aceptada: false, versionVigente: "1.1" }
    A-->>P: Casilla desmarcada + aviso; conserva lo escrito
    P->>A: Marca y pulsa «Solicitar servicio»
    A->>B: POST /aceptaciones { tipo: "servicio", version: "1.1" }
    B-->>A: 201
    A->>B: POST /servicios (id X)
    B-->>A: 201 (o 200 con el mismo servicio si el primer envío sí se había creado)
```

## 5. Resolución de las siete preguntas de §5 de los requisitos

| # | Pregunta | Resolución |
|---|---|---|
| 1 | Cómo garantizar RF-07 sin romper D-4 | **Opción (b)**: `version` opcional en `POST /aceptaciones`, 409 con `code` si no es la vigente (§2.2). |
| 2 | Cómo se agrega `aceptadoAt` a `estado` | Campo nuevo en `EstadoAceptacion`, calculado de la aceptación de la versión vigente (§2.3). |
| 3 | Cómo pasa `code` por el filtro | El filtro lee un `code` opcional de la excepción; solo el 403 de aceptación y el 409 de versión lo traen (§2.1). |
| 4 | Dónde vive la lógica en la app | `usePoliticaServicio` + funciones puras de `domain/politica-servicio.ts` + componente `PoliticaServicio` (§3.1 a §3.3). |
| 5 | Cómo se conserva el `id` con el 403 | Cambio acotado en `debeReutilizarId` y prueba de la secuencia completa (§3.5, §2.4). Si tras el reintento el servidor devuelve 200 con el servicio que ya existía, es el camino de éxito normal (`registrarCreado`; la confirmación muestra ese servicio). |
| 6 | Cómo se provoca un cambio de versión en pruebas manuales sin tocar `legal/` | Copia temporal `1.1-prueba` del documento activo, activada y luego revertida con SQL (§7, **puerta**). |
| 7 | Área táctil de `Casilla` | No cumple 44 dp con una etiqueta de una línea: `minHeight: 44` en la fila (§3.7). |

## 6. Plan de pruebas

**Backend, unitarias**

- `http-exception.filter`: con una excepción que trae `code`, el cuerpo lleva `code`; **sin él, el cuerpo es exactamente `{ statusCode, message }`** (RF-12) para 400, 401, 403, 404, 409 y 500.
- `requiere-aceptacion.guard`: `servicio` sin aceptación → 403 con mensaje y `code`; `biometria` → **mismo mensaje y sin `code`** (su cuerpo no cambia); con la versión vigente aceptada pasa; con una versión anterior no; sin versión vigente → 403.
- `aceptaciones.service`: `aceptar` **sin** `version` registra la vigente (comportamiento de hoy, RF-27); con `version` igual a la vigente registra; con `version` distinto → `ConflictException` con `code` **y no llama a `registrar`**; `estado` devuelve `aceptadoAt` de la versión vigente (y nulo si no la aceptó o solo aceptó una anterior).
- `AceptarDto`: `version` opcional; formato inválido y más de 20 caracteres → 400; campos extra → 400; `AceptacionDto` (GET) sigue rechazando `version`.

**Backend, e2e**

- `servicios-politica.e2e-spec.ts` (nuevo, con la app completa y los repositorios en memoria): `POST /servicios` **sin** aceptación → 403 con el cuerpo exacto `{ statusCode, message, code }` y **no** se llama a `crear`; **con** aceptación → 201 y el reintento idempotente → 200; **tras un cambio de versión** (el documento vigente pasa a 1.1) → 403 y tras aceptar la 1.1 → 201; **editar, consultar y cancelar** (`PATCH`, `GET /servicios`, `GET /servicios/:id`, `POST …/cancelar`, `reglas`, `catalogo`, `vehiculos`) **sin aceptación** → funcionan; conductor y administrador → 403 de rol (no el de aceptación); sin sesión → 401; con políticas generales pendientes → su 403 (sin `code`); identidad sin verificar **con** aceptación → su 403.
- **Cuerpo de los demás errores (RF-12):** una prueba recorre errores representativos de las rutas existentes (401, 403 de rol, 403 de políticas, 404, 400 de validación, 409 de límite, 500) y comprueba `Object.keys(body)` igual a `['message', 'statusCode']`.
- `legal.e2e-spec.ts`: se actualizan los dos `toEqual` de `estado` para incluir `aceptadoAt`; nuevas pruebas: `POST /aceptaciones` con `version` vigente → 201; con otra → **409 con el cuerpo exacto** y sin fila nueva; **sin `version` → igual que hoy** para `servicio`, `biometria` y `terminos` (RF-27); el flujo de registro, la autorización biométrica y la re-aceptación siguen en verde sin tocarlos.

**App, unitarias**

- `politica-servicio.test.ts`: `esPoliticaPendiente` y `esVersionNoVigente` (código y estado correctos; el mismo estado sin código no cuenta), `puedeSolicitarPolitica` (todas las combinaciones), `mensajeVersionNueva`, `textoAceptada` (con y sin fecha; fecha inválida), y que `TEXTO_CANCELACION` es la frase aprobada.
- `idempotencia.test.ts`: el 403 con `POLITICA_SERVICIO_PENDIENTE` **conserva** el `id`; los demás 403 y todos los 4xx **siguen renovándolo**; secuencia del escenario 3 (respuesta perdida → 403 → aceptar → mismo `id` → 200).
- `aceptaciones.test.ts` (core/legal): `aceptar('biometria')` envía el cuerpo **exactamente** `{ tipo: 'biometria' }` (RF-27); `aceptar('servicio', '1.0')` envía `{ tipo, version }` y devuelve la aceptación; `estadoAceptacion` acepta `aceptadoAt`.
- Una prueba de que `resumen.tsx` ya no dice «Confirmar solicitud» y que el componente nunca recibe el reloj del teléfono para decidir (misma idea que `sin-reloj-del-telefono.test.ts`).

**`test:rls` (solo el archivo; la corrida la confirmas tú — RNF-02)**

Un script nuevo, **`backend/scripts/probar-rls-hu28.mjs`**, encadenado al final de `npm run test:rls`, con dos cuentas cliente temporales y una versión **inactiva temporal** del documento `servicio` (`hu28-rls-inactiva`), todo borrado al terminar (las aceptaciones se borran en cascada con la cuenta). Comprueba, **para el tipo `servicio`**:

1. A registra su aceptación de la versión **vigente** con su token → funciona.
2. A intenta registrar una aceptación **a nombre de B** → rechazada (`42501`).
3. A intenta registrar la versión **inactiva** → rechazada (`42501`).
4. A intenta una versión que **no existe** → rechazada.
5. Sin sesión (llave pública sola) → rechazada.
6. A intenta **modificar** su aceptación (cambiar su versión) → no afecta ninguna fila y no cambia nada.
7. A intenta **borrar** su aceptación → no afecta ninguna fila y la aceptación sigue.
8. B **no ve** las aceptaciones de A; A ve las suyas.
9. Limpieza: no queda ninguna fila ni cuenta temporal (conteos en 0).

(Los scripts de la HU32 ya comprueban lo mismo con otros tipos; este lo demuestra para `servicio`, que no tiene aceptaciones todavía.)

**App, lint y compilación:** `tsc`, lint sin errores nuevos (línea base de `develop`), bundle de Android.

## 7. Pruebas manuales en Expo Go y la puerta de la versión de prueba

### 7.1 Lista (celular físico, backend recompilado y reiniciado)

1. **Casilla y botón:** un cliente que nunca aceptó ve la línea de cancelación, la casilla **sin marcar** y «Solicitar servicio» **deshabilitado**; al marcar, se habilita; «Leer la política completa» abre el texto desde el servidor.
2. **Aceptar y solicitar:** marcar y solicitar registra la aceptación y crea el servicio; la base (consulta de solo lectura) muestra la fila de `aceptaciones_politica` con versión `1.0` y fecha y hora.
3. **Ya aceptada:** en la siguiente solicitud ve «Aceptaste la política de servicio v1.0 el …» y la línea de cancelación, sin casilla, con el botón habilitado.
4. **Texto sin cargar** (modo avión al abrir el resumen sin datos): mensaje con «Reintentar», sin poder solicitar; con datos ya cargados, el aviso no los tapa.
5. **Falla de red al aceptar:** mensaje y «Reintentar», sin perder lo escrito; al recuperar la red se registra y se crea **un solo** servicio.
6. **Doble toque** en «Solicitar servicio»: una sola aceptación y un solo servicio.
7. **Editar, consultar y cancelar** un servicio con la política cambiada: siguen funcionando.
8. **Interfaz:** casilla con área táctil cómoda, ningún texto desbordado, nunca «NaN» ni «undefined» (iPhone y Android real).
9. **Cambio de versión** (con el SQL de abajo): escenarios A y B del diagrama; después se revierte.
10. **`Casilla` en las demás pantallas** (por el cambio de `minHeight`): mírala en el **registro** (casillas de términos y privacidad), en la **autorización biométrica** y en la **re-aceptación de políticas**: debe verse igual que antes (algo más de aire solo si la etiqueta cabe en una línea), con la casilla alineada con su texto, sin recortes ni desbordes, en iPhone y en Android real.

### 7.2 Cómo provocar el cambio de versión sin tocar `legal/` (PUERTA)

> **Puerta de aprobación: escribe en la base compartida. No la ejecuto yo.** La ejecutas tú en un momento tranquilo y **avisando al equipo**: mientras la copia `1.1-prueba` esté activa, **cualquier cliente del equipo que intente solicitar un servicio recibirá el 403** hasta aceptar esa versión (y todos los clientes verán la casilla de nuevo). Después de las pruebas se revierte.

**Caché del backend (verificado en el código):** la versión vigente de los documentos **no se guarda en caché**: el guard de aceptación (`aceptoVigente`), `GET /aceptaciones/estado` y `POST /aceptaciones` leen `documentos_legales` y `aceptaciones_politica` **en cada petición**. La única caché del backend es la de `AceptacionesService.tiposPendientes` (**60 s por usuario**), que solo usa el guard de políticas generales y solo para los documentos del registro (términos, privacidad, antecedentes); **`servicio` no está ahí**. Por lo tanto, tras activar `1.1-prueba` el cambio **se nota de inmediato**, sin esperar ni reiniciar nada. En la app, `useDocumentos` guarda en memoria la lista de `GET /legal` mientras la app esté abierta, pero la HU28 **no** la usa (el enlace lleva el `slug` fijo y el visor pide el texto al servidor cada vez), así que tampoco hace falta cerrar la app.

> **⚠ Nadie debe correr `legal:sync` mientras `1.1-prueba` esté activa.** `legal:sync` activaría la versión que figura en `legal/politica-servicio-cancelacion.md` (la 1.0) y desactivaría la de prueba a mitad de las pruebas (o, con cambios en `legal/`, publicaría otra versión sobre ella). Avisa al equipo junto con el aviso de que los clientes verán la casilla de nuevo.

**Qué hace:** crea una copia **temporal** de la política `servicio` con versión `1.1-prueba` (mismo texto más una nota de prueba al final), la activa y desactiva la `1.0`. La `1.0` **no se toca** (conserva su fecha de vigencia). El texto de `legal/` no cambia. Usa la versión `1.1-prueba` y no `1.1` para no chocar con una futura `1.1` real publicada con `legal:sync`.

**Antes (solo lectura):** debe haber exactamente una fila activa, la `1.0`.

```sql
select tipo, version, activo, vigente_desde
from public.documentos_legales
where tipo = 'servicio'
order by version;
```

**Activación:**

```sql
begin;

-- Precondiciones: una sola versión activa (la 1.0) y que la de prueba no exista todavía.
do $$
begin
  if (select count(*) from public.documentos_legales where tipo = 'servicio' and activo and version = '1.0') <> 1 then
    raise exception 'Se esperaba exactamente una versión activa 1.0 de la política de servicio';
  end if;
  if exists (select 1 from public.documentos_legales where tipo = 'servicio' and version = '1.1-prueba') then
    raise exception 'Ya existe la versión 1.1-prueba: revisa antes de continuar';
  end if;
end $$;

-- 1) Copia temporal (inactiva) del documento activo.
insert into public.documentos_legales (tipo, version, slug, titulo, contenido_md, vigente_desde, activo)
select tipo, '1.1-prueba', slug, titulo,
       contenido_md || E'\n\n> **Versión de prueba 1.1 (HU28).** Se desactiva al terminar las pruebas.',
       now(), false
from public.documentos_legales
where tipo = 'servicio' and version = '1.0' and activo;

-- 2) Un solo activo por tipo: primero se desactiva la vigente y después se activa la copia.
update public.documentos_legales set activo = false
where tipo = 'servicio' and version = '1.0';

update public.documentos_legales set activo = true, vigente_desde = now()
where tipo = 'servicio' and version = '1.1-prueba';

-- Verificación dentro de la transacción: la activa debe ser la 1.1-prueba.
select tipo, version, activo, vigente_desde
from public.documentos_legales
where tipo = 'servicio'
order by version;

commit;
```

Si algo falla (por ejemplo, una restricción única inesperada sobre `slug`), la transacción se deshace y la base queda igual.

**Reversión (cuando terminen las pruebas):**

```sql
begin;

-- Precondiciones: la 1.1-prueba es la activa y la 1.0 existe.
do $$
begin
  if (select count(*) from public.documentos_legales where tipo = 'servicio' and activo and version = '1.1-prueba') <> 1 then
    raise exception 'Se esperaba la versión 1.1-prueba activa';
  end if;
  if not exists (select 1 from public.documentos_legales where tipo = 'servicio' and version = '1.0') then
    raise exception 'No existe la versión 1.0 de la política de servicio';
  end if;
end $$;

-- Un solo activo por tipo: primero se desactiva la de prueba y después se reactiva la 1.0
-- (su fecha de vigencia original no se toca).
update public.documentos_legales set activo = false
where tipo = 'servicio' and version = '1.1-prueba';

update public.documentos_legales set activo = true
where tipo = 'servicio' and version = '1.0';

select tipo, version, activo, vigente_desde
from public.documentos_legales
where tipo = 'servicio'
order by version;

commit;
```

**Después de revertir:** quien aceptó **solo** la `1.1-prueba` verá de nuevo la casilla (debe aceptar la `1.0`); quien ya había aceptado la `1.0` sigue aceptado. La fila inactiva `1.1-prueba` es inofensiva (como las versiones anteriores que dejó la HU32).

**Limpieza opcional** (solo si quieres borrar del todo la versión de prueba y las aceptaciones de **cuentas de prueba** que la aceptaron; no borres aceptaciones de personas reales):

```sql
-- Vista previa: cuántas aceptaciones tiene la versión de prueba.
select count(*) from public.aceptaciones_politica where tipo = 'servicio' and version = '1.1-prueba';

-- Solo si todas son de cuentas de prueba:
delete from public.aceptaciones_politica where tipo = 'servicio' and version = '1.1-prueba';
delete from public.documentos_legales where tipo = 'servicio' and version = '1.1-prueba' and not activo;
```

## 8. Riesgos y notas

- **Despliegue:** la HU28 exige que el documento `servicio` tenga versión **activa** (hoy la tiene: 1.0). Si alguien la desactiva, **nadie** puede crear servicios hasta reactivarla.
- **Pendientes del equipo con Credilondon y legal (no de esta HU):** el aviso de borrador y los marcadores del texto; la línea de cancelación de la app (texto propio, la cambiará la HU29); la tensión del bloqueo de 2 h de la HU06 con lo que el texto legal promete para menos de 2 h.
- **Evidencia:** sin columna en `servicios` (S-4); la versión aceptada al crear se deduce de `aceptaciones_politica` (usuario, tipo, versión, fecha). `ON DELETE CASCADE` de `user_id`: nota para la HU33 y legal (README).
- **Límite que ya existía** (README): si tras el 403 la persona vuelve atrás y cambia datos, el `id` se renueva y podría duplicarse un servicio que sí se había creado.
- **La aceptación se registra antes de crear el servicio:** si la creación falla después (límite de activas, hora, etc.), la aceptación queda registrada; es correcto.

## 9. Puntos que quedan para tu aprobación

1. **Versión de prueba `1.1-prueba`** (en vez de `1.1`) para no chocar con una futura `1.1` real; el texto lleva una nota de prueba al final.
2. **Fecha con `fechaLegible`** («5 de octubre de 2026») en lugar de `dd/mm/aaaa` (A-9).
3. **`minHeight: 44` en `Casilla`**, componente compartido (afecta de forma leve a registro, biometría y re-aceptación).
4. **Script nuevo `probar-rls-hu28.mjs`** encadenado a `test:rls` (en vez de ampliar el de la HU32).
5. **Mensaje del 409:** «La versión que viste ya no es la vigente. Léela de nuevo y acéptala».
6. **Mensaje sin versión vigente:** «Por ahora no se puede solicitar: no pudimos cargar la política de servicio».
