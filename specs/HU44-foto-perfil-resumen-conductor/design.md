# HU44 — Foto de perfil y resumen del conductor asignado · Diseño (Fase 2)

Base: `requirements.md`. Línea base: `develop` en `bfd4dce` (2026-11-03). Diagnóstico de **solo lectura**: no se ejecutó SQL, ni Docker, ni se tocó la base compartida. Lo que depende del contenido real de la base (columnas, RLS, datos) se marca **(no verificable sin SQL)** y queda como verificación para Sofía en `tasks.md`.

**Revisión de Sofía (2026-11-03):** Q-01 sí (T-14 lo confirma) · Q-02 tabla `fotos_perfil` · Q-03 sí (`DELETE /perfil/foto`, «Quitar foto») · Q-04 aceptado · Q-05 no (sin endpoint de administrador) · Q-06 importar `analizarJpeg` sin modificarlo · Q-07 sí (rótulo «Información de demostración»). Nuevas decisiones D-13 y D-14 (alternativa no adoptada) por R-01/R-02.

---

## 1. Diagnóstico (resumen)

### 1a. Foto de perfil hoy
| Hallazgo | Evidencia |
|---|---|
| `foto_perfil_url` existe en `clientes` y `conductores`, pero **ningún código del repo la escribe ni la lee**. Solo aparece en las funciones de anonimización (se pone en `NULL`) y en la lista de columnas de HU33. | grep en `backend/src`, `frontend/src`, `dashboard/src`, `runt_service`, `ocr_service`: 0 coincidencias fuera de `supabase/migrations/*hu33_a*`, `*hu15_d*`, `*hu19_c*` |
| La columna **no está en ninguna migración**: viene del esquema base fuera del repo (HU33 lo documenta: «parte del esquema no está versionada»). Su contenido real no se puede saber sin SQL. | `20261006000000_hu33_a_cuenta.sql:1-5` |
| Didit **no** escribe `foto_perfil_url`. Escribe `foto_cedula_url` y `reconocimiento_facial_url` con las URLs que devuelve Didit (`portrait_image`, `reference_image`…), que son **enlaces del proveedor** (los borra el flujo de 30 días y el borrado en Didit de HU33). | `backend/src/didit/application/didit.service.ts:198-224, 335-336` |
| No hay bucket ni ruta de fotos de perfil. Buckets existentes: `inspecciones-fotos` (privado, HU13), `evidencias_lavado` (privado, HU16), `identidad` (vacío, 0 objetos según HU33), `lavaderos-fotos` (público, HU20). | migraciones HU13-D, HU16, HU20; `specs/HU33.../diagnostico.md:91` |
| Endpoints que la lean o escriban: **ninguno**. La app solo muestra iniciales (`EncabezadoHome.tsx:19`: «No hay foto de perfil en el sistema»). | — |
| `anonimizar_cuenta` pone `foto_perfil_url = NULL` en ambas tablas pero **no borra archivos de Storage** (no hay llamadas a Storage en la función). El borrado de archivos vive en el backend (`RetencionRepository` borra del bucket `identidad`). | `20261024000200_hu19_c_anonimizar.sql:112,137`; `backend/src/retencion/infrastructure/supabase-retencion.repository.ts:55-61` |
| Orden actual de eliminar cuenta: iniciar → borrar en Didit → `anonimizar` (RPC) → borrar usuario de Auth → cerrar. Cada paso con `marcarFallida(paso)` y un reintento. | `backend/src/cuenta/application/eliminar-cuenta.use-case.ts:56-97` |

**Conclusión:** `foto_perfil_url` es reutilizable *en teoría* (nadie la usa), pero el diagnóstico **no demuestra que sea seguro**: no se puede ver su contenido, podría tener enlaces de Didit, y es una columna de tablas que el usuario puede actualizar por PostgREST si la RLS lo permite (ver 1e). Se deja **sin usar** y se crea una tabla nueva (§3). Se respeta la decisión de Sofía.

### 1b. Pantallas
| Pieza | Hallazgo |
|---|---|
| Perfil | Una sola pantalla para ambos roles: `frontend/src/app/(app)/perfil.tsx` (1862 líneas), encabezado con `FondoLavado titulo="Mi Perfil"` (línea 513). Archivo **compartido y grande**: el cambio será mínimo y aditivo (insertar un componente). |
| Home cliente | `EncabezadoHome.tsx` ya pinta un avatar con iniciales y el comentario «no hay foto de perfil en el sistema»; el Home de HU36 tiene un slot `conductor { nombre, fotoUrl? }` en `modeloTarjetaActiva` (`specs/HU36.../tasks.md` T02). **Este HU no cambia el Home** (queda como punto de extensión para después). |
| Encabezado conductor | `EncabezadoConductor.tsx:73-78` — avatar (ícono) que navega a `/(app)/perfil`. |
| Detalle del servicio del cliente | `frontend/src/app/(app)/servicios/[id]/index.tsx` (345 líneas): `BannerEstadoPago` → reportes → `ResumenSolicitud` → chat → evidencias → bloque «Seguimiento» con `MapaSeguimientoCliente`. **Hoy muestra al conductor solo dentro de la mini-tarjeta del mapa** (`MapaSeguimientoCliente.tsx:818-840`): ícono de persona + «Nombre Apellido» + vehículo + «GPS ACTIVO», con datos de `GET /servicios/:id/tracking` (`id, nombre, apellido, telefono: null, vehiculo`). Sin foto, sin interacción. |
| Componentes reutilizables | `Modal` con cierre por fuera/Atrás (patrón `ListaVehiculos`, HU36); `Aviso`, `Boton`, `colores`/`tema`; `iniciales` de `features/home/domain/saludo.ts`. |

