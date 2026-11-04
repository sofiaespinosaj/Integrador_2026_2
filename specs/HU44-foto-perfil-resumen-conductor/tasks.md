# HU44 — Foto de perfil y resumen del conductor asignado · Tareas (Fase 3)

Base: `requirements.md` y `design.md` (pendientes de aprobación). Una tarea = un commit (Conventional Commits, en español, rama `feature/HU44-foto-perfil-resumen-conductor`), push al terminar cada bloque.

**Revisión de Sofía (2026-11-03) incorporada:** Q-01 sí · Q-02 tabla · Q-03 sí (quitar foto: T-05b, T-07, T-09, T-10, T-12, M-19) · Q-04 aceptado · Q-05 no (T-17 eliminada) · Q-06 importar `analizarJpeg` · Q-07 sí (rótulo, T-24) · D-13 interruptor (T-22b) · D-14 alternativa no adoptada · R-07 **URGENTE** (T-R07).
**Leyenda:** 👤 acción de Sofía · **URGENTE** = antes de cualquier otra tarea · 🚧 **punto de control** (me detengo y espero tu «adelante») · RF = `requirements.md` · §n = `design.md` · ✅ se marca al terminar cada tarea.

**Reglas que siguen vigentes:**
- Las migraciones y `.sql` las escribo yo y **no las ejecuto**; las ejecuta Sofía. No toco Docker ni la base compartida.
- Las suites (`vitest`, `tsc`, `lint`) corren **de una en una y solas**. Los `test:hu*` y `test:rls:hu44` los corre Sofía.
- Tras cambiar el backend: `npm run build` + `docker restart lavacarti-backend` y aviso a Sofía (el `dist` se monta).
- Yo no creo cuentas, servicios ni fotos en la base compartida: las pruebas manuales usan cuentas desechables que crea y limpia Sofía («Eliminar mi cuenta»).
- Los avisos al equipo los envía Sofía (lista al final).
- **Línea base a medir en T-00** antes de cambiar código: `tsc` backend y frontend, `vitest` backend y frontend, `oxlint`, `expo lint` (hoy con errores previos), `expo export --platform android`. Ninguna medición puede empeorar.

**Orden:** E1 (foto propia) → 🚧 → E2 (conductor asignado) → 🚧 → E3 (resumen, HU33, HU32).

## Línea base medida (2026-11-03, `develop` + este commit de specs; antes de cambiar código)

| Medición | Resultado |
|---|---|
| Backend `npx tsc --noEmit` | 0 errores |
| Backend `npx vitest run` | 253 archivos · **5180 pruebas** en verde |
| Backend `npx oxlint src/ test/` | 0 errores, 0 advertencias (exit 0) |
| Frontend `npx tsc --noEmit` | 0 errores |
| Frontend `npx vitest run` | 164 archivos · **2500 pruebas** en verde |
| Frontend `npx expo lint` | exit 0, sin errores ni advertencias |
| Frontend `npx expo export --platform android` | exit 0 (bundle Android 7,4 MB; salida a la carpeta temporal, no al repo) |

Cada tarea y cada entrega se compara contra esta tabla: ninguna medición puede empeorar.
**T-01 (prefijos):** `git fetch` + listado de migraciones de todas las ramas remotas: la última es `20261101100000_hum3…`; `20261102000000` y `20261102000100` están libres.

---

## Entrega 0 — Verificación previa

