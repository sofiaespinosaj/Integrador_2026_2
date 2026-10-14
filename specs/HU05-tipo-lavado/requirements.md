# HU05 — Selección del tipo de lavado · Requisitos

- **Historia:** Como cliente, quiero seleccionar el tipo de lavado (básico a premium «10/10») para adaptar el servicio a mi vehículo.
- **Prioridad:** Must Have (backlog)
- **Criterios del backlog:** catálogo dinámico con descripción y precios; selección de un vehículo previamente registrado. IA: N/A.
- **Estado:** Aprobado (Fase 2 SDD) el 2026-10-04. Respuestas del equipo: «Continuar» guarda la selección y muestra «Siguiente paso: dirección y hora (próximamente)» sin navegar; `tipos_lavado.id` es `uuid`; endpoint mínimo en `servicios` con `@Roles('cliente')` sin tocar HU03; SOAT vencido queda fuera (posible requisito, va al README). Ajuste de RF-15/CA-09 aprobado en la Fase 3.
- **Rama:** `feature/HU05-tipo-lavado` (merge de `987c174` de Santiago sobre `develop` @ `7e665e7`).
- **Insumos:** [diagnostico.md](diagnostico.md), [investigacion-rls-vehiculos.md](investigacion-rls-vehiculos.md).
- **Fuera de alcance:** crear la solicitud de servicio (HU06), política de servicio (HU28), eliminación de cuenta (HU33), edición del catálogo por el administrador.

Estado de cada requisito según el diagnóstico: ✅ ya implementado · 🟡 parcial · ❌ falta. **Solo 🟡 y ❌ generan tareas.**

---

## 1. Requisitos funcionales (EARS)