### 1c. Captura y subida hoy
- **HU13** (`features/inspeccion`): `expo-camera` con `takePictureAsync({ skipProcessing:false, exif:false, quality:0.9 })` + `prepararFoto` (re-codifica a JPEG 0,8, lado largo ≤ 1600, falla sin mandar el original). Subida **al backend** (multipart `file`), que valida con `analizarJpeg` (firma `FF D8 FF`, limpia APP1/APP13/COM y datos tras EOI, rechaza orientación EXIF ≠ normal), limita a 5 MB, sube con `service_role` a bucket privado con ruta `<inspeccion_id>/<uuid>.jpg` y entrega **URL firmada de 180 s** (`createSignedUrl(ruta, 180)`). Límite de subidas por usuario en memoria (`LimitadorSubidas`).
- **`expo-image-picker`** está en `package.json` (`~58.0.10`) pero **no se usa** en ningún archivo de `src`; `expo-camera` tiene plugin en `app.json` con `cameraPermission`; **no hay plugin de `expo-image-picker`**.
- **`manipulateAsync` (deprecado en SDK 58, confirmado en `node_modules/expo-image-manipulator/build/ImageManipulator.d.ts:15`)** se usa en `prepararFoto.ts` (HU13) y `conductor-lavadero.api.ts:134` (HU20). **API nueva propuesta (solo para HU44; los otros dos usos no se tocan):**
  ```ts
  import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width: 800 });              // tras recorte cuadrado (el picker ya entrega 1:1)
  const ref = await ctx.renderAsync();
  const r = await ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });  // r.uri, r.width, r.height
  ctx.release(); ref.release();
  ```
  (`ImageManipulator`, `useImageManipulator` y `ImageRef` se exportan en `index.d.ts`; firmas exactas se verifican en la tarea de implementación.)

### 1d. Conductor: verificación (se anota sin interpretar)
- `conductores.estado_verificacion` se declara `varchar(30)` con default `'pendiente'` en `20261004000000_hu04…:103` (`add column if not exists`, así que la columna real del esquema base podría ser un enum: el comentario del orquestador habla de «enum estado_verificacion»; **no verificable sin SQL**). El código usa los valores: `pendiente`, `verificado`, `rechazado`, `suspendido`, `aprobado` (el DTO de administrador acepta `verificado`, `aprobado`, `pendiente`, `rechazado`; `suspendido` también se escribe en el repositorio) y `sin_registrar` (valor que la app muestra cuando no hay fila). El comentario del orquestador dice «'pendiente' | 'verificado' | 'rechazado'».
- **No existe columna de fecha de aprobación** (grep de `verificado_at`, `aprobado_at`, `fecha_aprobacion`: 0). Lo más cercano: `rostro_verificado_at` (cuándo pasó Didit) y `verificaciones_conductor.consultado_at` (por fuente).
- **Qué escribe `verificado` hoy:**
  1. `didit.service.ts:326-338` — al **aprobar la verificación de identidad (rostro/cédula)** hace `upsert` del conductor con `estado_verificacion: 'verificado'`, `estado_disponibilidad: 'inactivo'`, antes de que exista licencia.
  2. `didit-licencia.service.ts` — al validar la licencia dispara `orquestarVerificacionesConductor` (HU34), que consulta Policía, SIMIT y RUNT en paralelo y **escribe** `estado_verificacion = 'verificado'` solo si las tres son `aprobado`; si no, `'pendiente'` (`verificaciones-orchestrator.service.ts:36-69, 543-551`). Guarda los resultados por fuente en `verificaciones_conductor` (`fuente`, `resultado`, `detalle`, `consultado_at`, `revisado_por`, `revisado_at`) y envía correos por Twilio.
  3. Administrador: `PATCH` del panel (`actualizarEstadoConductor`) hace `update` directo con el valor recibido (`verificado | aprobado | pendiente | rechazado`); **no consulta nada antes** (ni `verificaciones_conductor`, ni licencia).
  4. `runt_service/app/core/db_client.py:84,114` escribe `estado_verificacion` (`nuevo_estado` / `rechazado`).
- **Estado de HU34 y HU35:** el orquestador, el cliente de Policía (`/policia/consultar`), SIMIT y RUNT, y Twilio están **en `develop`**; las ramas `feature/HU34-police-verification` y `feature/HU35-SIMIT` siguen en el remoto. `specs/HU34-antecedentes-policia/design.md` es un plan sin `requirements.md` ni `tasks.md`. HU27 (RUNT) tiene migración `20261010000000_hu27…`.
- `anonimizar_cuenta` **borra** `verificaciones_conductor` y deja `estado_verificacion` **sin tocar** (un conductor anonimizado puede seguir en `verificado`); sí pone `rostro_verificado = false` y nombre «Cuenta eliminada».
- La función `obtener_conductores_disponibles_mapa()` (HUM3) ya filtra `estado_verificacion = 'verificado'`.

### 1e. Privacidad, RLS y permisos
- **Aviso de privacidad:** no menciona la foto de perfil (solo biométricos y cédula; `legal/aviso-privacidad.md:14`).
- **Política de datos** (`legal/politica-tratamiento-datos.md`): ya lista «teléfono y foto de perfil» como contacto de cliente y conductor (línea 45) y dice «**tú ves el nombre, la foto y la ubicación del conductor durante el servicio**» (línea 114): la visibilidad por servicio activo **ya está prometida**. No dice nada de un resumen de verificación mostrado al cliente ni cuánto se conserva la foto.
- **Autorización de antecedentes del conductor:** no dice que un cliente verá un resumen.
- **RLS/permisos:** `clientes` y `conductores` son del esquema base (no versionado); HU33 documenta que sus triggers `*_proteger` solo bloquean `rostro_verificado`, `rostro_verificado_at` y `user_id` a usuarios de la app. El frontend **no** consulta tablas directamente (`core/lib/supabase.ts` solo para auth; 0 `supabase.from` en `src`). El backend lee con `service_role`. **(No verificable sin SQL):** si un conductor o cliente autenticado puede hacer `UPDATE` de su propia fila por PostgREST con otras columnas.
- **Quién puede leer hoy la foto de un conductor:** nadie por la app (ningún endpoint la devuelve; `foto_perfil_url` no sale en `/me` ni en el tracking). Si la columna tuviera datos, solo sería legible por PostgREST según la RLS (no verificable).
- **Fuga de credenciales (R-07, URGENTE):** `specs/HU34-antecedentes-policia/design.md` §1.1 contiene valores reales de `RUNT_SERVICE_API_KEY`, `CAPTCHA_API_KEY`, `TWILIO_ACCOUNT_SID` y `TWILIO_AUTH_TOKEN`. Revisión del historial con `git log -S` (sin imprimir valores): ver R-07 en §9 — están en el historial de ≥ 28 ramas remotas, **incluida `origin/main`**, y el valor de `RUNT_SERVICE_API_KEY` además está escrito dentro de 4 archivos de código vigentes en `develop`.