| ID | Tarea | Archivos | Hecho cuando | Cubre |
|---|---|---|---|---|
| **T-R07** 👤☐ **URGENTE — hoy, antes de HU44** | **Rotar las credenciales expuestas** en `specs/HU34-antecedentes-policia/design.md`: `TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN` (consola de Twilio), `CAPTCHA_API_KEY` (anti-captcha) y `RUNT_SERVICE_API_KEY` (clave interna: generar una nueva y actualizar `backend/.env` y `runt_service`). Después, el dueño de HU34 quita los valores del documento y la clave del código (`didit-licencia.service.ts`, `http-runt.gateway.ts`, `verificaciones-orchestrator.service.ts`, `runt_service/app/config.py`) para que se lea solo de variables de entorno. Detalle de dónde están en `design.md` R-07. **Quitar el texto no basta:** están en el historial de `origin/main` y de decenas de ramas; la rotación es la corrección. (No hago yo esta tarea ni toco ese documento.) | — | Sofía confirma «rotadas» (sin pegar valores) | R-07 |
| **T-00** ✅ | 👤 **Consultas de solo lectura en la base compartida** (las escribo en `sql/verificar-previo.sql`, las ejecuta Sofía y me pega el resultado **sin datos personales**, solo conteos): (1) `count(*)` de `foto_perfil_url` no nula en `clientes` y `conductores`, y si empiezan por `http`; (2) tipo real de `conductores.estado_verificacion` (enum o varchar) y sus valores distintos con conteo; (3) políticas y permisos de `UPDATE` de `clientes`/`conductores` para `authenticated`; (4) lista de buckets y de políticas de `storage.objects`; (5) existencia de columnas de fecha de aprobación; (6) **señal de cuenta eliminada:** para conductores anonimizados de prueba, solo conteos de `nombre='Cuenta' and apellido='eliminada'`, de `rostro_verificado=false` y de su `estado_verificacion` (sin datos personales); (7) valores reales de `fuente`/`resultado` en `verificaciones_conductor` (insumo de D-14). Yo mido la línea base de las suites. | `sql/verificar-previo.sql`, este archivo | Resultados anotados en `design.md` §1 sin cambiar decisiones; línea base anotada | §1a, §1d, §1e |
| **T-01** ✅ | Confirmar prefijos de migración libres (`git fetch` + listar `supabase/migrations` de todas las ramas) y renombrar si hace falta. | — | Prefijos anotados | R-11 |

🚧 **Punto de control 0:** apruebas `requirements.md`, `design.md`, `tasks.md` y respondes las preguntas Q-xx.

---

## Entrega 1 — Foto de perfil propia (cliente y conductor)

