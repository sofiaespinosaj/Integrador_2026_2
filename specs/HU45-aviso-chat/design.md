# HU45 — Aviso de privacidad y términos de uso del chat · Diseño (Fase 2)

- **Cubre:** RF-01 a RF-13, RS-01 a RS-09 y CB-01 a CB-15 de [requirements.md](requirements.md).
- **Estado:** **aprobado por Sofía el 2026-11-05** con las decisiones de §10 (Q-01 a Q-09 cerradas) y los ajustes 1–7 de su revisión incorporados. Nada implementado todavía.
- **Rama:** `feature/HU45-aviso-chat`, desde `develop` en `a26b499` (HU44, HU22 y HUM4 ya fusionadas).
- **Resumen:** un tipo de documento nuevo `chat` con el mecanismo de HU32 (tabla, versionado, `aceptaciones_politica`); el servidor exige la aceptación de la versión vigente al **enviar** y al **leer** el historial de un chat activo (403 `AVISO_CHAT_PENDIENTE`); la app lo pide al abrir el chat con un modal que no se puede cerrar sin aceptar; se cierra además la inserción directa en `mensajes`; el conductor se cubre con una cláusula en sus términos.

---

## 1. Diagnóstico (solo lectura)

### 1.a El chat actual (HU23)

HU23 **no tiene carpeta en `specs/`** (se implementó sin spec); lo que sigue sale del código.

| Pieza | Dónde | Lo que hace |
|---|---|---|
| Módulo | `backend/src/chat/` (Clean Architecture: `domain/`, `application/`, `infrastructure/`, `presentation/`) | `ChatModule` exporta repositorio y casos de uso. |
| Endpoints del servicio | `chat.controller.ts`, `@Controller('servicios/:id/chat')`, `@Roles('cliente','conductor','admin')` | `GET estado`, `GET /` (historial + estado y **marca como leídos** los del otro), `POST mensajes` (límite `chat_envio`: 30 por minuto), `PATCH leido`. |
| Notificaciones | `notificaciones-chat.controller.ts`, `GET /notificaciones` (`cliente`, `conductor`) | Mensajes no leídos con su **contenido** (`NotificacionChat.contenido`). |
| Administrador | `admin-chat.controller.ts`, `GET /admin/servicios/:id/chat` + `AdministradorGuard` | Historial completo con nombres y cédulas: **el monitoreo que el aviso describe ya existe**. |
| Tabla | `public.mensajes` (`20261015120000_hu23_chat_mensajes.sql`): `id`, `servicio_id`, `remitente_id`, `contenido` (1–1000), `leido_at`, `created_at`; RLS; en `supabase_realtime`. | Políticas: leen participantes y administrador; **insertan participantes con servicio en estado operativo** (`remitente_id = auth.uid()`); el receptor actualiza `leido_at`. Trigger `trg_sanitizar_mensaje_telefono` enmascara teléfonos también en inserciones directas. |
| Cuándo se habilita | `domain/reglas-chat.ts` `determinarModoChat` | `activo`: de `conductor_asignado` a `vehiculo_entregado`. `solo_lectura`: `servicio_finalizado`, `cancelado`. `deshabilitado`: `solicitado` y cualquier otro. |
| Regla de teléfonos | `sanitizarPrivacidadContenido` (API) + trigger (BD) | Reemplaza celulares colombianos y secuencias de 7 a 10 dígitos por «[teléfono oculto por seguridad]». La app avisa mientras se escribe (`detectarTelefonoEnBorrador`). |
| Orden del envío | `enviar-mensaje.use-case.ts` | Vacío/1000 → 404 servicio → 403 no participante → 403 `deshabilitado`/`solo_lectura` → sanitizar → guardar. |
| Escritor | `SupabaseChatRepositorio` usa la **llave de servicio** | El cliente de la app **no inserta**: solo escucha por Realtime. **Búsqueda en todo el repositorio (2026-11-05):** (1) `frontend/src`: ningún `.from('mensajes')`; el único envío es `POST /servicios/:id/chat/mensajes` (`chat.api.ts:21`); (2) `dashboard/src`: solo lee, vía `GET /admin/servicios/:id/chat` (`admin.api.ts:87`, `ChatDisputa.tsx`); (3) scripts `test:hu*` y `test:rls*`: el único que toca `mensajes` es `probar-flujo-hu33.mjs` (líneas 456, 457, 639, 640), que inserta con el cliente **`admin` (llave de servicio)**, no con token de usuario, así que la migración B no lo afecta; ningún `probar-rls-*.mjs` ni otro `probar-flujo-*.mjs` menciona `mensajes`; (4) `ocr_service`, `runt_service`, `infra`, `backend/test`: nada. **No existe ningún insert en `mensajes` con token de usuario.** |
| App | `frontend/src/app/(app)/servicios/[id]/chat.tsx`, `features/chat/*` | Un hook `useChatServicio` (carga historial, abre el canal, envío optimista con estado `fallido`), `BarraEntradaMensaje` (restaura el texto si el envío falla), `BotonAccesoChat`, banner de solo lectura. |
| Notificaciones in-app | `ChatNotificacionesContext`, `BannerNotificacionInApp` | Muestran el texto del mensaje entrante. |
| Quién llama a los endpoints del chat en la app (búsqueda 2026-11-05) | Solo `useChatServicio.ts` llama a `GET /servicios/:id/chat` (línea 55) y a `PATCH …/leido` (líneas 41 —al ganar foco— y 47 —al llegar un mensaje del otro, línea 173—); `BotonAccesoChat.tsx:32`, `notificaciones.tsx:44` y `ChatNotificacionesContext.tsx:337` solo **navegan** a la pantalla. `GET …/chat/estado` lo usa `ChatNotificacionesContext.tsx:265` (para el nombre; **no se bloquea**). | **No hay polling del historial ni de «leído» fuera del chat.** Sí hay polling cada 8 s de `GET /notificaciones` (`ChatNotificacionesContext.tsx:138`) y un canal Realtime global sobre `mensajes` (≈ línea 220): ninguno cambia con HU45 (Q-04). |
| Cuenta eliminada | `anonimizar_cuenta` (HU33) | Deja `contenido = 'Mensaje eliminado'` en los mensajes del usuario. |