---

## 2. Decisiones y alternativas descartadas

| # | Decisión | Alternativa descartada | Por qué |
|---|---|---|---|
| D-1 | **Tabla nueva `public.fotos_perfil`** (una fila por usuario, solo ruta) | Columna nueva en `clientes` y `conductores` | Una columna en esas tablas heredaría la RLS no versionada: si la persona pudiera `UPDATE` su fila, podría apuntar su `foto_perfil_ruta` a la foto de **otro** y el backend la firmaría. Con tabla propia sin permisos para la app y un `CHECK` que obliga a que la ruta empiece por su `user_id`, eso es imposible. Además no se tocan triggers ni funciones de HU33/HU40. (Si Sofía prefiere columnas, ver Q-02.) **Confirmada por Sofía (Q-02).** |
| D-2 | **No reutilizar `foto_perfil_url`** | Reutilizarla | No demuestra seguridad (§1a). Queda sin usar; HU33 sigue poniéndola en `NULL`. |
| D-3 | Bucket nuevo **`perfiles-fotos`**, privado, 2 MB, solo `image/jpeg`, **sin políticas** en `storage.objects` | Reusar `inspecciones-fotos` o `identidad` | Separa retención y borrado (HU13/HU16 tienen reglas propias); `identidad` es del flujo biométrico de 30 días. Mismo patrón y misma guarda que HU13-D. |
| D-4 | Ruta `<user_id>/<uuid>.jpg` | Ruta con solo `<uuid>` | El prefijo por usuario permite borrar con `list(user_id)` aunque la fila ya no exista (HU33 robusto ante reintentos). El `user_id` es un UUID opaco, sin datos personales. |
| D-5 | Subida **por el backend** (multipart) con `service_role` | Subida directa del móvil con URL firmada de subida | Mantiene la validación del servidor (firma, EXIF, tamaño) y el límite por usuario, igual que HU13. |
| D-6 | Recorte con el **recortador del sistema** vía `expo-image-picker` (`allowsEditing`, `aspect:[1,1]`, `launchCameraAsync`/`launchImageLibraryAsync`) | Cámara propia con `expo-camera` + recorte propio | Menos código, funciona igual para cámara y galería. Costo: la UI de recorte varía por sistema; la cámara usa la app del sistema. **Riesgo: en Android 13+ el selector de fotos del sistema puede ignorar `allowsEditing`/`aspect` (R-13); alternativa en R-13.** |
| D-7 | Reutilizar `analizarJpeg` (HU13) importándolo (función pura, sin estado) | Copiarlo; o moverlo a `common` | Sin tocar HU13. Si el equipo prefiere moverlo a un módulo común, es un cambio aparte (Q-06). **Confirmada (Q-06): importar sin modificarlo.** |
| D-8 | Límite de cambios con un **limitador en memoria por usuario** (patrón de `LimitadorSubidas`) | Un cubo nuevo en `ThrottlerModule` | Un cubo nuevo obliga a añadirlo a la lista `SkipThrottle` de **todos** los controladores (lo hizo HU21). Se evita ese cambio transversal. Límite conocido: se reinicia con el contenedor. |
| D-9 | Conductor visible al cliente con **endpoint propio** `GET /servicios/:id/conductor`, en un módulo nuevo `perfil-foto` | Ampliar `tracking` | `tracking` es de HU12 (telemetría, sondeo cada pocos segundos, `telefono: null`); mezclar foto y resumen ahí aumenta firmas de URL innecesarias y toca `supabase-servicios.repositorio.ts` (compartido con HU21). |
| D-10 (REVISADA el 2026-11-03) | **La foto y el nombre tocable van EN la mini-tarjeta del conductor de `MapaSeguimientoCliente`** (el ícono de persona se reemplaza por `AvatarConductor`; tocar foto o nombre abre `ModalConductor`) **y dentro del marcador del conductor del mapa** (el payload `ACTUALIZAR_TRACKING` lleva `conductorFotoUrl`; el HTML del WebView pone un `<img>` circular en `#driver-icon-inner`). Sin tarjeta «Tu conductor» aparte. | Tarjeta nueva en `index.tsx` con la mini-tarjeta intacta (la decisión original, Q-04) | Sofía pidió ver la foto «en el mapa y ahí abajo donde dice el nombre»; con foto en la mini-tarjeta, una segunda tarjeta duplicaría el nombre. Costo: se edita `MapaSeguimientoCliente.tsx` (993 líneas, de HU12): cambio mínimo y aditivo (prop del hook, avatar, marcador). La URL firmada vive 120 s; se renueva al cambiar el estado, al cambiar el conductor o si la imagen falla (una vez). |
| D-11 | Resumen regulatorio detrás del **puerto `ResumenRegulatorioConductor`** (clase abstracta); implementación `ResumenRegulatorioSimulado` | Constante en la app | Un solo sitio, en el servidor, sin publicar versión de la app para pasar a datos reales. |
| D-12 | Foto y resumen visibles en los estados activos con conductor; después, solo el nombre | Visibles siempre | Alinea con la política («durante el servicio») y con HU12 (privacidad tras la entrega). Estados: los de `ESTADOS_RASTREO_PERMITIDO` del repositorio de servicios (`conductor_asignado … en_camino_regreso`); a confirmar en T-10 (Q-01). **Confirmada (Q-01); T-14 fija la lista final.** |
| D-13 | **Interruptor de entorno `RESUMEN_REGULATORIO_ACTIVO`**, apagado por defecto: solo el valor exacto `true` lo enciende; con cualquier otro valor o sin la variable, `resumenRegulatorio` es `null` siempre (aunque el conductor sea `verificado`). Se lee en un servicio de configuración del módulo (`ConfiguracionResumen`), se inyecta en el caso de uso y se cubre con pruebas (apagado, encendido, valores raros). | Mostrar el resumen siempre que `verificado` | Mitiga R-01 y R-02 mientras no haya texto legal vigente ni datos reales: la función puede entrar a `develop` sin quedar expuesta en producción. Checklist de salida en `README.md` (T-29). |
| D-14 | **ADOPTADA el 2026-11-03, a pedido de Sofía (antes: alternativa no adoptada) — condición estricta:** además de `estado_verificacion = 'verificado'`, exigir que la **última** fila de `verificaciones_conductor` de cada fuente (`policia`, `simit`, `runt`) tenga `resultado = 'aprobado'`, y usar el máximo de `consultado_at` como `verificadoAl`. | La condición simple (D-13 + `verificado`) | Ver §2.1: esfuerzo, impacto en conductores de prueba y en M-14. No se implementa; queda documentada para que HU27/34/35 la adopten al pasar a datos reales. |