| ID | Tarea | Archivos | Hecho cuando | Cubre |
|---|---|---|---|---|
| **T-02** ✅ (escritas; las ejecuta Sofía en T-03) | **Migraciones A y B** (tabla y bucket) con guardas, `*-verificar.sql` y `*-reversa.sql` (§3). Encabezado «NO EJECUTADA — la ejecuta Sofía». LF, sin acentos raros en nombres. | `supabase/migrations/20261102000000_hu44_a_fotos_perfil.sql`, `…000100_hu44_b_bucket_perfiles.sql`, `specs/HU44…/sql/{A,B}-verificar.sql`, `{A,B}-reversa.sql` | Revisadas por lectura; MD5 anotado en `resultado-migraciones.md` | RF-03, RNF-02 |
| **T-03** 👤✅ | **Sofía ejecuta A y B** y corre los `verificar`; pega el resultado. | — | Tabla con RLS y 0 políticas; bucket privado | RF-03 |
| **T-04** ✅ | **Dominio y puertos del backend**: `ReglasFotoPerfil` (límites 2 MB, 200–4096 px, 10/h), errores `ErrorFotoPerfil` con códigos estables, puertos `AlmacenFotosPerfil`, `RepositorioFotosPerfil`, `PerfilDeUsuario`. Pruebas unitarias. | `backend/src/perfil-foto/domain/*`, `application/puertos.ts` + specs | `npx vitest run src/perfil-foto` en verde | RF-04 |
| **T-05** ✅ | **Casos de uso**: `ObtenerMiFoto`, `CambiarMiFoto` (flujo con compensación §4: analizar → subir → upsert → borrar anterior; fallo de base borra el nuevo). Pruebas: JPEG válido, no JPEG, PNG renombrado a `.jpg`, > 2 MB, girada, fuera de límites, EXIF con GPS (se quita), fallo de Storage, fallo de base (compensa), borrado del anterior que falla (no rompe), segundo cambio, administrador/sin perfil/cuenta no activa → 403. | `application/*.use-case.ts` + specs | vitest en verde | RF-02…RF-04, B14–B18 |
| **T-05b** ✅ | **Quitar foto en el backend (Q-03)**: puerto y servicio `BorrarFotoPerfil` (lista `<user_id>/` y borra todo en `perfiles-fotos`, y borra la fila de `fotos_perfil`; **idempotente**) y caso de uso `QuitarMiFoto` que lo usa y comparte el contador de ritmo con `CambiarMiFoto`. Pruebas unitarias: con foto, sin foto (200 sin error), dos veces seguidas, falla de Storage (error 503, la fila no se borra y el reintento termina), falla de base tras borrar el archivo (el reintento termina), ritmo compartido (10 entre subir y quitar), administrador/sin perfil/cuenta no activa → 403. Es el mismo servicio que usará HU33 (T-25). | `application/borrar-foto-perfil.ts`, `quitar-mi-foto.use-case.ts` + specs | `npx vitest run src/perfil-foto` en verde | RF-13, RF-10, B19, B20 |
| **T-06** ✅ | **Infraestructura**: `SupabaseAlmacenFotosPerfil` (bucket `perfiles-fotos`, `upsert:false`, `createSignedUrl`, nunca errores crudos), `SupabaseRepositorioFotosPerfil`, `LimitadorCambios` (patrón HU13, ventana 1 h). Pruebas con dobles (sin red). Importa `analizarJpeg` de HU13 sin modificarlo. | `infrastructure/*` + specs | vitest en verde; prueba de contrato: ningún archivo registra rutas ni URLs en logs | RF-03, RF-04, RNF-01 |
| **T-07** ✅ | **Controlador y módulo**: `GET/PUT/DELETE /perfil/foto`, DTO, filtro de errores → códigos HTTP; importar `PerfilFotoModule` en `app.module.ts`. Pruebas de contrato (decoradores, límites del interceptor, sin id en el cuerpo). | `presentation/*`, `perfil-foto.module.ts`, `app.module.ts` | `npx tsc --noEmit` (backend) sin errores; vitest en verde; `oxlint` sin errores nuevos | RF-02, RF-04 |
| **T-08** ☐ | **Build y reinicio**: `npm run build` + `docker restart lavacarti-backend`; aviso a Sofía. | — | Backend arriba | — |
| **T-09** ✅ | **Frontend, lógica pura**: `estadoFoto` (reductor), `nombre`, `prepararFotoPerfil` (API **nueva** de `expo-image-manipulator`, §1c), `seleccionarFoto` (permisos, recorte cuadrado, cancelado, bloqueado, `getPendingResultAsync`), `fotoPerfilApi` (con `quitarMiFoto`), recorte central cuadrado de respaldo si el selector devuelve una imagen no cuadrada (R-13). Pruebas con mocks (incluido el recorte: horizontal, vertical, ya cuadrada): permisos concedido/denegado/bloqueado, cancelación en cada paso, manipulador que falla (no manda el original), errores de red/413/422/429/503 → mensaje. | `features/perfil-foto/domain|infrastructure/*` + tests | `npx vitest run features/perfil-foto` en verde; tsc sin errores; sin `manipulateAsync` | RF-02, RF-04, B2, B4–B7, B13, B19–B21 |
| **T-10** ✅ | **Frontend, hook y UI**: `useFotoPerfil` (cambiar y quitar), `AvatarPerfil`, `HojaCambiarFoto` (con «Quitar foto» solo si hay foto y confirmación «¿Quitar tu foto de perfil?»); plugin `expo-image-picker` en `app.json`; insertar `<AvatarPerfil/>` en `perfil.tsx` (diff mínimo, ambos roles). `cachePolicy="none"`. | `application/useFotoPerfil.ts`, `presentation/AvatarPerfil.tsx`, `HojaCambiarFoto.tsx`, `perfil.tsx`, `app.json` | tsc; `expo lint` sin errores nuevos; `git diff` de `perfil.tsx` solo muestra la inserción | RF-01, RF-02, RNF-04 |
| **T-11** ✅ | **Contratos de fuente de E1 y medición**: `perfil-foto.fuente.test.ts` (tokens, sin hex sueltos, sin `console`, sin `manipulateAsync`, sin `foto_perfil_url`, sin textos de ejemplo); medir tsc, vitest, lint y export frente a la línea base. Anotar. | test, `tasks.md` | no peor que la línea base | RNF-05, RNF-07 |
| **T-12** ✅ (escritos; los corre Sofía) | **Pruebas de integración y RLS (las escribo, las corre Sofía)**: `scripts/probar-rls-hu44.mjs` (cuentas desechables: sin acceso a la tabla ni al bucket por PostgREST/Storage; `CHECK` rechaza ruta ajena) y `scripts/probar-flujo-hu44.mjs` (subir, reemplazar, 0 huérfanos, límite de 10/h compartido entre subir y quitar, GET con la URL firmada; **`DELETE` con foto y sin foto, repetido, y que tras quitar el GET dé `tieneFoto:false` y el bucket quede sin la carpeta**; limpieza por id). Scripts `test:hu44`, `test:rls:hu44`. | `backend/scripts/*`, `backend/package.json` | Sofía los corre y pega el resultado | RF-02…RF-04, RNF-02 |
| **T-13** 👤☐ | **Pruebas manuales E1 en dispositivo** (ver sección «Dispositivo real»). | — | Sofía marca cada punto | RF-01, RF-02 |