| ID | Requisito | Estado | Base |
|---|---|---|---|
| RF-01 | **Cuando** el cliente abre la pantalla de reserva, **el sistema debe** mostrar el catálogo de tipos de lavado activos, ordenados de menor a mayor precio, con nombre, descripción y precio. | 🟡 | Santiago lista, ordena y describe; el precio sale sin formato. |
| RF-02 | **El sistema debe** mostrar el precio en pesos colombianos, sin decimales y con separador de miles (ej. `$ 45.000`). | ❌ | Hoy `$45000`. |
| RF-03 | **El sistema debe** leer los tipos de lavado y sus precios de la tabla `tipos_lavado` de la base de datos (solo `activo = true`); ni los nombres ni los precios pueden estar escritos en el código. | ✅ | `supabase-servicios.gateway.ts`. |
| RF-04 | **Cuando** el cliente toca un tipo de lavado, **el sistema debe** marcarlo como seleccionado y desmarcar el anterior. | ✅ | `WashTypeCard`. |
| RF-05 | **Cuando** el cliente tiene vehículos registrados, **el sistema debe** listarlos (placa, marca, línea) para que elija uno. | 🟡 | Funciona con un endpoint propio duplicado de HU03 (`GET /servicios/vehiculos`) que, con el RLS actual, devolvería siempre vacío (ver investigación). Debe usar el listado de HU03. |
| RF-06 | **El sistema debe** devolver y mostrar únicamente los vehículos del cliente autenticado, nunca los de otro cliente. | 🟡 | El filtro existe en el código de HU03 (llave de servicio); falta prueba y falta la política RLS de lectura. |
| RF-07 | **Si** el cliente no tiene vehículos registrados, **entonces el sistema debe** mostrar un mensaje claro y un botón «Registrar vehículo» que lleve a `escanear-tarjeta`, y **debe** poder volver a esta pantalla después de registrarlo (ver su vehículo nuevo sin reiniciar la app). | ❌ | Hoy solo dice «No tienes vehículos registrados.» y no ofrece salida. |
| RF-08 | **Si** el catálogo viene vacío, **entonces el sistema debe** mostrar «Por ahora no hay tipos de lavado disponibles» y una acción de reintentar, sin permitir continuar. | ❌ | Hoy muestra la lista en blanco. |
| RF-09 | **Si** falla la carga (sin red, error del servidor, tiempo de espera), **entonces el sistema debe** mostrar un mensaje en español y un botón «Reintentar» sin perder las selecciones ya hechas. | 🟡 | Hay error + Reintentar (todo o nada); falta conservar la selección. |
| RF-10 | **Cuando** el cliente haya elegido un tipo de lavado **y** un vehículo, **el sistema debe** habilitar «Continuar» y mostrar un resumen (tipo, precio, vehículo). **Mientras** falte alguno, **el sistema debe** mantenerlo deshabilitado. | 🟡 | Existe «Confirmar Reserva» que muestra un éxito falso (RF-14). |
| RF-11 | **Cuando** el cliente pulse «Continuar», **el sistema debe** guardar el resultado de la selección en el estado compartido de la app (contrato en §3) y no debe crear nada en la base de datos. | ❌ | Hoy es un stub. |
| RF-12 | **El sistema debe** permitir usar los endpoints del catálogo y de vehículos solo al rol `cliente`; **si** un conductor o un administrador los llama, **entonces debe** responder 403 «No tienes permiso para esta acción». | ❌ | Sin `@Roles('cliente')`; a un conductor le da 500. |
| RF-13 | **El sistema debe** mostrar el botón de ir a reservar solo a clientes. | ✅ | `index.tsx`. |
| RF-14 | **El sistema no debe** exponer `POST /servicios/solicitar` ni mostrar un mensaje de éxito sin que se haya creado un servicio. | ❌ | Decisión del equipo: eliminarlo (lo reemplaza la HU06). |
| RF-15 | **El sistema no debe** tener ninguna ruta de esta HU que reciba cuerpo, y **no debe** aceptar ni usar un precio, monto o descuento que venga del cliente; el precio siempre se lee de `tipos_lavado`. (El 400 por campo extra, con el `ValidationPipe` global, se prueba en la HU06, que sí tiene DTO.) | 🟡 | Tras eliminar `POST /servicios/solicitar` no queda ruta con cuerpo; falta la prueba que lo demuestre. |
| RF-16 | **El sistema debe** exigir sesión válida en todas las rutas de esta HU; **si** el token falta o venció, **entonces debe** responder 401 y la app debe llevar al cliente a iniciar sesión. | ✅ | `JwtAuthGuard` global. |
| RF-17 | **Si** el usuario tiene políticas pendientes de aceptar, **entonces** las rutas de esta HU deben responder 403 como ya hace `PoliticasGuard` y la app debe llevarlo a aceptarlas. | ✅ | Guard global; no requiere cambios. |
| RF-18 | **Para poder probar** la pantalla, **la base de datos debe** tener tipos de lavado de prueba: Estándar $45.000 y 10/10 $90.000, marcados como valores provisionales pendientes de Credilondon, cargados con una migración de datos idempotente (sin duplicar filas si se ejecuta dos veces). | ❌ | Hoy hay 2 filas (Básico $30.000, Premium $60.000). Migración propuesta en Fase 3; no se ejecuta sin aprobación. |
| RF-19 | **El sistema debe** permitir leer, con el token del cliente, solo los vehículos propios (política RLS `select` por `cliente_id`), sin dar escritura directa de `vehiculos` por token. | ❌ | `vehiculos` tiene RLS activo y ninguna política. Migración propuesta en Fase 3; no se ejecuta sin aprobación. |

---

## 2. Criterios de aceptación (Dado / Cuando / Entonces)

**CA-01 · Catálogo (RF-01, RF-02, RF-03)**
- *Dado* un cliente con sesión y `tipos_lavado` con 2 filas activas y 1 inactiva, *cuando* abre la pantalla, *entonces* ve solo las 2 activas, de menor a mayor precio, cada una con nombre, descripción y precio como `$ 45.000`.
- *Dado* que un administrador cambia el precio de un tipo en la base, *cuando* el cliente reabre la pantalla, *entonces* ve el precio nuevo sin actualizar la app.

**CA-02 · Seleccionar tipo (RF-04)**
- *Dado* el catálogo visible, *cuando* toca «Estándar» y luego «10/10», *entonces* solo «10/10» queda marcado.