---

### 2.1 Análisis de D-14 (condición estricta, no adoptada)

- **Qué cambia:** el puerto `ResumenRegulatorioConductor` consulta `verificaciones_conductor` (`distinct on (fuente)` ordenado por `consultado_at desc`) y solo devuelve resumen si hay tres filas con `resultado = 'aprobado'`; `verificadoAl` = `max(consultado_at)`. Con eso el resumen deja de ser texto fijo: pasa a ser la primera versión «real» (sin simulación) y desaparece `simulado: true`.
- **Esfuerzo estimado (≈ 0,5–1 día):** una consulta en `infrastructure` (service_role; sin migración; un índice `(conductor_id, fuente, consultado_at desc)` es opcional), una clase que implementa el puerto, ~8 pruebas unitarias (0/1/2/3 fuentes aprobadas, `con_hallazgos`, `error_consulta`, filas repetidas, orden por fecha) y 1 prueba de integración que corre Sofía. Hay que confirmar en T-00 que `verificaciones_conductor` tiene esos valores de `fuente`/`resultado` en la base real (el diseño de HU34 los documenta; no verificable sin SQL).
- **Efectos secundarios útiles:** `anonimizar_cuenta` **borra** `verificaciones_conductor`, así que un conductor anonimizado queda excluido sin lógica extra; y `revisado_por/revisado_at` permitiría exigir además la revisión humana que piden HU34/HU35 (no incluido).
- **Impacto en conductores de prueba:** los scripts `probar-flujo-hu09/13/15/18/19/29/33` crean conductores con `estado_verificacion = 'verificado'` **sin filas** en `verificaciones_conductor`; con D-14 **ninguno mostraría resumen**. Para probar habría que sembrar 3 filas por conductor de prueba (y borrarlas al terminar) o correr el flujo real (licencia + RUNT con captcha + Policía + SIMIT), que depende de servicios externos y cuesta dinero.
- **Impacto en M-14:** pasaría de «poner `verificado` y encender el interruptor» a «sembrar 3 filas `aprobado` para el conductor de prueba (`sql/sembrar-verificaciones-prueba.sql` y su limpieza, que escribo yo y ejecuta Sofía) y encender el interruptor»; M-14 añadiría un caso negativo (una fuente `con_hallazgos` ⇒ sin resumen) y la verificación de la fecha del pie.
- **Recomendación:** mantener D-13 + condición simple en esta HU (demostración rotulada, interruptor apagado) y adoptar D-14 cuando se retire la simulación.

---


## 3. Modelo de datos (migraciones **NO EJECUTADAS — las ejecuta Sofía**)

Prefijo libre: la última migración de `develop` es `20261101100000_hum3…`; ninguna rama del remoto tiene una posterior. Se usan `20261102000000` y `20261102000100`; **si otra rama toma el prefijo antes, se renombra** (como pasó entre HU19 y HU24). Los archivos finales se escriben en T-01/T-02 en `supabase/migrations/` con reversa y verificar en `specs/HU44-foto-perfil-resumen-conductor/sql/`.

### 3.1 Migración A — `20261102000000_hu44_a_fotos_perfil.sql` (tabla)
```sql
-- HU44 · Migración A de 2 · fotos_perfil   (NO EJECUTADA — la ejecuta Sofía)
begin;
-- Guarda: debe existir auth.users y no debe existir ya una tabla con ese nombre sin ser la nuestra.
create table if not exists public.fotos_perfil (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  rol           text not null check (rol in ('cliente','conductor')),
  ruta          text not null,
  actualizada_at timestamptz not null default now(),
  constraint fotos_perfil_ruta_formato check (
    ruta ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and split_part(ruta, '/', 1) = user_id::text            -- la ruta pertenece a su dueño; no se puede apuntar a la de otro
  )
);
comment on table public.fotos_perfil is 'HU44. Ruta (nunca URL) de la foto de perfil en el bucket privado perfiles-fotos. Solo service_role.';
alter table public.fotos_perfil enable row level security;     -- sin políticas: ninguna fila es visible a anon/authenticated
revoke all on public.fotos_perfil from public, anon, authenticated;
grant select, insert, update, delete on public.fotos_perfil to service_role;
commit;
```
- **Verificar (`A-verificar.sql`, solo lectura):** la tabla existe; RLS activa (`relrowsecurity`); `0` políticas (`pg_policies`); `has_table_privilege('authenticated','public.fotos_perfil','select') = false` (y `anon`); `has_table_privilege('service_role',…,'insert') = true`; el `CHECK` rechaza `ruta` ajena (prueba dentro de una transacción con `rollback`).
- **Reversa (`A-reversa.sql`):** `drop table if exists public.fotos_perfil;` **antes** vaciar el bucket (los archivos huérfanos no se borran con el `drop`).
- **Interacción con HU33:** el `FK … on delete cascade` borra la fila cuando se borra el usuario de Auth; el borrado explícito del archivo y de la fila es un paso nuevo del backend (§6).