**Fin de E1:** push de la rama y aviso «E1 lista». 🚧 **Punto de control 1.**

---

## Entrega 2 — Conductor asignado visible para el cliente

| ID | Tarea | Archivos | Hecho cuando | Cubre |
|---|---|---|---|---|
| **T-14** ✅ | **Confirmar los estados con conductor** leyendo `ESTADOS_RASTREO_PERMITIDO` en el repositorio de servicios y la política de privacidad tras la entrega; anotar la lista final en `design.md` D-12 (Q-01: Sofía ya aprobó el criterio «estados activos con conductor»; aquí se fija la lista exacta). | `design.md` | Lista fijada y aprobada | RF-05.4 |
| **T-15** ✅ | **Caso de uso `ObtenerConductorAsignado`** + puerto `LecturaServicioConductor`: cliente → servicio propio → conductor actual → foto firmada 120 s. Pruebas: servicio ajeno/inexistente/sin conductor/estado no permitido → mismo 404; conductor sin foto; conductor cambiado entre dos llamadas (devuelve el nuevo); conductor anonimizado («Cuenta eliminada», sin foto; **la señal de cuenta eliminada se prueba por separado: nombre «Cuenta eliminada» con `rostro_verificado=true`, y `rostro_verificado=false` con nombre normal**); el id del conductor nunca es parámetro. | `application/obtener-conductor-asignado.use-case.ts`, puertos + specs | vitest en verde | RF-05, RF-07, B9–B11, B17 |
| **T-16** ✅ | **Infraestructura de lectura** (`SupabaseLecturaServicioConductor`) y controlador `GET /servicios/:id/conductor` (sin resumen aún: `resumenRegulatorio: null`). Contrato: ningún otro controlador importa `AlmacenFotosPerfil`. | `infrastructure/*`, `presentation/*` | tsc + vitest + `oxlint` | RF-07 |
| ~~**T-17**~~ ✅ | **Eliminada (Q-05):** no hay endpoint de administrador para la foto. El número no se reutiliza. | — | — | — |
| **T-18** ✅ (build hecho; reinicia Sofía) | **Build y reinicio** (como T-08). | — | Backend arriba | — |
| **T-19** ✅ | **Frontend (revisado el 2026-11-03)**: `obtenerConductorAsignado` en `fotoPerfilApi`, `useConductorAsignado` (recarga al cambiar estado o conductor y una vez si la imagen falla), `AvatarConductor`, `ModalConductor` (cierra por fuera, botón «Cerrar», Atrás, foco). **Integración en `MapaSeguimientoCliente.tsx`:** la mini-tarjeta reemplaza el ícono por la foto y foto o nombre abren el modal; el marcador del mapa muestra la foto vía `conductorFotoUrl` en el payload. **No** se agrega tarjeta nueva en `servicios/[id]/index.tsx` (D-10 revisada). Estados: carga sin parpadeo, sin foto → ícono actual, 404 → sin foto, error → nombre sin foto. Pruebas de lógica + contrato de fuente. | `features/perfil-foto/*`, `features/servicios/presentation/MapaSeguimientoCliente.tsx` | tsc, lint sin errores nuevos, vitest, export Android | RF-05, RF-06 |
| **T-20** ✅ (escrito; lo corre Sofía) | **Pruebas de integración (las corre Sofía)**: ampliar `probar-flujo-hu44.mjs`: cliente A ve a su conductor; cliente B recibe 404; conductor ajeno no obtiene nada; tras reasignar sale el nuevo; cuenta desechable de conductor sin foto. | `backend/scripts/probar-flujo-hu44.mjs` | Sofía lo corre y pega el resultado | RF-05, RF-07 |
| **T-21** 👤☐ | **Pruebas manuales E2** (sección «Dispositivo real»). | — | Sofía marca cada punto | RF-05, RF-06 |

**Fin de E2:** push y aviso «E2 lista». 🚧 **Punto de control 2.**

---

## Entrega 3 — Resumen regulatorio simulado, HU33 y HU32