**CA-03 · Seleccionar vehículo (RF-05, RF-06)**
- *Dado* un cliente con 2 vehículos y otro cliente con 3, *cuando* el primero abre la pantalla, *entonces* ve exactamente sus 2 y puede elegir uno.
- *Dado* el mismo cliente, *cuando* intenta usar el `vehiculoId` de un vehículo ajeno al llamar la API, *entonces* no lo recibe en su listado y, en HU06, la solicitud con ese ID será rechazada.

**CA-04 · Sin vehículos (RF-07)**
- *Dado* un cliente sin vehículos, *cuando* abre la pantalla, *entonces* ve el catálogo, un aviso «Aún no tienes vehículos registrados» y el botón «Registrar vehículo»; *cuando* lo pulsa y registra uno, *entonces* al volver ve su vehículo en la lista sin reiniciar la app.
- *Dado* ese cliente, *entonces* «Continuar» permanece deshabilitado.

**CA-05 · Catálogo vacío (RF-08)**
- *Dado* que no hay tipos activos, *cuando* abre la pantalla, *entonces* ve «Por ahora no hay tipos de lavado disponibles», un botón «Reintentar» y «Continuar» deshabilitado.

**CA-06 · Fallo de red (RF-09)**
- *Dado* un cliente sin conexión, *cuando* abre la pantalla, *entonces* ve un mensaje en español y «Reintentar»; *cuando* recupera la red y pulsa «Reintentar», *entonces* carga el catálogo y los vehículos.
- *Dado* que ya eligió un tipo y falla un reintento, *entonces* su elección no se pierde.

**CA-07 · Continuar (RF-10, RF-11, RF-14)**
- *Dado* un tipo y un vehículo elegidos, *cuando* pulsa «Continuar», *entonces* la selección queda guardada en el estado compartido, no se crea ningún registro en la base y no aparece un mensaje de «servicio solicitado».
- *Dado* que falta uno de los dos, *entonces* «Continuar» está deshabilitado.

**CA-08 · Roles (RF-12, RF-13)**
- *Dado* un conductor o un administrador con sesión, *cuando* llama `GET /servicios/catalogo` o el listado de vehículos de esta HU, *entonces* recibe 403 «No tienes permiso para esta acción».
- *Dado* un conductor, *entonces* no ve el botón de reservar.

**CA-09 · Sin precios del cliente (RF-15)**
- *Dado* un cliente, *cuando* hace `POST /servicios/solicitar` con un `precio`, *entonces* recibe 404 (la ruta ya no existe) y no cambia nada.
- *Dado* un cliente, *cuando* llama `GET /servicios/catalogo?precio=1`, *entonces* el parámetro se ignora y el precio devuelto es el de la base.
- *Dado* el contrato de selección (§3), *entonces* no contiene ningún campo de precio que la HU06 deba creer.

**CA-10 · Sesión y políticas (RF-16, RF-17)**
- *Dado* un token vencido, *cuando* abre la pantalla, *entonces* la API responde 401 y la app lo lleva a iniciar sesión.
- *Dado* un cliente con políticas pendientes, *cuando* llama la API, *entonces* recibe 403 «Debes aceptar la nueva versión de nuestras políticas».

**CA-11 · Base de datos (RF-18, RF-19)**
- *Dado* que se ejecuta dos veces la migración de datos de prueba, *entonces* hay exactamente un «Estándar» y un «10/10».
- *Dado* un cliente A con un vehículo, *cuando* el cliente B consulta `vehiculos` con su token, *entonces* obtiene 0 filas; *cuando* A consulta, *entonces* obtiene el suyo; *cuando* cualquiera intenta `insert`, `update` o `delete` directo con su token, *entonces* la base lo rechaza.

---

## 3. Contrato de la selección (para la HU06)

HU05 **no crea** el servicio. Deja en la app una selección con esta forma:

```ts
// frontend/src/features/servicios/domain/tipos.ts
interface SeleccionLavado {
  tipoLavadoId: string; // id tal como lo devuelve GET /servicios/catalogo
  vehiculoId: string;   // id de un vehículo del cliente (GET /vehiculos)
  // Solo para mostrar en el resumen; NO son datos de confianza:
  resumen: { tipoNombre: string; precioMostrado: number; vehiculoEtiqueta: string };
}
```

Reglas del contrato:
1. **Solo los IDs son la selección.** `resumen` sirve para pintar pantallas; **no se envía al backend**.
2. **El precio nunca viaja del cliente al backend.** La HU06 enviará `{ tipoLavadoId, vehiculoId, …datos de la HU06 }`; el backend leerá el precio de `tipos_lavado` y el trigger de la base lo fijará.
3. **La HU06 debe verificar en el backend** que el vehículo pertenece al cliente y que el tipo está activo, y **debe exigir `identidadVerificada = true`**. HU05 no lo exige porque solo lee el catálogo.
4. El estado compartido de la selección se detalla en `design.md`.
5. La escritura en `servicios` y la política `cliente_solicita_servicio` (INSERT) quedan anotadas para la HU06.

---

## 4. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-01 | **Seguridad:** RLS activo en `tipos_lavado` y `vehiculos`; el catálogo es de solo lectura para el cliente; ningún cliente puede leer vehículos ajenos ni por API ni directo a la base. |
| RNF-02 | **Mínimo de datos:** la pantalla de selección solo usa `id`, `placa`, `marca`, `linea`, `modelo` y `color` del vehículo; no muestra ni guarda en el estado cédula del propietario, VIN, motor, chasis ni datos de SOAT/RTM. |
| RNF-03 | **Registros:** el backend no registra en logs datos personales del cliente ni de sus vehículos (placa incluida) en esta HU. |
| RNF-04 | **Llaves:** la llave de servicio no sale del backend; nada de llaves en el repositorio; las rutas nuevas usan el token del usuario o los repositorios existentes. |
| RNF-05 | **Idioma:** todo mensaje visible y todo error de la API en español. |
| RNF-06 | **Rendimiento:** el catálogo y los vehículos se piden en paralelo; la pantalla debe mostrar el contenido en menos de 3 s en red móvil con hasta 10 tipos y 20 vehículos, con indicador de carga mientras tanto. |
| RNF-07 | **Compatibilidad:** solo componentes y librerías compatibles con Expo Go; probado en celular físico. |
| RNF-08 | **Calidad:** pruebas unitarias y e2e en backend, prueba de RLS (`npm run test:rls`) y lista de pruebas manuales; lint sin advertencias nuevas. |

---

## 5. Preguntas abiertas (necesito tu respuesta antes de la Fase 3)

1. **¿Qué hace «Continuar» mientras no exista la HU06?** Propongo: guardar la selección y mostrar el resumen con el texto «Siguiente paso: dirección y hora (próximamente)», sin navegar a ninguna parte. Otra opción: ocultar «Continuar» y dejar solo el resumen.
2. **Tipo de la columna `id` de `tipos_lavado`** (¿`uuid` o `text`/`serial`?). Santiago lo trata como texto; si es `uuid`, el DTO de la HU06 podrá validarlo como UUID. Tienes el JSON de la consulta; solo necesito ese dato.
3. **¿Puedo agregar `@Roles('cliente')` al listado `GET /vehiculos` de HU03?** Es una línea en código de HU03 que hoy deja que conductor y administrador lo llamen (devuelven vacío). Alternativa: no tocar HU03 y crear un endpoint mínimo propio en `servicios` que reutilice su caso de uso.
4. **Vehículos no aptos:** esta HU deja elegir cualquier vehículo registrado. ¿Está bien, o se deben ocultar/avisar los que tengan SOAT vencido? (No lo pide el backlog; lo dejo fuera salvo que digas lo contrario.)

---

## Apéndice — Ajustes de interfaz (pedidos tras las pruebas manuales de T14, 2026-10-04)