### 3.2 Migración B — `20261102000100_hu44_b_bucket_perfiles.sql` (bucket)
Copia el patrón de `20261013000300_hu13_d_bucket_privado.sql` incluyendo la **guarda**: se detiene si existe una política de `storage.objects` para `anon/authenticated/public` que no se limite a un `bucket_id` (abriría el bucket nuevo).
```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('perfiles-fotos', 'perfiles-fotos', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];
```
- **Verificar:** el bucket existe, `public = false`, límites correctos; `0` políticas con `perfiles-fotos` en `qual`/`with_check`.
- **Reversa:** borra el bucket **solo si está vacío** (Storage no permite borrarlo con objetos).
- **Esquema de datos:** no se agregan columnas a `clientes`, `conductores`, ni se cambian triggers/funciones (HU33, HU40, HU19 intactas).

---

## 4. Endpoints (módulo nuevo `backend/src/perfil-foto/`)

Arquitectura: `domain` (reglas puras), `application` (casos de uso + puertos `AlmacenFotosPerfil`, `RepositorioFotosPerfil`, `LecturaServicioConductor`, `ResumenRegulatorioConductor`), `infrastructure` (Supabase, Storage, limitador), `presentation` (controladores + DTO). Autenticación y guards globales como el resto.

| Método y ruta | Quién | Contrato | Errores |
|---|---|---|---|
| `GET /perfil/foto` | `cliente`, `conductor` | `200 { tieneFoto: boolean, url: string \| null, expiraEnSegundos: number }` (URL firmada 300 s) | 403 sin perfil o cuenta no activa |
| `PUT /perfil/foto` | `cliente`, `conductor` | multipart, campo `file` (1 archivo; `fields:0`, `parts:2`); `200` igual que el GET con la foto nueva | 400 `FOTO_NO_ES_JPEG` · 413 `FOTO_MUY_GRANDE` · 422 `FOTO_GIRADA`/`FOTO_FUERA_DE_LIMITES`/`FOTO_ILEGIBLE` · 429 con `Retry-After` · 503 `ALMACENAMIENTO_NO_DISPONIBLE` · 403 rol/cuenta |
| `GET /servicios/:id/conductor` | `cliente` dueño | `200 { conductor: { nombre, apellido, nombreCompleto, fotoUrl: string \| null }, resumenRegulatorio: { items: [{fuente,etiqueta,valor}], pie, verificadoAl: string \| null, simulado: boolean } \| null }` (URL firmada 120 s) | 404 genérico (ajeno / inexistente / sin conductor / estado no permitido); 403 sin perfil de cliente |
| `DELETE /perfil/foto` | `cliente`, `conductor` | borra todos los objetos bajo `<user_id>/` y la fila de `fotos_perfil` con `BorrarFotoPerfil`; **idempotente**: `200 { tieneFoto: false, url: null, expiraEnSegundos: 0 }` haya o no foto; mismo contador de ritmo que el `PUT` | 403 rol/cuenta · 429 con `Retry-After` · 503 `ALMACENAMIENTO_NO_DISPONIBLE` (el reintento termina el borrado) |

**Validación y límites (PUT):** `FileInterceptor('file', { limits: { fileSize: 2 MB, files: 1, fields: 0, parts: 2 } })`; el tipo se decide **solo** por la firma con `analizarJpeg` (el `mimetype` y el nombre se ignoran); lado 200–4096 px; orientación EXIF normal; bytes guardados = `limpio` del analizador. Límite 10 cambios/hora/usuario (`LimitadorSubidas` instanciado con ventana de 1 h).

**Flujo del PUT (compensación):**
1. Resolver el usuario del token → fila del perfil (cliente o conductor) y cuenta activa.
2. `analizarJpeg` → `limpio`.
3. Subir `limpio` a `<user_id>/<uuid>.jpg` (`upsert: false`).
4. `upsert` en `fotos_perfil` (`user_id`, `rol`, `ruta`, `actualizada_at`). Si falla → borrar el archivo nuevo y responder error (B16).
5. Borrar el archivo anterior (si lo había); si falla, se registra sin rutas y se limpia en el siguiente cambio o al eliminar la cuenta (`list(user_id)` + `remove` deja solo el vigente).
6. Responder con URL firmada del archivo nuevo.

**Comprobación del acceso a la foto de un conductor (RF-07):** `LecturaServicioConductor.buscar(servicioId, userId)` hace en el servidor: cliente por `user_id` → servicio con `id = :id AND cliente_id = <ese cliente>` → exige `conductor_id` no nulo y estado ∈ estados permitidos → lee `nombre, apellido, estado_verificacion, rostro_verificado` y `user_id` del conductor → busca la ruta en `fotos_perfil` por **ese** `user_id` → firma. El id del conductor jamás viene del cliente HTTP. Prueba de contrato: ningún otro controlador importa `AlmacenFotosPerfil`.

**Resumen regulatorio (RF-08/09/14):** `resumenRegulatorio` es `null` salvo que se cumplan **las tres**: (1) `RESUMEN_REGULATORIO_ACTIVO === 'true'` (D-13); (2) `estado_verificacion === 'verificado'`; (3) el conductor no esté anonimizado. **Señal de «cuenta eliminada»** (cualquiera basta): nombre completo normalizado igual a «Cuenta eliminada» (la anonimización escribe `nombre='Cuenta'`, `apellido='eliminada'`, ver `20261024000200_hu19_c_anonimizar.sql`) **o** `rostro_verificado = false`; se confirma con SQL de solo lectura en T-00 y con prueba en T-15. `ResumenRegulatorioConductor.obtener(conductorId): Promise<ResumenRegulatorio>` es el puerto; `ResumenRegulatorioSimulado` (archivo `resumen-regulatorio.SIMULADO.ts`) devuelve:
```
[{fuente:'antecedentes', etiqueta:'Antecedentes judiciales', valor:'0'},
 {fuente:'runt',         etiqueta:'RUNT',                    valor:'Licencia vigente'},
 {fuente:'simit',        etiqueta:'SIMIT',                   valor:'0 multas'}]
pie: 'Verificado al aprobar su cuenta'   verificadoAl: null (no existe columna)   simulado: true
```
Cuando existan datos reales, otra clase implementa el puerto (leyendo `verificaciones_conductor`, `licencias_conduccion` y, si se crea, la fecha de aprobación) y se cambia **un** `provide` en el módulo. La app no cambia.

---

## 5. RLS y permisos