| ID | Tarea | Archivos | Hecho cuando | Cubre |
|---|---|---|---|---|
| **T-22** ✅ | **Puerto y simulación**: `ResumenRegulatorioConductor` (abstracto) + `resumen-regulatorio.SIMULADO.ts` (rótulo `SIMULADO` en archivo, clase y comentario, con nota: «HU27, HU34 y HU35 lo reemplazan por datos reales»). Regla de aparición: interruptor encendido (T-22b) + `estado_verificacion === 'verificado'` + no anonimizado (señal: nombre «Cuenta eliminada» **o** `rostro_verificado=false`, confirmada con T-00 y probada en T-15). Integrar en `GET /servicios/:id/conductor` con `simulado: true`. Pruebas: cada estado (`pendiente`, `rechazado`, `suspendido`, `aprobado`, vacío, desconocido) → `null`; `verificado` → 3 ítems + pie; con y sin fecha; anonimizado → `null`. | `application/resumen-regulatorio.ts`, `infrastructure/resumen-regulatorio.SIMULADO.ts` + specs | vitest en verde | RF-08, RF-09 |
| **T-22b** ✅ (en el mismo commit que T-22: comparten puertos y módulo) | **Interruptor `RESUMEN_REGULATORIO_ACTIVO` (D-13)**: `ConfiguracionResumen` lee la variable; solo el valor exacto `true` enciende; se inyecta en el caso de uso. Agregar la variable **apagada** a `backend/.env.example` (sin valor real) y documentarla. Pruebas: sin variable → `null`; `false`, `TRUE`, `1`, `yes`, ` true `, vacío → `null`; `true` + `verificado` → resumen; `true` + `pendiente` → `null`; interruptor apagado no afecta foto ni nombre; contrato: ningún otro archivo lee esa variable. | `application/configuracion-resumen.ts`, `backend/.env.example` + specs | vitest en verde | RF-14, B22, D-13 |
| **T-23** ✅ (backend en el commit de T-22; frontend aquí) | **Contrato de «un solo lugar»**: prueba que busca los textos («Antecedentes judiciales», «Licencia vigente», «0 multas», «Verificado al aprobar») y falla si aparecen fuera del archivo simulado (backend y frontend). | `perfil-foto.fuente.spec.ts`, `perfil-foto.fuente.test.ts` | vitest en verde | RF-09.2 |
| **T-24** ✅ | **Frontend**: `ResumenRegulatorio` dentro de `ModalConductor` (y compacto en la tarjeta si hay espacio); pinta `items` y `pie` tal como llegan, y el rótulo «Información de demostración» **solo si** la respuesta trae `simulado: true` (prueba: con `false` no aparece); si `verificadoAl` viene, lo formatea con el formateador de fechas existente; sin textos propios. | `presentation/ResumenRegulatorio.tsx`, `ModalConductor.tsx` | tsc, lint, vitest | RF-08, B23 |
| **T-25** ✅ | **HU33**: reutiliza el `BorrarFotoPerfil` creado en T-05b (idempotente), paso nuevo `foto_perfil` en `EliminarCuentaUseCase` (entre Didit y anonimizar), idempotente; actualizar spec del caso de uso (éxito, fallo → `marcarFallida('foto_perfil')`, reintento) y `cuenta.module.ts`. | `backend/src/cuenta/**`, `perfil-foto/*` | `npx vitest run src/cuenta` en verde | RF-10 |
| **T-26** ✅ (escrito; lo corre Sofía) | **`probar-flujo-hu33.mjs`**: S13 incluye `fotos_perfil` y el bucket `perfiles-fotos`, y un caso con foto. (Sofía corre `test:hu33` completo y `test:hu44`.) | `backend/scripts/probar-flujo-hu33.mjs` | Sofía lo corre y pega el resultado | RF-10 |
| **T-27** ✅ (borrador en `legal-borrador.md`; no se tocó `legal/`) | **HU32 (texto legal)**: redactar los cambios de §6 en `legal/*.md` (sin versionar aún). | `legal/politica-tratamiento-datos.md`, `autorizacion-antecedentes-conductores.md`, `aviso-privacidad.md` | Borrador listo para Santiago | RF-11 |
| **T-28** 👤☐ (**texto aplicado en `legal/` el 2026-11-04**: política 2.1 y aviso 1.3; falta `legal:sync` y el mensaje a Santiago)  | **Merge de HU32 a la rama + `legal:sync`** con versión nueva y mensaje a Santiago (Sofía; yo dejo el texto del aviso en `avisos-equipo.md`). | — | Versión vigente nueva | RF-11, R-03 |
| **T-29** ✅ (build hecho; reinicia Sofía) | **Build y reinicio**; medición final (tsc, vitest, lint, export) frente a la línea base; `README.md` de la HU con «Puntos de extensión» (cómo reemplazar el resumen simulado: implementar el puerto y cambiar un `provide`) y **«Checklist de salida a producción»**: (1) texto legal vigente (R-02: política, aviso y autorización con `legal:sync`); (2) interruptor `RESUMEN_REGULATORIO_ACTIVO` encendido a propósito y solo en el entorno decidido; (3) puerto real implementado o condición estricta D-14 adoptada, y retirado el rótulo de demostración; (4) acuerdo de equipo sobre quién escribe `estado_verificacion = 'verificado'` (hoy Didit, el orquestador y el panel de administrador) y `revision-final.md` con descripción del PR. | `specs/HU44…/README.md`, `revision-final.md` | no peor que la línea base | RNF-06 |
| **T-30** 👤☐ | **Pruebas manuales E3** y PR contra `develop` (lo abre Sofía). | — | Sofía marca y abre el PR | RF-08, RF-10 |