### 1.b Mecanismo de aceptación de HU32 y cómo se pide hoy

- **Tablas.** `documentos_legales(tipo, version, slug, titulo, contenido_md, vigente_desde, activo)`, clave `(tipo, version)`, un solo activo por tipo, `CHECK documentos_legales_tipo_check` con los 7 tipos actuales. `aceptaciones_politica(user_id, tipo, version, aceptado_at)` con `CHECK aceptaciones_politica_tipo_check` (6 tipos: sin `aviso`), **clave foránea** `(tipo, version) → documentos_legales` y política RLS `usuario_acepta_politica` que solo deja insertar la versión **activa**. Ambos `CHECK` nacieron en `20261001000000_hu32_politicas.sql` y **ninguna migración posterior los cambió** (verificado con `grep`).
- **`legal:sync`** (`backend/scripts/legal-sync.ts`): `TIPO_POR_ARCHIVO` mapea nombre de archivo → tipo y **falla** con «No sé a qué tipo de documento corresponde…» si hay un `.md` sin entrada. Falla también si el texto cambió sin subir la versión o si la versión baja. `--excluir tipo1,tipo2` salta tipos (valida contra los tipos del mapa); `--simular` no escribe.
- **Backend** (`backend/src/legal/`): `TIPOS_DOCUMENTO`, `TIPOS_ACEPTABLES` (todos menos `aviso`), `DOCUMENTOS_REGISTRO` (lo que se acepta al registrarse y se exige de nuevo si cambia), `ACEPTABLES_POR_ROL` (qué puede aceptar cada rol con `POST /aceptaciones`). `AceptacionesService`: `estado`, `aceptar` (con `version` opcional → 409 `VERSION_NO_VIGENTE`), `pendientes`, `aceptoVigente`, `tiposPendientes` (caché 60 s). Guards globales en este orden: JWT → estado de cuenta → roles → `PoliticasGuard` → `RequiereAceptacionGuard`.
- **`@PermitePoliticasPendientes`**: exime una ruta de `PoliticasGuard` (lo usan los endpoints de aceptaciones para que se pueda ponerse al día). **HU45 no lo necesita:** el chat no es ruta de puesta al día.
- **`@RequiereAceptacion(tipo)`**: el guard global exige la versión vigente de ese tipo **para cualquier rol** que llame la ruta; hoy lo usan `biometria` y `servicio`. Los códigos estables viven en `legal/domain/codigos.ts` (`POLITICA_SERVICIO_PENDIENTE`, `VERSION_NO_VIGENTE`) y el filtro de errores solo agrega `code` cuando la excepción lo trae.
- **Cómo se piden hoy en la app:** `registro.tsx` y `completar-registro.tsx` (casillas del registro: `terminos`/`terminos_conductor`, `privacidad`, `antecedentes`); `aceptar-politicas.tsx` (re-aceptación por 403 de `PoliticasGuard`); `ConAutorizacionBiometrica` (**contextual**, `biometria`); y la política de servicio en `solicitar/resumen.tsx` (**contextual**, `servicio`).
- **Cómo lo resolvió HU28 (lo que se reutiliza):** `GET /aceptaciones/estado?tipo=`, `POST /aceptaciones` con `version` opcional, el código estable en el 403 del guard, la regla de que **el 403 de aceptación no destruye lo que la persona escribió**, y la separación hook (`usePoliticaServicio`) / componente / lógica pura en `domain/`. Diferencia: en HU28 la aceptación es una **casilla** en una pantalla que ya existe; en HU45 es un **modal bloqueante** (nuevo componente).

### 1.c ¿Un documento nuevo aparecería como «política pendiente» para todos al iniciar sesión?

**No, siempre que el tipo `chat` no se agregue a `DOCUMENTOS_REGISTRO`.** `AceptacionesService.pendientes()` recorre solo `DOCUMENTOS_REGISTRO[rol]` (`terminos`, `privacidad` para el cliente), no la tabla completa. `PoliticasGuard` usa `tiposPendientes` → `pendientes`. Por eso `biometria` y `servicio` no pesan sobre el inicio de sesión. HU45 sigue el mismo camino: `chat` va **solo** en `TIPOS_DOCUMENTO` y `ACEPTABLES_POR_ROL.cliente`.

Efectos secundarios que sí existen y se aceptan o se vigilan:
1. `GET /legal` (público) lista **todos** los documentos vigentes: el aviso del chat aparecerá en esa lista y en el sitio estático `legal/site` (se construye con todos los `.md`). Es deseable (transparencia); se avisa en el README de `legal/`.
2. **No** se toca `terminos-clientes.md` ni `politica-tratamiento-datos.md`: subir su versión **sí** forzaría una re-aceptación general al iniciar sesión (efecto no deseado de otra ruta). Ver §6 y Q-08.
3. El conductor sí tendría re-aceptación general si se sube la versión de `terminos_conductor` (RF-10). Es el mecanismo previsto para ellos, pero hay que coordinarlo con HU44 (Q-08).