- `fotos_perfil`: RLS activa, **cero políticas**, `REVOKE` a `public/anon/authenticated`, `GRANT` a `service_role`. El backend es el único que lee y escribe.
- `perfiles-fotos`: privado, **sin políticas** en `storage.objects`; el backend sube y firma con `service_role`.
- `clientes` / `conductores`: **sin cambios**.
- Prueba (la corre Sofía): `probar-rls-hu44.mjs` (patrón de `probar-rls-hu40.mjs`) con dos cuentas desechables: ninguna puede `select/insert/update` en `fotos_perfil` por PostgREST; ninguna puede listar ni descargar objetos del bucket; el `CHECK` rechaza una ruta ajena.
- **(No verificable sin SQL):** si `clientes`/`conductores` permiten `UPDATE` por PostgREST al dueño. No es necesario para HU44 (por D-1), pero queda anotado como riesgo general (R-05).

---

## 6. Cambios en HU33 (eliminación) y HU32 (política)

**HU33 (código, sin migración):**
- Puerto y servicio `BorrarFotoPerfil` (de `perfil-foto`, **se crean en E1 con «Quitar foto»**, T-05b) reutilizados aquí: **paso nuevo** en `EliminarCuentaUseCase` entre «borrar en Didit» y «anonimizar»: `borrarFotoPerfil(userId)` = `list(userId)` + `remove(todos)` en `perfiles-fotos` y `delete from fotos_perfil where user_id`. Idempotente (es la misma lógica de `DELETE /perfil/foto`). Falla → `marcarFallida(solicitudId, 'foto_perfil')`.
- `test:hu33`: añadir `fotos_perfil` y el bucket al escenario S13 («0 archivos huérfanos») y un caso «cuenta con foto». Lo corre Sofía.
- No cambia `anonimizar_cuenta` ni `RetencionScheduler` (la foto no es biométrica ni tiene plazo de 30 días; se conserva mientras la cuenta esté activa).

**HU32 (legal):** cambios de redacción a revisar con Santiago, con versión nueva y `legal:sync`:
1. `politica-tratamiento-datos.md`: en «Contacto» aclarar que la foto de perfil **la subes tú**, es **opcional**, **puedes cambiarla o quitarla cuando quieras**, no se usa para reconocerte; **quién la ve**: tú, el cliente con servicio activo asignado al conductor y **el administrador puede acceder a ella** (sin prometer pantalla ni función concreta); **conservación**: mientras tengas cuenta; se borra al reemplazarla, al quitarla o al eliminar la cuenta.
2. Línea 114: ya cubre «nombre, foto y ubicación del conductor durante el servicio»; **añadir** «y un resumen de verificación del conductor».
3. `autorizacion-antecedentes-conductores.md`: informar que el cliente con servicio activo verá un resumen del resultado (R-02).
4. `aviso-privacidad.md`: mencionar la foto de perfil como dato opcional (hoy no aparece).

---

## 7. Componentes de la app

Carpeta nueva `frontend/src/features/perfil-foto/` (no modifica `features/inspeccion`):

| Archivo | Responsabilidad |
|---|---|
| `domain/estadoFoto.ts` (+test) | Reductor puro: `sinFoto \| cargando \| lista \| subiendo \| errorSubida \| errorCarga`; conserva la foto anterior al fallar. |
| `domain/nombre.ts` (+test) | `nombreCompleto(nombre, apellido)`; reutiliza `iniciales` de Home (import, sin copiarla). |
| `infrastructure/prepararFotoPerfil.ts` (+test) | API **nueva** de `expo-image-manipulator` (§1c); lado 800, JPEG 0,8; falla sin mandar el original. |
| `infrastructure/fotoPerfilApi.ts` (+test) | `obtenerMiFoto()`, `subirMiFoto(uri)` (multipart), `quitarMiFoto()` (`DELETE`), `obtenerConductorAsignado(servicioId)`; traduce códigos de error a mensajes en español. |
| `infrastructure/seleccionarFoto.ts` (+test con mocks) | Permisos y selector: `requestCameraPermissionsAsync`, `launchCameraAsync({ mediaTypes:['images'], allowsEditing:true, aspect:[1,1], exif:false, cameraType: front })`, `launchImageLibraryAsync(...)`; resultado `{ uri, ancho, alto } \| 'cancelado' \| 'permiso_denegado' \| 'permiso_bloqueado'`; recupera `getPendingResultAsync` en Android. Si el resultado no es cuadrado (selector de fotos de Android 13+, R-13), aplica un **recorte central cuadrado** propio antes de preparar. |
| `application/useFotoPerfil.ts` | Hook del dueño: carga la foto, orquesta seleccionar → preparar → subir, expone estado y acciones; descarta respuestas fuera de orden; pide una URL nueva si la carga falla una vez. |
| `application/useConductorAsignado.ts` | Hook del cliente: carga por `servicioId`, recarga al enfocar la pantalla, esqueleto/ error / reintentar. |
| `presentation/AvatarPerfil.tsx` | Círculo con foto o iniciales + insignia de cámara; `expo-image` con `cachePolicy="none"` (las URLs son privadas y cambian). |
| `presentation/HojaCambiarFoto.tsx` | `Modal` con «Tomar foto / Elegir de la galería / Cancelar» y, **solo si hay foto, «Quitar foto»** (con confirmación «¿Quitar tu foto de perfil?»); mensajes de permiso con «Abrir ajustes» (`Linking.openSettings`). |
| `presentation/TarjetaConductorAsignado.tsx` | «Tu conductor»: foto + nombre completo; toque → `ModalConductor`. |
| `presentation/ModalConductor.tsx` | Foto grande, nombre, `ResumenRegulatorio` (si llega), botón «Cerrar», cierre por fuera y Atrás. |
| `presentation/ResumenRegulatorio.tsx` | Pinta `items` y `pie` tal como llegan; **sin textos del resumen**. Pinta el rótulo «Información de demostración» **solo si** `simulado === true` en la respuesta. |
| `perfil-foto.fuente.test.ts` | Contratos de fuente: tokens de `tema`, sin hex sueltos, sin `console`, sin `manipulateAsync`, sin textos del resumen, sin `foto_perfil_url`. |