**Fin de E3:** push y aviso «HU44 lista».

---

## Dispositivo real (lo prueba Sofía; yo no puedo)

Cuentas desechables creadas y limpiadas por Sofía. **iPhone:** **por verificar por Sofía** si Expo Go soporta SDK 58 en iOS (en HU19 no estaba disponible); si no, iOS solo con build de desarrollo. Android con Expo Go.

| # | Prueba | Plataforma |
|---|---|---|
| M-01 | Cuenta sin foto: se ven iniciales y «Agregar foto» (cliente y conductor) | Android · iOS |
| M-02 | «Tomar foto» concediendo el permiso: abre cámara (frontal), recorte cuadrado, sube y la foto aparece **de inmediato** sin recargar | Android · iOS |
| M-03 | «Elegir de la galería» (**refuerzo por R-13**): en Android 13, 14 y 15 (selector de fotos del sistema) con una foto horizontal, una vertical y una cuadrada: aparece el recorte cuadrado o, si no aparece, la app recorta al centro; el avatar nunca se ve deformado ni mal encuadrado; sube y se refleja. En iOS, igual con el selector del sistema | Android (varias versiones) · iOS |
| M-04 | Denegar el permiso de cámara **una vez**: mensaje + la galería sigue funcionando | Android · iOS |
| M-05 | Denegar **«no volver a preguntar»**: solo «Abrir ajustes»; el botón abre los ajustes del sistema | Android · iOS |
| M-06 | Cancelar la cámara / el recorte / la galería: no cambia nada, sin error | Android · iOS |
| M-07 | Sin conexión (modo avión) al subir: mensaje; la foto anterior sigue; al volver la red, «Reintentar» funciona | Android · iOS |
| M-08 | Cambiar la foto dos veces seguidas: queda la última; el archivo anterior no queda en el bucket (Sofía lo revisa en el panel de Storage) | Android |
| M-09 | Foto tomada con la cámara en vertical y horizontal: se ve derecha (sin giro) | Android · iOS |
| M-10 | Android: abrir la cámara y que el sistema cierre la app por memoria (opciones de desarrollador → «No conservar actividades»): al volver se recupera la foto | Android |
| M-11 | Sin conexión al abrir el perfil con foto ya cargada y luego abrir otra vez: no queda un hueco ni imagen rota | Android · iOS |
| M-12 | Cliente con servicio asignado: «Tu conductor» con foto y nombre completo; tocar la foto y tocar el nombre abren la ventana; se cierra tocando fuera, con «Cerrar» y con Atrás | Android · iOS |
| M-13 | Conductor sin foto: iniciales en la tarjeta y la ventana | Android · iOS |
| M-14 | Con `RESUMEN_REGULATORIO_ACTIVO=true` en el `.env` de prueba (**encenderla exige recrear el contenedor: `docker compose up -d --force-recreate backend`; reiniciarlo no basta**): conductor `verificado` ve el resumen (3 líneas + pie) **con el rótulo «Información de demostración»**; conductor `pendiente` no ve resumen; **con el interruptor apagado (o sin variable) ningún conductor lo ve**; conductor anonimizado de prueba no lo ve | Android · iOS |
| M-15 | Reasignar el conductor (administrador/BD de prueba): al volver a la pantalla aparece el nuevo, no la foto del anterior | Android |
| M-16 | Servicio terminado: no hay foto ni resumen | Android · iOS |
| M-17 | Lector de pantalla (TalkBack / VoiceOver): avatar, tarjeta y ventana se anuncian bien | Android · iOS |
| M-18 | Eliminar la cuenta de prueba que tiene foto: el bucket queda sin su carpeta y la tabla sin su fila | Android |
| M-19 | **Quitar foto**: con foto, la hoja muestra «Quitar foto»; sin foto, no aparece; confirmar quita la foto y quedan iniciales de inmediato; sin conexión muestra error y conserva la foto; reintentar funciona; Sofía confirma en Storage que la carpeta del usuario quedó vacía; quitar dos veces seguidas no da error | Android · iOS |
| M-20 | Tras quitar su foto, el conductor aparece con iniciales en la tarjeta del cliente en la siguiente carga | Android |
| M-22 | **Conductor no puede quitar su foto (RF-15 A):** en el perfil del conductor, la hoja muestra «Tomar foto» y «Elegir de la galería» pero **no** «Quitar foto»; cambiar la foto funciona y, con la red cortada a medias, la foto anterior sigue visible; el cliente sigue viendo «Quitar foto» | Android · iOS |
| M-23 | **Foto obligatoria (RF-15 B), con `FOTO_CONDUCTOR_OBLIGATORIA=true` y el contenedor recreado:** conductor sin foto → al ponerse «disponible» sale el mensaje de que debe subir su foto; con foto, se pone disponible; pausar funciona siempre; un conductor sin foto que ya tiene un servicio en curso lo termina sin problema; una oferta nueva no llega al conductor sin foto. **Antes de encender, correr `sql/conductores-sin-foto.sql`** | Android |
| M-24 | **Soporte (RF-16):** `npm run soporte:foto-hu44 -- --usuario <id de una cuenta de prueba> --motivo "prueba de soporte"` simula; con `--confirmo` borra y la app muestra iniciales; repetirlo dice que no hay foto | — |
| M-21 | **Foto en el encabezado de Inicio:** con foto, aparece junto a la campana en el Inicio del cliente y del conductor; cambiarla o quitarla desde el perfil se refleja al volver a Inicio; sin foto, iniciales (o ícono); tocar el avatar abre «Mi perfil» | Android · iOS |