Hallazgos de T14: las pruebas de comportamiento 2 a 8 pasaron; en la prueba 1 los precios salían como «$ NaN» en el celular. Causa probable: se usó un backend que no era el de esta rama (devolvía `precio_base` en lugar de `precioBase`, y `Math.round(undefined)` da `NaN`). La app debe resistir ese caso. No cambian los requisitos RF-01 a RF-19; esto los endurece y suma ajustes de interfaz.

| ID | Requisito | Estado |
|---|---|---|
| AI-01 | **Si** el precio de un tipo de lavado no es un número válido (ausente, `NaN`, infinito, negativo o texto), **entonces el sistema debe** mostrar «Precio no disponible» en lugar del precio, **no debe** permitir elegir ese tipo y **nunca** debe mostrar «NaN». (Refuerza RF-02.) | ❌ |
| AI-02 | **El sistema no debe** mostrar la etiqueta «Tu rol: …» en el Home, para ningún rol. | ❌ |
| AI-03 | **La pantalla «Reservar lavado» debe** respetar el espacio superior (safe area), usar el mismo encabezado y estilo que las demás pantallas de la app (patrón `FondoLavado` de Perfil, login y registro), tener una flecha para volver, y dejar espacio inferior para que no la tapen la barra de pestañas ni los botones flotantes. **El encabezado debe quedar fijo:** al desplazar el contenido, el título nunca queda debajo de la barra de estado del celular. | ❌ |
| AI-04 | **Ningún texto debe salirse de su casilla**, incluso en pantallas angostas (~320 dp): en el selector de vehículo, primera línea con marca y línea, segunda con placa, modelo y color, con ajuste de línea o recorte con «…»; lo mismo en las tarjetas de lavado y el resumen. | ❌ |
| AI-05 | **La app debe usar una sola fuente y una escala tipográfica definida en el tema** (`core/ui/tema.ts`), aplicada a todo lo de la HU05. La escala refleja los valores dominantes de la app (decisión del equipo, 2026-10-04): cuerpo 15, sección 20, título 30, etiqueta y detalle 14, ayuda 12. Las pantallas de otras HU no se modifican; se entrega la lista de diferencias para que el equipo decida. | ❌ |
| AI-06 | **Para el rol cliente, el Home debe** mostrar una tarjeta de acción («¿Listo para tu lavado?», con el botón «Reservar lavado» dentro y sin «Muy pronto») y **no debe** mostrar «Cerrar sesión» (su Perfil siempre está disponible cuando se muestra el Home). Conductor y administrador no cambian y conservan «Cerrar sesión» en el Home (el administrador no tiene Perfil). | ❌ (opción A aprobada el 2026-10-04) |

**Criterios (Dado / Cuando / Entonces):**
- **CA-12 (AI-01):** *Dado* un catálogo cuyo precio llega como `undefined`, `null`, `NaN`, texto o negativo, *cuando* se muestra la tarjeta, *entonces* dice «Precio no disponible», no se puede elegir y «Continuar» no se habilita con ese tipo.
- **CA-13 (AI-02):** *Dado* cualquier rol con sesión, *cuando* abre el Home, *entonces* no ve «Tu rol: …».
- **CA-14 (AI-03):** *Dado* un celular con muesca, *cuando* abre «Reservar lavado», *entonces* el encabezado no queda bajo la muesca, hay una flecha que vuelve al Home y el último botón se ve completo sobre la barra de pestañas. *Cuando* se desplaza el contenido, *entonces* el título y la flecha siguen fijos y nunca quedan bajo la hora ni la barra de estado.
- **CA-15 (AI-04):** *Dado* un vehículo con marca y línea largas y un celular de ancho pequeño, *cuando* se muestra el selector, *entonces* la marca y línea ocupan hasta dos líneas con «…», la segunda línea (placa, modelo, color) también se ajusta, y nada queda fuera de la tarjeta.
- **CA-16 (AI-05):** *Dado* el código de la HU05, *entonces* ningún tamaño ni peso de letra está escrito a mano: todos salen de la escala del tema, y ninguna pantalla define `fontFamily`.