**Integración mínima en archivos compartidos:** `perfil.tsx` (insertar `<AvatarPerfil/>` bajo el encabezado, ~6 líneas); `servicios/[id]/index.tsx` (insertar `<TarjetaConductorAsignado/>` solo si `!esConductor`, ~4 líneas); `app.json` (plugin de `expo-image-picker` con textos de permiso en español). No se tocan `tema`, `EncabezadoHome`, `MapaSeguimientoCliente` ni `package.json` (las dependencias ya están; `expo-image` y `expo-image-picker` en `~58`).

## 8. Estados de carga y error

| Pieza | Cargando | Vacío | Error |
|---|---|---|---|
| Mi foto | círculo con indicador | iniciales + «Agregar foto» | iniciales; toque reintenta |
| Subiendo | foto elegida atenuada + indicador; botones del perfil activos; avatar no editable | — | foto anterior + `Aviso` con mensaje; «Reintentar» |
| Quitando | foto atenuada + indicador; avatar no editable | iniciales | se conserva la foto + mensaje; «Reintentar» |
| Tarjeta del conductor | esqueleto de altura fija | no se muestra | «No pudimos cargar a tu conductor» + «Reintentar» (no bloquea el detalle) |
| Ventana del conductor | usa lo ya cargado | sin resumen: no hay sección | foto rota → iniciales |

Mensajes (en español, sin detalles técnicos): permisos B4–B6, «Sin conexión…», «La foto es muy pesada», «La foto no se pudo leer; prueba con otra», «Hiciste muchos cambios; intenta en N minutos», «No pudimos guardar tu foto. Inténtalo de nuevo».

---

## 9. Riesgos (por gravedad)

| ID | Gravedad | Riesgo | Propuesta |
|---|---|---|---|
| **R-01** | **Alta** | **«Verificado» no garantiza las tres consultas.** Didit pone `verificado` apenas pasa la identidad (antes de licencia/Policía/SIMIT/RUNT); el administrador puede ponerlo sin consultas; el orquestador solo corre si se registra licencia. El resumen «Antecedentes: 0 / RUNT vigente / SIMIT 0 multas» se mostraría a clientes como hecho **aunque nunca se consultó**. | **Mitigado en la spec:** D-13 (interruptor apagado por defecto), `simulado: true` + rótulo «Información de demostración» (RF-08.6) y checklist de salida (README). Alternativa estricta documentada en D-14/§2.1. Pendiente: acuerdo de equipo sobre quién escribe `verificado` (checklist punto 4). |
| **R-02** | **Alta** | **Habeas Data:** mostrar a un tercero (cliente) el resultado de antecedentes judiciales de otra persona exige que la autorización del conductor lo prevea; hoy no lo dice (§1e). Aun siendo «0», revela el resultado de una consulta sobre datos sensibles. | Texto en `autorizacion-antecedentes-conductores.md` y política (§6) antes de publicar; decisión de Santiago. **Mitigado por D-13:** con el interruptor apagado el resumen no se muestra; el punto 1 del checklist de salida exige el texto legal vigente antes de encenderlo. |
| **R-03** | Media | La política vigente (versión actual) no describe el resumen ni la conservación de la foto. | Publicar la versión nueva con `legal:sync` antes de habilitar E3; E1/E2 (solo foto) ya están cubiertos por la línea 114. |
| **R-04** | Media | Fotos de **rostro** en el sistema: si el proyecto decide usarlas para reconocimiento, serían biométricas. | La spec lo prohíbe (RF-03.3) y la política debe decir que no se usan para reconocer. |
| **R-05** | Media | RLS de `clientes`/`conductores` no versionada. Si el dueño puede actualizar su fila, el riesgo ya existe para otros campos (no solo la foto). | Fuera de alcance; HU44 lo evita con D-1. Verificar con SQL de solo lectura (T-00) y avisar. |
| **R-06** | Media | Sin moderación: cualquier imagen JPEG válida (no necesariamente un rostro) se vería por el cliente asignado. | Fuera de alcance. Alternativa: reutilizar `revisor-contenido-vision` (HU13) en una HU posterior. |
| **R-07** | **URGENTE** | `specs/HU34-antecedentes-policia/design.md` contiene valores reales de 4 credenciales (`RUNT_SERVICE_API_KEY`, `CAPTCHA_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`). **Revisión del historial (sin imprimir valores):** `CAPTCHA_API_KEY`, `TWILIO_ACCOUNT_SID` y `TWILIO_AUTH_TOKEN` entran en el commit `05704a0` (2026-10-10, «feat: automatizar consulta de antecedentes judiciales…») solo en ese archivo, y el commit `076a092` (2026-10-14, «Revert Feature/hu37 provider catalog») lo vuelve a tocar. `RUNT_SERVICE_API_KEY` aparece además en `0efbce3` (2026-10-09, HU27) en `didit-licencia.service.ts`, `http-runt.gateway.ts` y `runt_service/app/config.py`; en `05704a0` y `2962dfc` (2026-10-17) en `backend/.env.example`, y `6b0ae05` (2026-10-17) la quitó de `.env.example`. **Hoy el valor de `RUNT_SERVICE_API_KEY` sigue escrito en 4 archivos de código de `develop`** (7 apariciones: `didit-licencia.service.ts` 2, `http-runt.gateway.ts` 1, `verificaciones-orchestrator.service.ts` 3, `runt_service/app/config.py` 1). Los commits `05704a0`/`0efbce3` están en **28 y 30 ramas remotas** (de 49), **incluida `origin/main`**; `2962dfc` en 18 ramas remotas (no en `main`). No hay `.env` versionado. | **Rotar hoy, antes de empezar HU44** (Twilio, anti-captcha y la clave interna del servicio RUNT, que además debe salir del código a variables de entorno). Quitar el texto del documento no basta: queda en el historial de `main` y de decenas de ramas. Ver A-6 (URGENTE) y T-R07. |
| **R-08** | Baja | Caché local: `expo-image` podría guardar en disco fotos de terceros. | `cachePolicy="none"` en `AvatarPerfil`/`ModalConductor`. |
| **R-09** | Baja | El limitador es en memoria; se reinicia con el contenedor (D-8). | Aceptado, igual que HU13. |
| **R-10** | Baja | iPhone: no está confirmado si Expo Go soporta SDK 58 en iOS (la memoria de HU19 decía que no). **Por verificar por Sofía.** | Hasta confirmarlo, las pruebas de iPhone se marcan «por verificar»; Android es la plataforma base. |
| **R-11** | Baja | Colisión de prefijo de migración. | Renombrar si aparece (T-01). |
| **R-12** | Baja | Dos fuentes de verdad para «el conductor» en el detalle (mini-tarjeta de GPS y tarjeta nueva). | D-10 / Q-04. |
| **R-13** | Media | `allowsEditing` con `aspect: [1,1]` puede no recortar cuando Android 13+ usa el **selector de fotos del sistema** (Photo Picker): el recorte nativo depende del fabricante/versión y a veces se ignora. Resultado posible: una imagen no cuadrada que se vería deformada o mal encuadrada en el círculo. | **Alternativa:** si el resultado no es cuadrado, la app aplica un recorte central cuadrado propio (`ImageManipulator.crop` con la API nueva) antes de preparar y subir; si Sofía prefiere control total, usar una pantalla de recorte propia (más código; fuera de esta HU). Se refuerza **M-03** (galería en Android 13+, 14 y 15 con fotos horizontales y verticales) y se añade prueba unitaria del recorte central. |