### 1.d Archivos legales y sincronización

| Archivo | Versión | Tipo | Notas |
|---|---|---|---|
| `terminos-clientes.md` | 2.0 | `terminos` | §11 «Chat y calificaciones»: «Queda guardado para atender reclamaciones». No dice que sea monitoreado ni auditado. |
| `terminos-conductores.md` | 1.0 | `terminos_conductor` | Ver 1.e. |
| `politica-tratamiento-datos.md` | **2.1** (HU44, sin sincronizar) | `privacidad` | Tabla de datos y finalidades incluyen el chat; conservación del chat con `[PLAZO]`. |
| `aviso-privacidad.md` | **1.3** (HU44, sin sincronizar) | `aviso` | No se acepta. |
| `autorizacion-biometricos.md` | 1.0 | `biometria` | |
| `autorizacion-antecedentes-conductores.md` | 1.0 | `antecedentes` | |
| `politica-servicio-cancelacion.md` | 1.0 | `servicio` | |

- **Estado de la base:** `legal:sync` no se ha corrido con la política 2.1 y el aviso 1.3 (decisión de HU44: **no sincronizarlos tal cual**, dicen «opcional … quitarla» para todos y desde RF-15 no es exacto para el conductor).
- **HU39, HU21 y HU40 ya están fusionadas en `develop`**, pero **ninguna dejó textos propios en `legal/`**: `git log origin/feature/<rama> -- legal` solo muestra commits heredados de HU32 (`b9b0a72`, `d009d2e`, `7bd37fc`), y `legal/` en `develop` solo tiene commits de HU32 y HU44. Sus textos legales pendientes **no existen en el repositorio** (ni borrador ni archivo; solo `specs/HU21-pagos-megapagos` existe como carpeta y no tiene texto legal). Es una deuda de publicación de esas HU, no de HU45; HU45 no depende de ellas ni las toca.
- **Pendiente de HU44:** el tipo `resumen_verificacion` (autorización del resumen) y el borrador de HU45 de la foto obligatoria (`legal-borrador.md` §8 de HU44).
- **Consecuencia para HU45:** como `legal:sync` sincroniza **todos** los `.md` de `legal/` de una vez, agregar `legal/aviso-chat.md` y correr `legal:sync` publicaría también la política 2.1 y el aviso 1.3 si están en `legal/`. Por eso la publicación del aviso del chat debe hacerse con `--excluir privacidad,aviso` (o después de corregir/publicar HU44). Está en `tasks.md` T-17 y T-18.

### 1.e Términos de conductores

`legal/terminos-conductores.md` v1.0 **no** menciona que el chat sea monitoreado, almacenado ni auditado. Lo único que dice es la confidencialidad en §6 (los datos del cliente «nombre, dirección, vehículo, chat» no se copian ni se comparten). La política de datos incluye «mensajes del chat del servicio» entre los datos del conductor, pero sin hablar de auditoría. **El conductor no tiene hoy ningún aviso de monitoreo** (por eso RF-10 y Q-01).

---

## 2. Decisiones de diseño

| # | Decisión | Por qué |
|---|---|---|
| D-1 | **Tipo `chat`**, archivo `legal/aviso-chat.md`, slug `aviso-chat`, título «Aviso de Privacidad y Términos de Uso del Chat». | `aviso` ya significa «se muestra pero no se acepta»; `chat` evita la confusión. (Q-07) |
| D-2 | **`chat` solo en `TIPOS_DOCUMENTO` y `ACEPTABLES_POR_ROL.cliente`**; no en `DOCUMENTOS_REGISTRO`. | Contextual, no global (§1.c). |
| D-3 | **La exigencia se evalúa en el caso de uso, no con `@RequiereAceptacion`.** | El guard exige el tipo a **cualquier** rol que llame la ruta y corre **antes** de validar participación y modo; el conductor no debe ser alcanzado y el orden de errores debe conservarse (RF-06.3–06.5). |
| D-4 | **Puerto en el dominio del chat** (`ConsultaAvisoChat`) con un adaptador que usa `AceptacionesService.aceptoVigente`. | Misma estructura de puertos del módulo; el caso de uso no conoce HU32. `LegalModule` ya exporta `AceptacionesService`. |
| D-5 | **Código estable `AVISO_CHAT_PENDIENTE`** (403), tercero de `codigos.ts`. | Como `POLITICA_SERVICIO_PENDIENTE`: la app lo distingue de otros 403 del mismo estado HTTP. |
| D-6 | **Se bloquea el envío, el historial y el «marcar leído»** del cliente en chat `activo`; **`GET estado` sigue abierto**. | Ver §3. |
| D-7 | **El estado de «ya aceptó» lo da `GET /aceptaciones/estado?tipo=chat`** (ya existe); no se agrega campo a `GET estado` del chat. | Menos superficie compartida. La app llega a ese endpoint cuando el historial responde 403 con el código. |
| D-8 | **Modal con `Modal` de React Native a pantalla completa**, `onRequestClose` = salir de la pantalla, sin cerrar al tocar fuera. | Atrás de Android no habilita nunca el chat (RF-04.3). |
| D-9 | **La aceptación se registra al tocar «Aceptar y continuar»** con la `version` mostrada (patrón A-6 de HU28). | La acción explícita es el consentimiento. |
| D-10 | **Se cierra la inserción directa en `mensajes`** (migración B) para que el servidor sea el único camino. | Sin esto, un cliente con su token se salta el aviso, el límite y la validación (R-02). |
| D-11 | **Tipo genérico:** una prueba de coherencia compara `TIPOS_DOCUMENTO` (backend), `TIPO_POR_ARCHIVO` (`legal:sync`) y el `TipoDocumento` de la app, y una receta de 6 pasos queda en `legal/README.md`. | HU44 agregará `resumen_verificacion` con el mismo camino (RF-12). |
| D-12 | **No se cachea** la comprobación en el envío (hoy `aceptoVigente` = 2 consultas). | 30 envíos/min máx.; un caché positivo dejaría pasar hasta 60 s tras un cambio de versión. Se mide en T-27 (R-06). |
| D-13 | **No se toca `terminos-clientes`, `privacidad` ni `aviso`** en esta HU. | Evitar re-aceptación general (§1.c). Las incoherencias menores (p. ej. «queda guardado» vs «monitoreado») se corrigen en la próxima publicación regular. |

### Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| Exigir `chat` al registrarse (`DOCUMENTOS_REGISTRO`) | Lo pidió «contextual»; además forzaría a todos los clientes existentes a re-aceptar al iniciar sesión. |
| `@RequiereAceptacion('chat')` en `POST mensajes` | Alcanza al conductor y corre antes de las validaciones (D-3). Habría que añadir roles al decorador: cambio compartido que HU45 no necesita. |
| Casilla «Entiendo» dentro del chat (como HU28) | El criterio pide modal que bloquea la vista y botón «Aceptar y continuar». |
| Guardar «aceptó» en el teléfono | Se pierde al cambiar de dispositivo y no sirve de prueba (RS-03, RF-08.3). |
| Bloquear solo el envío (no la lectura) | El conductor vería «leído» en mensajes que el cliente nunca abrió; el servidor devolvería el historial a quien no ha visto el aviso. Es más simple pero deja una puerta abierta (ver D-6, Q-02). |
| Campo `avisoChat` dentro de `GET estado` | Cambia una respuesta compartida; `GET /aceptaciones/estado?tipo=chat` ya lo resuelve (D-7). |
| Tabla de tipos legales con clave foránea en lugar de `CHECK` | Más genérica pero cambia HU32 entera para un solo tipo nuevo (demasiado para esta HU). Queda como mejora futura en R-05. |
| Reaceptación por tiempo (cada N meses) | No se pidió; el versionado ya cubre los cambios. |

---

## 3. Qué se bloquea y cuándo

| Rol | Modo del chat | Envío | Historial / leído | Estado |
|---|---|---|---|---|
| Cliente **sin** aceptación vigente | `activo` | 403 `AVISO_CHAT_PENDIENTE` | 403 `AVISO_CHAT_PENDIENTE` | 200 |
| Cliente con aceptación vigente | `activo` | Como hoy | Como hoy | 200 |
| Cliente sin aceptación | `deshabilitado` | 403 de modo (el de hoy) | 200 vacío (como hoy) | 200 |
| Cliente sin aceptación | `solo_lectura` | 403 de solo lectura (el de hoy) | 200 como hoy (Q-05) | 200 |
| Conductor | cualquiera | Como hoy | Como hoy | 200 |
| Administrador | cualquiera | (no es participante, 403 como hoy) | Como hoy | 200 |

**Orden de evaluación del envío** (se agrega solo el último eslabón): vacío/1000 → 404 → 403 participante → 403 modo → **403 aviso (solo si el remitente es el cliente y el modo es `activo`)** → sanitizar → guardar.

**Lectura.** `ListarMensajesUseCase` llama primero a `ObtenerEstadoChatUseCase` (404/403 de participación). Luego, si el usuario es el cliente del servicio y el modo es `activo`, comprueba el aviso **antes** de `marcarLeidos` y de listar. `MarcarLeidoUseCase` hace lo mismo. Así el 403 no deja efectos secundarios.

**Qué no bloquea (y por qué):** `GET /notificaciones` sigue mostrando al cliente el texto del mensaje del conductor (Q-04); es contenido del conductor, no dato del cliente.

---

## 4. Modelo de datos

> **Las dos migraciones y los `.sql` los escribo en la fase de implementación y NO los ejecuto: los ejecuta Sofía.** Prefijos libres: la última migración en todas las ramas remotas es `20261104100000_hum4_notas_servicio.sql`; HU45 usa `20261105000000` y `20261105000100`.

### 4.1 Migración A — `20261105000000_hu45_a_tipo_chat.sql` (NO EJECUTADA — la ejecuta Sofía)

