# HU28 — Política de servicio: aceptación previa a solicitar el lavado · Diagnóstico (Fase 0)

- **Historia:** Como cliente, quiero leer y aceptar la política del servicio antes de solicitar el lavado, para conocer mis compromisos durante el proceso. **Must Have.**
- **Fecha:** 2026-10-05.
- **Estado:** Fase 0 (solo lectura del código; no se tocó la base ni `legal/`). **A la espera de tu aprobación y del resultado de la consulta de §4.**

## 1. Estado de la rama

| Punto | Resultado |
|---|---|
| `origin/develop` | Punta `3768440` (merge del PR #12, rama `feature/HU06-solicitud-servicio`). Contiene la HU05 (`6fb4762`) y la HU06 (`3d8908f`). |
| Ramas remotas con trabajo de la HU28 | **Ninguna.** No hay rama `HU28` ni commits que mencionen la HU28 salvo los documentos de contrato de la HU06 y la HU32. |
| Ramas remotas con commits sin integrar | **Ninguna**: `HU02`, `HU03`, `HU04`, `HU05`, `HU31` y `HU-05-wash-cycle` (de Santiago, `987c174`) tienen 0 commits por delante de `develop`. |
| Rama de la HU28 | `feature/HU28-politica-servicio`, creada **desde `3768440`** y subida a `origin`. **Commit de partida: `3768440`.** |

## 2. Qué se reutiliza

**De la HU32 (ya en el código):**

- Tipo `servicio` ya existe en `TIPOS_DOCUMENTO`, en `TIPOS_ACEPTABLES` y en `ACEPTABLES_POR_ROL.cliente` (`backend/src/legal/domain/documento.ts`). `servicio` **no** está en `DOCUMENTOS_REGISTRO`: nunca aparece en `politicasPendientes` ni bloquea el login.
- `@RequiereAceptacion(tipo)` (decorador con `SetMetadata`) y su guard global `RequiereAceptacionGuard` (registrado en `app.module.ts`, **cuarto** en el orden: JWT → rol → políticas pendientes → aceptación por ruta).
- `AceptacionesService.aceptoVigente(userId, tipo)`: lee la versión **vigente** en `documentos_legales` (`activo = true`) y comprueba que el usuario tenga una fila con esa versión. **Sin versión vigente devuelve falso para todos.**
- Endpoints: `GET /legal/politica-servicio-cancelacion` (público), `GET /aceptaciones/estado?tipo=servicio` y `POST /aceptaciones { tipo }` (ambos con `@PermitePoliticasPendientes()`). `POST` registra con el **token del usuario** (RLS exige `user_id = auth.uid()` y que la versión sea la activa) y es idempotente (`ON CONFLICT DO NOTHING`); la versión la pone el servidor. Aceptar de más no falla.
- App: `core/legal/aceptaciones.ts` (`estadoAceptacion`, `aceptar`, `obtenerPendientes`), `core/legal/documentos.ts` (`obtenerDocumento`), el visor `app/legal/[doc].tsx` (Markdown, reintento), el componente `Casilla` (casilla **no premarcada**, rol `checkbox`) y el patrón de `ConAutorizacionBiometrica.tsx` (consulta el estado, pide la casilla, acepta, reintenta si falla la red).
- El mensaje `MSG_FALTA.servicio` («Debes aceptar la política de servicio y cancelación») ya existe en `AceptacionesService`, pero solo para el alta.

**De la HU06:** el contrato que dejó el README sigue siendo cierto: `@RequiereAceptacion('servicio')` solo en `crear` de `servicios.controller.ts` (hay un comentario que marca el lugar), un mensaje para `servicio` en el guard y la casilla en `solicitar/resumen.tsx` (comentario marcando el lugar y `puedeConfirmar` donde se suma su estado). Editar, consultar y cancelar no llevan decorador de aceptación.

## 3. Hallazgos del código (verificados)

1. **El 403 de aceptación hoy no se distingue de otros 403.** `HttpExceptionFilter` responde siempre `{ statusCode, message }`: descarta cualquier otro campo. Hoy un 403 del guard dice «Debes aceptar este documento para continuar» (`MENSAJES` solo tiene el de `biometria`, no el de `servicio`). Para que la app lo distinga hace falta **un `code`** en el cuerpo (decisión 2): el filtro tendría que dejar pasar un campo `code` opcional (los demás errores no cambian). La alternativa, comparar el texto del mensaje, es frágil.
2. **`GET /aceptaciones/estado` no devuelve la fecha de aceptación** (solo `aceptada`, `versionVigente`, `versionAceptada`). Para mostrar «Aceptaste la política v1.0 el dd/mm/aaaa» hay que agregar `aceptadoAt` a esa respuesta (cambio compatible) o no mostrar la fecha.
3. **Orden de los guards y del caso de uso:** el guard de aceptación corre **antes** del caso de uso de crear. Un cliente sin aceptación y con la identidad sin verificar recibe primero el 403 de aceptación (la app ya impide llegar al resumen sin identidad verificada; es un caso de borde). Tampoco se evalúa antes el `id` repetido (idempotencia de la HU06): ver el hallazgo 4.
4. **⚠ Riesgo de servicio duplicado (interacción con la idempotencia de la HU06).** Escenario: (a) el primer envío crea el servicio y la respuesta se pierde; la app conserva el `id` (resultado incierto); (b) antes del reintento la política sube de versión; (c) el reintento llega al guard, que responde **403**; (d) `debeReutilizarId` trata cualquier 4xx como «no se creó nada» y **renueva el `id`**; (e) la persona acepta la nueva versión y reenvía **con un `id` nuevo** → se crea un segundo servicio, y el primero sigue existiendo. Hoy el 403 de las políticas generales ya tiene esa forma, pero el cliente nunca llega al resumen con políticas pendientes (la app las pide antes); con la HU28 la puerta pasa a estar **dentro** del resumen y el caso es real. Se resuelve en el diseño (decisión 7); mi propuesta está en §6, pregunta 8.
5. **Si el documento `servicio` no está activo en `documentos_legales`, nadie puede crear un servicio** (`aceptoVigente` devuelve falso). La HU28 no puede salir antes de comprobar que `legal:sync` dejó vigente la versión 1.0 de `politica-servicio-cancelacion`. Lo verifico con la consulta de §4.
6. **Botón de confirmar:** hoy dice «**Confirmar solicitud**» (`resumen.tsx`); el backlog habla de «**Solicitar servicio**». Es un texto, no un cambio de comportamiento (pregunta 7).
7. **Restricciones de la base (según `supabase/migrations/20261001000000_hu32_politicas.sql`; la consulta de §4 confirma el estado real):** `aceptaciones_politica_tipo_check` ya incluye `'servicio'`; clave foránea `(tipo, version) → documentos_legales`; la política `usuario_acepta_politica` (INSERT para `authenticated`) exige `user_id = auth.uid()` y una versión activa; índice único `documentos_legales_un_activo` (una versión activa por tipo). Por esto, en principio **no hace falta migración** para lo básico.

## 4. Consulta de solo lectura para la base real (un solo JSON)

No cambia nada: lee catálogos del sistema y cuenta filas de forma agregada (sin identificadores de personas). Pégame el resultado:

```sql
select jsonb_build_object(
  'aceptaciones_columnas', (
    select jsonb_agg(jsonb_build_object('nombre', column_name, 'tipo', data_type, 'nulo', is_nullable, 'defecto', column_default) order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'aceptaciones_politica'
  ),
  'aceptaciones_restricciones', (
    select jsonb_agg(jsonb_build_object('nombre', conname, 'tipo', contype, 'definicion', pg_get_constraintdef(oid)) order by conname)
    from pg_constraint where conrelid = 'public.aceptaciones_politica'::regclass
  ),
  'aceptaciones_indices', (
    select jsonb_agg(jsonb_build_object('nombre', indexname, 'definicion', indexdef) order by indexname)
    from pg_indexes where schemaname = 'public' and tablename = 'aceptaciones_politica'
  ),
  'aceptaciones_rls', (
    select jsonb_build_object(
      'activo', c.relrowsecurity,
      'politicas', (
        select jsonb_agg(jsonb_build_object(
          'nombre', p.polname, 'comando', p.polcmd,
          'roles', (select array_agg(r.rolname) from pg_roles r where r.oid = any(p.polroles)),
          'using', pg_get_expr(p.polqual, p.polrelid), 'with_check', pg_get_expr(p.polwithcheck, p.polrelid)
        ) order by p.polname)
        from pg_policy p where p.polrelid = c.oid
      )
    )
    from pg_class c where c.oid = 'public.aceptaciones_politica'::regclass
  ),
  'aceptaciones_permisos', (
    select jsonb_agg(jsonb_build_object('rol', grantee, 'permiso', privilege_type) order by grantee, privilege_type)
    from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'aceptaciones_politica' and grantee in ('anon', 'authenticated', 'service_role')
  ),
  'documentos_columnas', (
    select jsonb_agg(jsonb_build_object('nombre', column_name, 'tipo', data_type, 'nulo', is_nullable) order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'documentos_legales'
  ),
  'documentos_restricciones', (
    select jsonb_agg(jsonb_build_object('nombre', conname, 'tipo', contype, 'definicion', pg_get_constraintdef(oid)) order by conname)
    from pg_constraint where conrelid = 'public.documentos_legales'::regclass
  ),
  'documentos_indices', (
    select jsonb_agg(jsonb_build_object('nombre', indexname, 'definicion', indexdef) order by indexname)
    from pg_indexes where schemaname = 'public' and tablename = 'documentos_legales'
  ),
  'documento_servicio', (
    select jsonb_agg(jsonb_build_object(
      'slug', slug, 'titulo', titulo, 'version', version, 'activo', activo, 'vigente_desde', vigente_desde,
      'caracteres', length(contenido_md),
      'menciona_reporte_inicial', contenido_md ilike '%reporte de estado inicial%',
      'menciona_cancelacion', contenido_md ilike '%cancelaci%n por parte del cliente%',
      'tiene_marcadores', contenido_md ~ '\[(DEFINIR|REVISIÓN LEGAL|VERIFICAR|FECHA DE ENTRADA EN VIGENCIA|TARIFA DE DESPLAZAMIENTO)'
    ) order by version)
    from public.documentos_legales where tipo = 'servicio'
  ),
  'aceptaciones_servicio_por_version', (
    select jsonb_agg(jsonb_build_object('version', version, 'aceptaciones', n) order by version)
    from (select version, count(*) as n from public.aceptaciones_politica where tipo = 'servicio' group by version) t
  ),
  'servicios_columnas_de_aceptacion', (
    select jsonb_agg(column_name)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'servicios' and (column_name ilike '%acept%' or column_name ilike '%politic%')
  )
) as resultado;
```

Qué quiero saber: si `tipo = 'servicio'` ya es válido, qué políticas RLS y permisos hay, si la versión `1.0` de la política está **activa**, si su texto contiene lo que pide el backlog y si aún tiene marcadores sin completar, cuántas aceptaciones existen por versión y si `servicios` ya tiene alguna columna de aceptación.

## 5. El texto legal frente a lo que hace la app

Revisé `legal/politica-servicio-cancelacion.md` (versión 1.0). **No lo modifiqué ni lo modificaré.**

**Lo que sí coincide con el backlog:**

| Criterio del backlog | ¿Lo dice el texto? |
|---|---|
| Después de solicitar, el cliente **debe revisar, corregir y aceptar el reporte de estado inicial** para que el conductor lleve el vehículo al lavadero | Sí (§1 y §2: «El conductor solo llevará tu vehículo al lavadero después de que aceptes ese reporte») |
| Incluye la **política de cancelación** | Sí (§3 y §4) |
| La aceptas antes de solicitar; si cambia, se pide de nuevo en la siguiente solicitud | Sí (párrafo inicial) |
| «Verás el precio total antes de confirmar» | Sí, y la HU06 lo cumple |

**Dónde el texto no coincide con lo que la app hace hoy:**

| Texto legal (§3) | App hoy (HU06) |
|---|---|
| 2 h o más: se cancela sin cobro | **Coincide**: se cancela de inmediato |
| Menos de 2 h **sin conductor asignado**: se cancela, **sin cobro** | **No coincide**: la app **bloquea** la cancelación (D-14) y muestra «No es posible cancelar sin penalización o cargo según la política del servicio» |
| Menos de 2 h **con conductor asignado**: se cancela **con** cobro de desplazamiento | **No coincide**: la app bloquea; el cobro no existe (es de la HU29) |
| Después de la recogida: no se cancela | Coincide (solo se cancela en `solicitado`) |
| (no lo dice) | Una solicitud **vencida** (hora pasada, sin conductor) se puede cancelar sin cobro (supuesto pendiente de Credilondon) |

**Lo que verá el cliente al aceptar:** una política que promete poder cancelar con menos de 2 h (pagando la tarifa si ya hay conductor), mientras que la app, hasta que llegue la HU29, **no lo permite**. Es una tensión ya documentada (README de la HU06) y **depende de Credilondon y del responsable legal**.

**Propuesta para advertirlo sin tocar el texto legal:** en el resumen, junto a la casilla, una línea corta fija que describa solo lo que la app hace hoy («Puedes cancelar sin cargo hasta 2 horas antes de la recogida») y que **no** repita lo que el texto promete para menos de 2 h. Si prefieres no agregar texto propio (decisión 5), basta con el enlace al texto completo y esta tensión queda solo documentada. Lo decides en la pregunta 3.

**Otros puntos del texto que conviene que conozcas (no los cambio):**

- Incluye el aviso «**Borrador para revisión legal. No publicar sin revisión…**» y varios marcadores sin completar (`[FECHA DE ENTRADA EN VIGENCIA]`, `[RAZÓN SOCIAL]`, `[TARIFA DE DESPLAZAMIENTO]`, `[DEFINIR]`, `[REVISIÓN LEGAL]`, `[VERIFICAR]`). Si ese texto está activo tal cual en la base (la consulta lo confirma), **el cliente lo verá así** al abrir el enlace, y aceptará un documento marcado como borrador.
- Habla de **Mercado Pago**, de **reembolsos** y de la **tarifa de desplazamiento**, y de un **reporte de estado inicial** (HU15): ninguno existe aún en la app. La política describe compromisos de funciones que todavía no están.
- El texto no tiene sección propia de «tu ubicación» ni de la entrega en la misma dirección; no es obligatorio para el backlog.

## 6. Preguntas abiertas (con mi recomendación)

1. **Frecuencia de la casilla.** ¿Se exige en **cada** solicitud o solo la primera vez y cuando cambie la versión? **Recomiendo: solo por versión**, como pide el texto legal («antes de tu primer servicio… si cambia, en tu siguiente solicitud»). Si ya aceptó la vigente, el resumen muestra «Aceptaste la política v1.0 el dd/mm/aaaa» con enlace para releerla y el botón queda habilitado. Para mostrar la fecha hay que **agregar `aceptadoAt` a `GET /aceptaciones/estado`** (hallazgo 2); si prefieres no tocar ese endpoint, se muestra solo la versión.
2. **Lectura.** ¿Obligar a abrir o desplazar el texto antes de marcar? **Recomiendo: no obligar**; basta con que el enlace sea visible y esté pegado a la casilla. Obligar a desplazar añade fricción y no prueba que se leyó; el backlog pide que la política «se muestre antes de confirmar» y que la casilla no esté premarcada, no que se compruebe la lectura.
3. **Presentación.** (A) **Casilla con el enlace al visor existente** (`/legal/politica-servicio-cancelacion`, que muestra el texto desde el endpoint), con la etiqueta «Acepto la política de servicio y cancelación (v1.0)» y, opcionalmente, la línea corta de §5; (B) el texto completo en línea dentro del resumen. **Recomiendo A**: el texto es largo, ya existe el visor y el texto sale siempre del endpoint (decisión 5). La línea corta de §5 es texto propio de la app: **dime si la quieres o no.**
4. **Si la política cambia entre que se abre el resumen y se confirma.** Propongo: el backend responde 403 con un `code` propio; la app vuelve a consultar el estado y el texto, **desmarca la casilla**, muestra «La política de servicio se actualizó (versión X). Léela y acéptala para continuar», **conserva todo lo escrito** y la selección, y no renueva el `id` (hallazgo 4).
5. **Servicios ya creados** (antes de la HU28, sin aceptación): **no se tocan.** Siguen visibles, se pueden editar y cancelar, porque esas rutas no llevan la puerta.
6. **Evidencia de la versión aceptada.** ¿Columna en `servicios` o consulta a `aceptaciones_politica`? **Recomiendo no agregar columna:** `aceptaciones_politica` ya guarda `(usuario, tipo, versión, fecha)` y la fecha de la aceptación es anterior a `servicios.created_at`; la versión aceptada al crear se obtiene con la aceptación más reciente de tipo `servicio` hasta esa fecha. Una columna exigiría una migración sobre una tabla con triggers y una segunda fuente de verdad. **Cuándo cambiaría de opinión:** si Credilondon o legal piden evidencia directa por servicio, o si la política pudiera cambiar más de una vez entre dos solicitudes y hubiera que auditarlo con precisión. Si la quieres, propondré la migración sin ejecutarla.
7. **Texto del botón.** El backlog dice «Solicitar servicio»; hoy dice «Confirmar solicitud». **Recomiendo cambiarlo** a «Solicitar servicio» (un texto en `resumen.tsx` y las pruebas que lo citen).
8. **Idempotencia y la puerta (decisión 7).** Mi propuesta: **mantener `@RequiereAceptacion('servicio')` en `POST /servicios`** (decisión 1) y que la app **no renueve el `id` cuando el 403 trae el `code` de aceptación pendiente** (esa respuesta no dice que el intento anterior no se haya creado). Así, tras aceptar, el reintento usa el mismo `id`: si el primer envío sí se creó, el backend devuelve **200 con el mismo servicio** y no se duplica; si no, se crea. Residuo aceptado: si la persona decide **no** aceptar tras un envío cuya respuesta se perdió, el servicio queda creado en «solicitado» (lo verá y podrá cancelarlo en «Mis servicios»). La alternativa (evaluar la aceptación dentro del caso de uso, después de buscar el `id`) elimina el residuo pero **rompe la decisión 2** (la puerta en el guard) y deja pasar un reintento sin aceptación; no la recomiendo.
9. **Cómo se distingue el 403.** **Recomiendo** que `HttpExceptionFilter` deje pasar un `code` opcional (solo cuando la excepción lo trae; los demás errores no cambian) y que el guard lance `ForbiddenException({ message: …, code: 'POLITICA_SERVICIO_PENDIENTE' })` para `servicio`, con el mensaje «Debes aceptar la política de servicio y cancelación». Los otros 403 no llevan `code`.
10. **Despliegue y datos de la política.** Antes de publicar la HU28, el documento `servicio` v1.0 debe estar **activo** en `documentos_legales` (hallazgo 5). Si no lo está, hay que sincronizarlo con `legal:sync` (lo corres tú). Si el texto sigue con el aviso de «borrador» y los marcadores, **dime si se publica así o si legal lo ajusta antes**: yo no toco `legal/`.
11. **Una duda de alcance.** El backlog dice «Se registra la versión de la política aceptada, la fecha y la hora». `POST /aceptaciones` ya lo hace (`version`, `aceptado_at`). ¿Basta con eso, o quieres además que la pantalla de «Mis servicios» o el detalle muestre con qué versión se pidió? (Recomiendo que no: queda fuera de alcance.)

## 7. Siguiente paso

Cuando apruebes esta fase y me pases el resultado de la consulta de §4, escribo `requirements.md` (Fase 1). Si el resultado muestra algo inesperado (por ejemplo, que `servicio` no es un tipo válido o que el documento no está activo), lo reviso antes.

## 8. Resultado de la consulta de §4 (2026-10-05, Sofía)

Nada inesperado. El documento `servicio` v1.0 está **activo** (vigente desde 2026-09-30), menciona el reporte inicial y la cancelación, y **conserva marcadores sin completar** (pendiente del equipo con Credilondon). `tipo = 'servicio'` es válido en ambas tablas, **no hay aceptaciones de `servicio` todavía**, `servicios` **no** tiene columnas de aceptación y **no hace falta migración**. RLS de `aceptaciones_politica`: el usuario solo inserta a su nombre y de la versión activa, solo lee las suyas, y **no hay política de UPDATE ni DELETE** para usuarios.

Dos añadidos de Sofía: (12) ampliar `test:rls` (solo el archivo; la corrida la confirma ella) para comprobar que un cliente no puede registrar una aceptación a nombre de otro usuario ni de una versión inactiva, ni modificar ni borrar la suya, y registrarlo como requisito no funcional (RNF-02 de `requirements.md`); (13) `aceptaciones_politica.user_id` tiene `ON DELETE CASCADE`: al borrar una cuenta (HU33) se borra su evidencia de aceptación; va como nota en el README, sin cambiar nada (§6 de `requirements.md`).