---

## Archivos compartidos y avisos al equipo (los envía Sofía)

| Aviso | Para | Contenido |
|---|---|---|
| **A-1 (revisado)** | Dueños de **HU12 y HU36** | HU44 modifica `MapaSeguimientoCliente.tsx` (seguimiento del cliente, de HU12): la mini-tarjeta muestra la foto del conductor y abre una ventana al tocar foto o nombre, y el marcador del mapa lleva su foto. Cambio aditivo; si reordenan ese archivo, conservar el hook `useConductorAsignado`, `AvatarConductor`, `ModalConductor` y el campo `conductorFotoUrl` del payload. `servicios/[id]/index.tsx` NO se toca. |
| **A-2** | Dueños de **HU40, HU39** y quien edite el perfil | HU44 inserta `<AvatarPerfil/>` bajo el encabezado de `perfil.tsx`. |
| **A-3** | Todos | `app.json` gana el plugin `expo-image-picker` (requiere nuevo build nativo; Expo Go no cambia). `app.module.ts` importa `PerfilFotoModule`. Variable nueva `RESUMEN_REGULATORIO_ACTIVO` (apagada) en `.env.example`. Nuevas tablas/bucket: `fotos_perfil` y `perfiles-fotos`; migraciones `20261102000000` y `…0100` (renombrables si colisionan). |
| **A-4** | **HU33** (cuenta) | Paso nuevo `foto_perfil` en la eliminación de cuenta y cambio en `test:hu33` (S13). |
| **A-5** | **HU27, HU34, HU35** | El resumen regulatorio detrás del puerto `ResumenRegulatorioConductor`: para pasar a datos reales basta implementar el puerto (leyendo `verificaciones_conductor`) y cambiar un `provide`; la interfaz no cambia. También: hoy `verificado` lo escribe Didit al pasar la identidad y el panel admin sin consultas (R-01). |
| **A-6 — URGENTE** | **Dueño de HU34 + Sofía** | **Rotar hoy, antes de HU44** las credenciales de Twilio (SID y token), anti-captcha y la clave interna del servicio RUNT. Los valores están en `specs/HU34-antecedentes-policia/design.md` (commits `05704a0` y `076a092`) y la clave RUNT además en código de `develop` (commits `0efbce3` y otros): ver `design.md` R-07. Están en el historial de 28–30 de 49 ramas remotas, incluida `origin/main`. Después: quitar los valores del documento y del código. **No se copian valores en mensajes ni PR.** |
| **A-7** | **Santiago / equipo legal** | Cambios de política, aviso y autorización de antecedentes (§6) y nueva versión con `legal:sync`; decisión sobre mostrar el resumen al cliente (R-02); la redacción dice que el administrador **puede acceder** a la foto, sin prometer una pantalla. |
| **A-8** | Quien lleve el backlog | Agregar HU44 a `docs/backlog/product-backlog.md` (la historia está en `requirements.md`). |
| **A-9** | Quien despliegue | Variable `RESUMEN_REGULATORIO_ACTIVO` (apagada por defecto): encenderla solo al cumplir el checklist de salida del `README.md` de la HU. Para encenderla en el contenedor hay que recrearlo (`docker compose up -d --force-recreate backend`), no solo reiniciarlo. |
| **A-10** | Quien lleve el backlog | HU45 es el siguiente número libre. |
| **A-11** (RF-15) | Dueños de **HU11 (disponibilidad del conductor, Didit/licencia)** | `didit-licencia.service.ts`: una línea en `actualizarDisponibilidad` (rama «en línea», tras las comprobaciones bancarias) que llama a `FotoObligatoriaConductor`; un parámetro opcional más en el constructor; `didit.module.ts` importa `PerfilFotoModule`. Apagada (`FOTO_CONDUCTOR_OBLIGATORIA=false`) no cambia nada. |
| **A-12** (RF-15) | Dueños de **HU08 (asignación automática)** | `asignacion.cron.ts`: el filtro `soloConFoto` en `buscarCandidatos` (RPC y consulta directa) y un parámetro opcional más en el constructor; `servicios.module.ts` importa `PerfilFotoModule`. Solo decide a quién se OFRECE un servicio nuevo; no toca servicios en curso ni escribe nada. |
| **A-13** (RF-15) | Quien despliegue / **Santiago (legal)** | Variable `FOTO_CONDUCTOR_OBLIGATORIA` (apagada). No encender sin el conteo de `sql/conductores-sin-foto.sql`, el aviso a conductores y el texto legal de HU45 (`legal-borrador.md` §8). **No correr `legal:sync` con la Política 2.1 / Aviso 1.3 actuales sin corregirlos** (dicen que la foto es opcional y quitable para todos). |