## 10. Archivos compartidos que se tocarían (avisar)

| Archivo | Cambio | A quién avisar |
|---|---|---|
| `frontend/src/app/(app)/servicios/[id]/index.tsx` | +1 import, +1 línea de JSX (solo cliente) | **HU19** (reporte-final / reporte en la misma carpeta), **HU21** (banner de pago, modal de reintento), **HU36** (tarjeta activa enlaza aquí) |
| `frontend/src/app/(app)/perfil.tsx` | +1 import, +1 componente bajo el encabezado | **HU40** (datos bancarios), **HU39** (preferencias), quien edite el perfil de conductor/licencia |
| `frontend/app.json` | plugin `expo-image-picker` (textos de permiso) | cualquiera que genere builds (cambio nativo) |
| `backend/src/app.module.ts` | importar `PerfilFotoModule` | todos (archivo de conflictos frecuentes) |
| `backend/src/cuenta/application/eliminar-cuenta.use-case.ts` (+ `cuenta.module.ts`, spec) | paso nuevo `foto_perfil` | **HU33** (cuenta), HU19/HU15 si tocan el flujo |
| `backend/scripts/probar-flujo-hu33.mjs` | S13 incluye bucket y tabla nuevos | HU33 |
| `legal/*.md` + `legal:sync` | redacción de política/aviso/autorización | HU32, Santiago |
| `backend/package.json` | script `test:hu44` / `test:rls:hu44` | todos |
| `backend/.env.example` | variable `RESUMEN_REGULATORIO_ACTIVO` (apagada, sin valores reales) | quien despliegue, HU34 (mismo archivo de variables) |
| **No se tocan:** `tema`, `EncabezadoHome`, `MapaSeguimientoCliente`, `package.json` del frontend, `prepararFoto.ts` (HU13), `supabase-servicios.repositorio.ts`, `anonimizar_cuenta`. | | |

---

## 11. Resultados de T-00 y T-03 (ejecutados por Sofía el 2026-11-03; solo conteos y metadatos)

| Tema | Resultado | Consecuencia |
|---|---|---|
| `foto_perfil_url` | 2 de 10 clientes y 2 de 10 conductores tienen valor y **todos son enlaces `http`** | Confirma D-2: son enlaces de terceros (Didit); no se reutiliza ni se lee. |
| Tipo de `estado_verificacion` | **Enum real** `estado_verificacion` con valores `pendiente`, `verificado`, `rechazado`. Conteo: 7 `verificado`, 3 `pendiente` | **Hallazgo:** `aprobado` y `suspendido` no son valores del enum, pero el DTO del panel de administrador acepta `aprobado` y el repositorio escribe `suspendido`: esas dos escrituras fallarían en la base. Fuera de alcance de HU44 (aviso). El resumen solo mira `verificado`. |
| RLS de `clientes`/`conductores` | RLS activa. `authenticated` puede `UPDATE` ambas tablas y la columna `foto_perfil_url` (políticas `cliente_edita_su_perfil`, `conductor_edita_su_perfil`). Existen `cliente_ve_su_conductor` y `conductor_ve_sus_clientes` (SELECT), y `authenticated` puede leer `foto_perfil_url` | **Confirma R-05 y D-1:** con columnas, un usuario habría podido apuntar su foto a la de otro. **Hallazgo nuevo (fuera de alcance, aviso):** `cliente_ve_su_conductor` deja que un cliente lea por PostgREST toda la fila de su conductor (incluidos cédula y enlaces `foto_cedula_url`/`reconocimiento_facial_url` si las columnas son legibles): revisar. |
| Storage | Buckets: `certificaciones-bancarias`, `evidencias_lavado`, `identidad`, `inspecciones-fotos` (privados) y `lavaderos-fotos` (público). Las 9 políticas de `storage.objects` se limitan a un bucket | La guarda de la migración B pasa sin cambios. |
| Fecha de aprobación | Solo `conductores.rostro_verificado_at` y `verificaciones_conductor.revisado_at` | No existe fecha de aprobación: el pie va sin fecha (`verificadoAl: null`). |
| Cuenta eliminada | 2 conductores con `nombre='Cuenta'`/`apellido='eliminada'`: **los 2 también tienen `rostro_verificado=false`** y estado `pendiente`; 1 cliente anonimizado | Las dos señales coinciden en los datos reales; se mantiene «cualquiera de las dos». |
| `verificaciones_conductor` | 43 filas. `fuente`: `policia`, `runt`, `simit`; `resultado`: `aprobado`, `con_hallazgos`, `error_consulta` (policía solo `aprobado`: 10; runt 16/2/3; simit 10/2) | D-14 es viable con estos valores. |
| Migraciones | A y B ejecutadas; `A-verificar` y `B-verificar` con `"todo_ok": true` (0 filas, 0 objetos, 0 políticas sobre el bucket, `service_role` con permisos, `authenticated`/`anon` sin ninguno) | T-03 cerrada. |