Amplía los dos `CHECK` con `chat`. **Antes de cambiar nada comprueba que la lista actual es exactamente la esperada** (si otra HU agregó un tipo —p. ej. `resumen_verificacion—, falla y no cambia nada, para no borrarlo sin querer):

```sql
begin;

do $$
declare
  -- Conjuntos exactos esperados HOY (ordenados). Si difieren, no se cambia nada.
  v_esperado_doc text[] := array['antecedentes','aviso','biometria','privacidad','servicio','terminos','terminos_conductor'];
  v_esperado_ace text[] := array['antecedentes','biometria','privacidad','servicio','terminos','terminos_conductor'];
  v_def_doc text; v_def_ace text;
  v_real_doc text[]; v_real_ace text[];
begin
  select pg_get_constraintdef(oid) into v_def_doc from pg_constraint
   where conname = 'documentos_legales_tipo_check' and conrelid = 'public.documentos_legales'::regclass;
  select pg_get_constraintdef(oid) into v_def_ace from pg_constraint
   where conname = 'aceptaciones_politica_tipo_check' and conrelid = 'public.aceptaciones_politica'::regclass;
  if v_def_doc is null or v_def_ace is null then
    raise exception 'HU45-A: falta uno de los CHECK de tipo (documentos_legales o aceptaciones_politica)';
  end if;

  -- Tipos = literales entre comillas de la definición, sin repetir y ordenados.
  select coalesce(array_agg(t order by t), '{}') into v_real_doc from (
    select distinct m[1] as t from regexp_matches(v_def_doc, '''([a-z_]+)''', 'g') as m) x;
  select coalesce(array_agg(t order by t), '{}') into v_real_ace from (
    select distinct m[1] as t from regexp_matches(v_def_ace, '''([a-z_]+)''', 'g') as m) x;

  if v_real_doc is distinct from v_esperado_doc then
    raise exception 'HU45-A: documentos_legales_tipo_check no tiene los tipos esperados. Esperado: %. Encontrado: %. No se cambió nada; parte de la lista vigente.', v_esperado_doc, v_real_doc;
  end if;
  if v_real_ace is distinct from v_esperado_ace then
    raise exception 'HU45-A: aceptaciones_politica_tipo_check no tiene los tipos esperados. Esperado: %. Encontrado: %. No se cambió nada; parte de la lista vigente.', v_esperado_ace, v_real_ace;
  end if;
end $$;

alter table public.documentos_legales drop constraint documentos_legales_tipo_check;
alter table public.documentos_legales add constraint documentos_legales_tipo_check check (tipo in
  ('terminos','terminos_conductor','privacidad','aviso','biometria','antecedentes','servicio','chat'));

alter table public.aceptaciones_politica drop constraint aceptaciones_politica_tipo_check;
alter table public.aceptaciones_politica add constraint aceptaciones_politica_tipo_check check (tipo in
  ('terminos','terminos_conductor','privacidad','biometria','antecedentes','servicio','chat'));

commit;
```

La comprobación compara el **conjunto exacto** de tipos (literales extraídos de `pg_get_constraintdef`, sin repetir y ordenados) contra el esperado; si difiere —falta uno, sobra uno, p. ej. `resumen_verificacion`, o ya existe `chat`— lanza una excepción con lo esperado y lo encontrado y **no cambia nada** (la migración corre en una transacción). La extracción por comillas la confirma T-02 contra la definición real antes de ejecutar (T-04).

**Regla para la próxima HU que agregue un tipo (HU44, `resumen_verificacion`):** su migración parte de la lista **vigente en la base** (que ya incluye `chat`) y la reescribe completa. Quien ejecute segundo no puede copiar la lista de la spec de la otra HU. Por eso las dos migraciones fallan con un mensaje claro si la lista no es la esperada.

**`A-verificar.sql`** (solo lectura): (1) `pg_get_constraintdef` de ambos `CHECK`; (2) `select tipo, count(*) from aceptaciones_politica group by 1`; (3) `select tipo, version, activo from documentos_legales order by 1,2`. Se corre **antes** (para confirmar la lista) y **después** (con `chat` en ambas definiciones, 0 filas de `chat`).

**`A-reversa.sql`:** borrar primero las filas de `chat` (`delete from aceptaciones_politica where tipo='chat'; delete from documentos_legales where tipo='chat';`) y luego volver a los `CHECK` anteriores. Si hay aceptaciones reales, la reversa las **destruye**: solo se usa antes del lanzamiento.

### 4.2 Migración B — `20261105000100_hu45_b_cerrar_insercion_mensajes.sql` (NO EJECUTADA — la ejecuta Sofía)

**Hallazgo de `B-verificar.sql` (2026-11-05): hay DOS políticas `INSERT` para participantes**, no una:

| Política | `with_check` | ¿Está en el repositorio? |
|---|---|---|
| `participantes_envian_mensajes_activos` | remitente = usuario, es participante y el servicio está en un estado operativo | Sí (`20261015120000_hu23_chat_mensajes.sql`) |
| `participantes_escriben_si_servicio_activo` | remitente = usuario, es participante y `servicio_activo(servicio_id)` | **No**: existe solo en la base (y la función `servicio_activo()`); deriva de la base compartida |

La base también tiene políticas duplicadas de lectura (`participantes_leen_chat`, `participantes_y_admin_leen_mensajes`) y de `leido_at` (`receptor_marca_leido`, `receptor_marca_leido_mensajes`), y `admin_todo` (`ALL`, solo `es_admin()`). `anon` y `authenticated` tienen todos los privilegios de tabla (valor por defecto de Supabase): **RLS es la única barrera**. Con solo quitar la política de HU23 la inserción directa **seguiría abierta** por la otra. Por eso la migración elimina **las dos**:

```sql
begin;
drop policy if exists "participantes_envian_mensajes_activos" on public.mensajes;
drop policy if exists "participantes_escriben_si_servicio_activo" on public.mensajes;
-- comprobación final: si queda alguna política con cmd = 'INSERT' sobre mensajes, lanza excepción y deshace todo
commit;
```

Sin política `INSERT` para participantes, la inserción con el token queda denegada por RLS; la API (llave de servicio) no pasa por RLS y sigue escribiendo. **Se conservan** `admin_todo` (el administrador no es un cliente sujeto al aviso), las políticas de lectura y de `leido_at`, el trigger `trg_sanitizar_mensaje_telefono` (`habilitado: O`) y la publicación en Realtime (`en_realtime: true`). **Verificado (§1.a, búsqueda en todo el repositorio):** ningún cliente —app, panel, scripts `test:hu*`/`test:rls*`— inserta en `mensajes` con token de usuario; `probar-flujo-hu33.mjs` inserta con la llave de servicio y no se afecta.

**`B-verificar.sql`** (una fila JSON): ANTES, dos políticas `INSERT`; DESPUÉS, ninguna (queda `admin_todo` con `ALL`); sigue el trigger y `en_realtime: true`. **`B-reversa.sql`:** recrea las dos políticas: la de HU23 copiada del archivo de HU23 y la otra con la expresión del resultado de `B-verificar.sql` (requiere que `servicio_activo()` siga existiendo; HU45 no la toca). La prueba RLS (`probar-rls-hu45.mjs`, la corre Sofía) intenta insertar con el token de un participante y espera rechazo; el administrador no se prueba como cliente. **Riesgo nuevo R-11** (§9): la deriva entre la base y el repositorio. Ver Q-03 (decidida: sí).

---

## 5. Backend

### 5.1 Código y mensaje

`backend/src/legal/domain/codigos.ts`:

```ts
// 403: el cliente no aceptó la versión vigente del aviso del chat (enviar, leer el historial o marcar leído).
export const CODIGO_AVISO_CHAT_PENDIENTE = 'AVISO_CHAT_PENDIENTE';
```

Cuerpo del 403: `{ statusCode: 403, message: 'Debes aceptar el aviso de privacidad y términos de uso del chat para enviar mensajes', code: 'AVISO_CHAT_PENDIENTE' }` (mismo mensaje en lectura: «…para ver el chat»). El filtro de errores ya sabe llevar `code`; **no se toca** (una prueba lo confirma).

### 5.2 Puerto y casos de uso

```ts
// chat/domain/consulta-aviso-chat.ts
export abstract class ConsultaAvisoChat {
  abstract clienteAceptoVigente(userId: string): Promise<boolean>;
}
// chat/infrastructure/aviso-chat.adapter.ts  → AceptacionesService.aceptoVigente(userId, 'chat')
```

- `EnviarMensajeUseCase`: tras comprobar el modo, `if (modo === 'activo' && esCliente && !(await this.aviso.clienteAceptoVigente(remitenteId))) throw new ForbiddenException({ message, code })`.
- `ListarMensajesUseCase` y `MarcarLeidoUseCase`: mismo control, **antes** de marcar leídos/listar, solo para el cliente del servicio y modo `activo`. `MarcarLeidoUseCase` necesita el modo (hoy no lo calcula): usa `determinarModoChat(servicio.estado)`.
- `ChatModule` importa `LegalModule` y provee el adaptador. Sin cambios en el repositorio de mensajes.

### 5.3 Legal

- `documento.ts`: `'chat'` en `TIPOS_DOCUMENTO` y en `ACEPTABLES_POR_ROL.cliente`; **no** en `DOCUMENTOS_REGISTRO`.
- `aceptaciones.service.ts`: `MSG_FALTA['chat']` (el tipo es `Record<TipoAceptable,string>`; el compilador obliga a completarlo).
- `requiere-aceptacion.guard.ts`: **sin cambios** (el aviso del chat no usa el decorador). Se agrega `chat` a `MENSAJES` solo si el tipo del mapa lo exige.
- `legal-sync.ts`: `'aviso-chat': 'chat'` en `TIPO_POR_ARCHIVO`; el mensaje de ayuda de `--excluir` ya lista los tipos desde el mapa.
- `backend/src/legal` no cambia sus endpoints.

### 5.4 Prueba de coherencia de tipos (RF-12)

`legal/tipos-coherencia.spec.ts` compara, sin base de datos: `TIPOS_DOCUMENTO` ↔ valores de `TIPO_POR_ARCHIVO` ↔ lista de la app (el test del frontend lee `documentos.ts` como texto) ↔ `ACEPTABLES_POR_ROL`/`MSG_FALTA` (cada tipo aceptable tiene mensaje). Si alguien agrega `resumen_verificacion` en un lugar y olvida otro, falla con el nombre del tipo y del archivo que falta.

### 5.5 Contrato de errores

| Ruta | Quién | Condición | Respuesta |
|---|---|---|---|
| `POST /servicios/:id/chat/mensajes` | Cliente | Chat activo, sin aceptación vigente | 403 `AVISO_CHAT_PENDIENTE` |
| `GET /servicios/:id/chat` | Cliente | Chat activo, sin aceptación vigente | 403 `AVISO_CHAT_PENDIENTE` |
| `PATCH /servicios/:id/chat/leido` | Cliente | Chat activo, sin aceptación vigente | 403 `AVISO_CHAT_PENDIENTE` |
| `POST /aceptaciones` `{tipo:'chat'}` | Conductor, lavadero, admin | — | 400 «Ese documento no aplica para tu cuenta» |
| `POST /aceptaciones` `{tipo:'chat', version}` | Cliente | `version` ≠ vigente | 409 `VERSION_NO_VIGENTE` (ya existe) |
| `POST /aceptaciones` `{tipo:'chat'}` | Cliente | Sin versión publicada | 404 «No hay una versión vigente de ese documento» |
| Resto | — | — | Sin cambios |

---

## 6. Texto legal y `legal:sync`

- El borrador está en `legal-borrador.md` (en esta carpeta). **No se crea `legal/aviso-chat.md` ni se toca ningún archivo de `legal/`** hasta que Sofía lo apruebe (T-14). Entonces se copia (versión 1.0), se actualiza `legal/README.md` (tabla y receta del tipo nuevo) y se suma `TIPO_POR_ARCHIVO`.
- **Publicación:** `npm run legal:sync -- --simular` primero. Como la base **no** tiene aún la política 2.1 ni el aviso 1.3 (HU44), el comando debe llevar **`--excluir privacidad,aviso`** mientras esos textos sigan sin corregir. El plan de `--simular` debe mostrar solo `chat: insertar_y_activar`. (Si Sofía decide publicar todo junto, ver Q-08.)
- **Términos de conductores:** la cláusula propuesta (`legal-borrador.md` §3) no se aplica ahora; cuando se apruebe sube `terminos_conductor` a 1.1 (o 2.0 si HU44 suma sus cambios) y obliga a todos los conductores a re-aceptar al iniciar sesión.
- **Coherencia con otros documentos** (no se toca ahora, queda anotado): `terminos-clientes.md` §11 y la política de datos §10 dicen que el chat «queda guardado» para reclamaciones; el aviso lo amplía a «monitoreado y auditado». La corrección va en la próxima publicación regular de esos documentos (Q-08).

---

## 7. Aplicación (Expo / React Native)

### 7.1 Archivos

| Archivo | Cambio |
|---|---|
| `features/chat/domain/aviso-chat.ts` (nuevo) | Textos de la app, `esAvisoChatPendiente(error)` (lee `code`, como `esVersionNoVigente`), `puedeAceptar(fase)`. Lógica pura, probada sin pantalla. |
| `features/chat/application/useAvisoChat.ts` (nuevo) | Hook: fases, cargar el documento y la versión, aceptar con `version`, manejar 409. |
| `features/chat/presentation/AvisoChatModal.tsx` (nuevo) | Modal a pantalla completa con título, vigencia, texto en Markdown (mismo renderizador de `app/legal/[doc].tsx`: se extrae solo lo necesario o se importa, **sin cambiar** la pantalla de documentos), «Aceptar y continuar», «Ahora no». |
| `features/chat/application/useChatServicio.ts` | `cargar()` reconoce `AVISO_CHAT_PENDIENTE` y expone `avisoPendiente`; `enviarMensaje` con ese código quita el mensaje temporal (no queda «fallido») y levanta `avisoPendiente`; el canal no se abre hasta que no haya aviso pendiente, y el efecto que llama `marcarLeido` al ganar foco (`useChatServicio.ts:39-43`) no se ejecuta mientras haya aviso pendiente. |
| `app/(app)/servicios/[id]/chat.tsx` | Renderiza `AvisoChatModal` cuando `avisoPendiente`; `onSalir` = `volver()` existente. Nada más cambia. |
| `core/legal/documentos.ts` | `'chat'` en `TipoDocumento` (el cuerpo de las funciones no cambia). |
| `core/legal/aceptaciones.ts` | Sin cambios (`estadoAceptacion('chat')` y `aceptar('chat', version)` ya sirven). |

### 7.2 Fases del modal

`cargando` → `listo` (texto y versión; botón activo) → `aceptando` (botón «Guardando…», deshabilitado) → cierra y llama `recargar()`; `errorTexto` (reintentar; botón inactivo); `errorAceptar` (reintentar aceptar, texto visible); `versionNueva` (409: recarga el texto y avisa).

### 7.3 Comportamiento de «Atrás» y salida

- Android: `onRequestClose` del `Modal` → salir al detalle del servicio. `BackHandler` no se toca.
- iOS: `Modal` a pantalla completa (`presentationStyle="fullScreen"`) sin gesto de cierre; botón «Ahora no» como salida explícita.
- Tocar fuera: no hay capa tocable.
- Al salir no se escribe nada en disco ni en servidor.

### 7.4 Estados de carga y error del chat

El chat, mientras decide, muestra «Cargando mensajes del servicio…» (ya existe). Si la primera respuesta es 403 con el código, pasa directo al modal (sin mostrar el chat vacío). Si la respuesta es otro error, se conserva el flujo actual de error con «Reintentar».

---

## 8. Archivos compartidos que se tocan y a quién avisar

| Archivo / área | Qué cambia | Quién más lo toca |
|---|---|---|
| `backend/src/chat/**` (3 casos de uso, módulo, puerto/adaptador nuevos) | Control del aviso | HU23 / HU22 (cierra el chat) / HUM4; quien mantenga el chat |
| `backend/src/legal/domain/{documento,codigos}.ts`, `application/aceptaciones.service.ts` | Tipo `chat`, código nuevo, mensaje | HU32, HU28, HU33; **HU44** (`resumen_verificacion`) |
| `backend/scripts/legal-sync.ts` | `TIPO_POR_ARCHIVO` | HU32; **Santiago** (legal), quien publica |
| `supabase/migrations/` (2 nuevas) | `CHECK` de tipos; cierre de inserción en `mensajes` | **Quien ejecute migraciones**; HU44 (tipo nuevo después) |
| `frontend/src/features/chat/**`, `app/(app)/servicios/[id]/chat.tsx` | Modal y hook | HU23, HU22 (solo lectura) |
| `frontend/src/core/legal/documentos.ts` | Un tipo más | HU32, HU28 |
| `legal/README.md`, `legal/aviso-chat.md` (tras aprobar), `terminos-conductores.md` (tras aprobar) | Documentos | **Santiago**, HU44 (pendiente de publicar) |

Avisos concretos en `tasks.md` (A-1 a A-6). Los envía Sofía.

---

## 9. Riesgos (por gravedad)

| ID | Gravedad | Riesgo | Mitigación |
|---|---|---|---|
| **R-01** | **Alta** | **Orden de salida.** Si el backend con el control se despliega **antes** de `legal:sync`, **ningún cliente puede enviar** (no hay versión vigente: `aceptoVigente` es falso, `POST /aceptaciones` da 404). | Orden fijo: migración A → `legal:sync --excluir privacidad,aviso` (publica `chat`) → build y reinicio del backend → app. Está en `tasks.md` como punto de control. **No hay interruptor** (decisión de Sofía, Q-09): el orden lo controla quien despliega. |
| **R-02** | **Alta** | **Inserción directa en `mensajes`** con el token del cliente se salta el aviso, el límite de 30/min y la validación de la API. **La base tiene dos políticas `INSERT` (una no está en el repositorio): quitar solo la de HU23 no habría cerrado nada.** | Migración B elimina las dos y verifica al final que no queda ninguna `INSERT` (D-10, Q-03). |
| **R-03** | **Alta** | **Un mismo `legal:sync` publica todo `legal/`.** Con `aviso-chat.md` en `legal/` y la política 2.1 / aviso 1.3 (con texto inexacto para el conductor) ahí también, un `legal:sync` sin `--excluir` los publica y obliga a todos a re-aceptar un texto incorrecto. | `--excluir privacidad,aviso` documentado; `--simular` obligatorio antes; la salida debe mostrar solo `chat`. |
| **R-04** | Media | Dos migraciones reescriben el mismo `CHECK` (HU45 ahora; HU44 después). Quien vaya segundo puede borrar el tipo del primero. | Verificación previa que falla con mensaje claro (§4.1) y la regla escrita; HU44 debe partir de la lista vigente. |
| **R-05** | Media | Cobertura del conductor: sin cláusula, el conductor es monitoreado sin aviso. Y subir `terminos_conductor` re-pide aceptación a **todos** los conductores. | RF-10 y Q-01/Q-08: una sola publicación junto con HU44 si es posible. |
| **R-06** | Baja | Rendimiento: cada envío/lectura del cliente hace 2 consultas (`documentos_legales` vigente + `aceptaciones_politica`). **No hay polling del historial** (búsqueda del 2026-11-05): `GET /servicios/:id/chat` y `PATCH …/leido` solo salen de `useChatServicio` (al abrir, al ganar foco y al llegar un mensaje del otro). Sí se consulta `GET /notificaciones` cada 8 s, pero **no lleva control de aviso** (Q-04), así que no suma consultas. | Sin caché (D-12). T-27 mide con servicio real; si molesta, caché de 60 s **por versión** (no por booleano). |
| **R-07** | Baja | HU33: las aceptaciones de una cuenta eliminada (migración 3, pendiente) deben decidirse; HU45 solo agrega un tipo más a esa tabla. | Anotado; sin cambio en HU45. |
| **R-08** | Baja | Realtime: un cliente podría suscribirse directo al canal y ver mensajes sin aceptar. Hay RLS de lectura por participante. | El aviso protege el **consentimiento al monitoreo**, no la confidencialidad frente al propio participante; se acepta. La app no abre el canal sin aceptar. |
| **R-09** | Baja | El modal usa el texto en Markdown del servidor: un documento largo se lee mal en pantallas pequeñas. | Texto corto (≈ 1 página) en el borrador; el modal desplaza. |
$1
$1
| **R-12** | Media | **Las políticas de UPDATE de `mensajes` (`receptor_marca_leido*`) limitan filas, no columnas**, y `authenticated` tiene el privilegio UPDATE: con su token, un receptor podría reescribir el `contenido` del mensaje del otro participante. Afecta la integridad de lo que el aviso llama «auditar». Es de HU23, **no de HU45**; `test:rls:hu45` lo informa como hallazgo sin contarlo como fallo. | Fuera de alcance de HU45. Propuesta para otra HU: reemplazar el UPDATE por privilegio solo sobre `leido_at` (`revoke update` + `grant update (leido_at)`) o un trigger que impida cambiar el resto. |

---

## 10. Decisiones de Sofía (2026-11-05) — todas las preguntas cerradas

| ID | Decisión | Efecto en la spec |
|---|---|---|
| **Q-01** | **(a)** Cláusula en `terminos_conductor`; **T-28 queda para después**, junto con los textos corregidos de HU44 y **antes de que conductores reales usen el chat**. | RF-10 y T-28 diferidos; sin código. |
| **Q-02** | **Sí:** se bloquean historial y «leído» además del envío. | RF-07 y T-12 vigentes. |
| **Q-03** | **Sí:** migración B. | T-05, T-26 y A-6 vigentes. |
| **Q-04** | **Sí:** las notificaciones pueden mostrar el texto del conductor. | Sin filtro en `/notificaciones`. |
| **Q-05** | **No** exigir el aviso en solo lectura. | RF-03.3 y CB-08. |
| **Q-06** | Conservar los mensajes anteriores **sin tocarlos**. | RF-13. |
| **Q-07** | `chat` / `aviso-chat.md`. | D-1. |
| **Q-08** | Publicar **solo** el aviso del chat con `--excluir privacidad,aviso`. | T-17 y T-18. |
| **Q-09** | **No hay interruptor** `AVISO_CHAT_OBLIGATORIO`. | Quitado de R-01, T-10 y T-29; el orden de salida (R-01) es la única protección. |