## Mediciones de la Entrega 1 (T-11) frente a la línea base

| Medición | Línea base | Después de E1 | |
|---|---|---|---|
| Backend `tsc --noEmit` | 0 errores | 0 errores | = |
| Backend `vitest run` | 253 archivos · 5180 pruebas | 261 archivos · **5301** pruebas (+121 de `perfil-foto`) | ✅ |
| Backend `oxlint src/ test/` | 0 / 0 | 0 / 0 | = |
| Frontend `tsc --noEmit` | 0 errores | 0 errores | = |
| Frontend `vitest run` | 164 archivos · 2500 pruebas | 169 archivos · **2590** pruebas (+90 de `perfil-foto`) | ✅ |
| Frontend `expo lint` | exit 0, sin avisos | exit 0, sin avisos | = |
| Frontend `expo export --platform android` | exit 0 | exit 0 | = |

## Mediciones de la Entrega 2 frente a la línea base

| Medición | Línea base | Después de E2 | |
|---|---|---|---|
| Backend `tsc --noEmit` | 0 errores | 0 errores | = |
| Backend `vitest run` | 253 archivos · 5180 pruebas | 265 archivos · **5386** pruebas (+206 de HU44) | ✅ |
| Backend `oxlint src/ test/` | 0 / 0 | 0 / 0 | = |
| Frontend `tsc --noEmit` | 0 errores | 0 errores | = |
| Frontend `vitest run` | 164 archivos · 2500 pruebas | 170 archivos · **2618** pruebas (+118 de HU44) | ✅ |
| Frontend `expo lint` | exit 0, sin avisos | exit 0, sin avisos | = |
| Frontend `expo export --platform android` | exit 0 | exit 0 | = |

## Mediciones finales (T-29) frente a la línea base

| Medición | Línea base | Final | |
|---|---|---|---|
| Backend `tsc --noEmit` | 0 errores | 0 errores | = |
| Backend `vitest run` | 253 archivos · 5180 pruebas | 266 archivos · **5439** pruebas | ✅ |
| Backend `oxlint src/ test/` | 0 / 0 | 0 / 0 | = |
| Frontend `tsc --noEmit` | 0 errores | 0 errores | = |
| Frontend `vitest run` | 164 archivos · 2500 pruebas | 171 archivos · **2651** pruebas | ✅ |
| Frontend `expo lint` | exit 0, sin avisos | exit 0, sin avisos | = |
| Frontend `expo export --platform android` | exit 0 | exit 0 | = |
