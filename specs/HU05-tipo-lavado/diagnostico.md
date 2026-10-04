# HU05 — Tipo de lavado: diagnóstico (Fase 0)

Solo lectura. No se modificó código, rama ni base de datos. Fecha: 2026-10-04.

## 1. Estado de partida

| Verificación | Resultado |
|---|---|
| Rama actual | `develop` |
| `develop` vs `origin/develop` | 0 adelante / 0 atrás (al día tras `git fetch`) |
| Árbol de trabajo | **No está limpio**: `.gitignore` modificado, `.agents/` y `skills-lock.json` sin seguimiento. No pertenecen a la HU05; no los toco y no deben entrar en commits de esta HU. |
| Línea base de develop | Backend: 17 archivos / 189 pruebas pasan, `tsc --noEmit` sin errores, lint con 3 advertencias **ya existentes** (`consultar-runt.dto.ts:21`, `didit-licencia.service.spec.ts:61`, `supabase-vehiculos.repositorio.ts:48`). Pruebas de la app: no ejecutadas aún. |

## 2. La rama de Santiago

- Rama: `origin/feature/HU-05-wash-cycle`, **1 solo commit**: `987c174` — Santiago García, 2026-09-27 — «feat/wash_cycle: creacion de reservar un lavado con el vehiculo y el tipo de lavado».
- `merge-base` con develop: `b9d1710` (PR #2, HU02 OCR de cédula, 2026-09-27). **Es anterior a HU01, HU32, HU03 y HU04: develop tiene 51 commits que la rama no tiene.**
- Archivos (19, +770/−4): 9 en `backend/src/servicios/` (módulo nuevo) + `app.module.ts`, `tsconfig.json`; en la app, `reservar-lavado.tsx`, `features/servicios/{domain,infrastructure,presentation}`, cambios en `(app)/_layout.tsx` y `(app)/index.tsx`; y `docs/09-onboarding-tecnico.md` (216 líneas). **Sin migraciones, sin pruebas.**
- Prueba de merge (`git merge-tree --write-tree`, sin tocar el árbol): **2 conflictos de contenido**:
  - `backend/src/app.module.ts` — trivial: los dos lados agregan módulos/imports.
  - `frontend/src/app/(app)/index.tsx` — la pantalla de inicio cambió mucho desde HU01/HU32; hay que conservar la versión de develop y reinsertar solo el botón «Reservar un Lavado».
  - Sin conflicto pero con revisión necesaria: `(app)/_layout.tsx` (auto-merge), `tsconfig.json` (solo quita el salto de línea final).
  - Un merge no revierte nada de HU01/HU32: la rama solo aporta su propio commit, y los cambios de develop se conservan.

## 3. Auditoría: qué hizo Santiago / qué pide el backlog / qué falta / riesgos

Backlog HU05: «Catálogo dinámico con descripción y precios; selección de vehículo previamente registrado.»

| Aspecto | Qué hizo Santiago | Qué pide el backlog / el proyecto | Qué falta | Riesgo |
|---|---|---|---|---|
| Catálogo desde la BD | `GET /servicios/catalogo` lee `tipos_lavado` (`activo = true`, ordenado por `precio_base`) con el token del usuario. **Nada escrito en el código.** | Catálogo dinámico con descripción y precio | Confirmar que la tabla existe en la base compartida, sus columnas, su RLS y que tiene datos | **Alto: `tipos_lavado` no aparece en ninguna migración del repo** (`supabase/migrations/` ni `infra/migrations/`) ni en `docs/`. Solo existe su uso en el commit de Santiago. Puede existir en la BD compartida (creada fuera de migraciones) o no existir. **No lo he podido verificar sin tocar la base** (ver §6). |
| Precio en pesos colombianos | La tarjeta muestra `` `$${precio_base}` `` crudo (ej. `$25000`) | Precio en COP legible | Formato `$25.000` (COP, sin decimales) | Bajo. |
| Selección de vehículo | `GET /servicios/vehiculos`: busca `clientes.id` por `user_id`, luego `vehiculos.cliente_id`. Usa el token del usuario (RLS). | Elegir un vehículo registrado (HU03) | Reutilizar el `GET /vehiculos` que ya existe | **Duplica** el endpoint de HU03. Su interfaz `Vehiculo` declara `tipo_vehiculo` (no existe; en develop es `clase_vehiculo`) y la lectura va con el token del usuario mientras la migración HU03 define RLS por `user_id`, no por `cliente_id` (ver «deriva de esquema» abajo). |
| Solo ve sus vehículos | Filtra por el cliente de la sesión | Un cliente solo ve los suyos | Prueba que lo demuestre (`test:rls` / e2e) | Medio: el filtro es correcto pero no hay prueba; para un conductor/admin `.single()` falla y responde 500 en vez de 403. |
| Sesión y rol | Usa `@CurrentUser()` y `req.accessToken` (compatible con `JwtAuthGuard` actual). **No lee `user_metadata`.** `PoliticasGuard` y `RolesGuard` son globales, así que sí se aplican. | Solo rol cliente | Falta `@Roles('cliente')` en los endpoints | **Alto**: conductor y admin pueden llamar los tres endpoints. |
| Identidad / políticas HU32 | No contempla `identidadVerificada` | La exige la HU06, no la HU05 (el catálogo y la selección pueden verse sin verificar) | Nada para HU05; la HU06 deberá exigirla | Bajo — a documentar en el README. |
| `POST /servicios/solicitar` | **Es un stub**: devuelve «Servicio solicitado exitosamente» y repite los IDs. No guarda nada ni valida que el vehículo sea del cliente. `tipoLavadoId` se valida solo como string. | Fuera de alcance: crear la solicitud es HU06 | Retirarlo o reemplazarlo por un contrato de selección sin escritura | **Alto (engaña)**: la app muestra «¡Éxito!» sin haber creado nada. Además, es un endpoint de escritura que acepta IDs sin verificar propiedad. |
| Cliente no manda precio | El DTO solo recibe `vehiculoId` y `tipoLavadoId` | El cliente no puede enviar precios | Rechazar campos extra (`forbidNonWhitelisted`) y cubrirlo con prueba | Bajo, pero sin prueba. Confirmar si el `ValidationPipe` global ya usa `whitelist`/`forbidNonWhitelisted`. |
| Sin vehículos | `VehicleSelector` muestra «No tienes vehículos registrados.» | Llevar a registrar sin dejar atrapado | Botón hacia `/escanear-tarjeta` | **Medio**: hoy el cliente queda sin salida y el botón «Confirmar» solo queda deshabilitado. |
| Catálogo vacío / red caída | Red caída: pantalla de error con «Reintentar» (correcto). Catálogo vacío: lista en blanco, sin mensaje. | Estados de vacío y error | Mensaje de catálogo vacío | Bajo. |
| Cambios de esquema | Ninguno | — | — | Ninguno. |
| Pruebas | Ninguna (backend ni app) | Unitarias, e2e y RLS | Todas | Medio. |
| Secretos / datos personales | Revisado el diff: sin llaves, sin `console.log`. | — | — | Ninguno. |
| Estilo y arquitectura | Módulo con puertos (`ServiciosGateway`) y casos de uso: sigue Clean Architecture. Frontend por capas, usa `Boton`, `colores`, `radio` de `core/ui`. | Convención del repo | `as any` y `as Href` en `index.tsx`; archivos sin salto de línea final; comentario en mayúsculas en `_layout.tsx` | Bajo. |
| Documentación | Añade `docs/09-onboarding-tecnico.md` | — | — | **Medio**: el propio texto dice describir «una etapa anterior» (solo `auth` y `ocr`); está desactualizado respecto a HU01/HU32/HU03/HU04. Decisión pendiente (ver §6). |
| Expo Go | Todo es React Native puro + `expo-router`; no añade librerías nativas. Debe funcionar en Expo Go. Por leer el código (no se ejecutó): la pantalla carga, lista, selecciona y muestra errores bien; lo que no sirve es la «reserva» (stub) y la salida cuando no hay vehículos. | — | Prueba manual en celular tras la integración | Bajo. |

### Deriva de esquema (importante)
El código de develop ya usa `vehiculos.cliente_id` y una tabla `clientes` con `user_id` (`supabase-vehiculos.repositorio.ts`), pero la migración `20261003000000_hu03_vehiculos.sql` crea `vehiculos` solo con `user_id`, y ninguna migración crea `clientes` ni `cliente_id`. Es decir, **la base compartida tiene objetos que las migraciones del repo no describen** (lo mismo ocurre con `tipos_lavado` y con el trigger de precio que mencionas, que tampoco está en el repo). Antes de la Fase 3 necesito el esquema real de esas tablas y sus políticas RLS.

## 4. Opciones de integración

| Opción | Pros | Contras |
|---|---|---|
| **A. Merge de `origin/feature/HU-05-wash-cycle` en `feature/HU05-tipo-lavado`** (merge commit) | Su commit `987c174` queda en el historial con el mismo hash y autoría: es la prueba más sólida. Coherente con los PR-merge que usa el repo. Solo hay 2 conflictos, ambos sencillos. | Trae todo el commit, incluidos el stub, `docs/09` y `as any`; hay que corregirlos en commits posteriores. Añade un commit de merge. |
| **B. `git cherry-pick -x 987c174`** | Historia lineal; conserva autor (tú quedas como committer) y añade «(cherry picked from commit 987c174)». | Mismos conflictos y mismo contenido a corregir. El hash cambia, así que la trazabilidad depende del trailer. |
| **C. Reescribir (tomar solo ideas)** | Código limpio desde el inicio. | **Viola la decisión ya tomada**: perdería su commit y autoría. Descartada. |

## 5. Recomendación

**Opción A (merge)**, y después corregir con commits propios y pequeños:

1. Integración: merge, resolviendo `app.module.ts` (agregar `ServiciosModule` junto a los demás) y `(app)/index.tsx` (partir de develop y reinsertar solo el botón del cliente). Verificar compilación, 189 pruebas y arranque de la app. Commit separado si hace falta arreglar algo.
2. Ya en la spec (Fases 2–5), lo que haría sobre su base: `@Roles('cliente')` en el módulo; **usar `GET /vehiculos` existente y eliminar `GET /servicios/vehiculos`**; quitar el stub `POST /servicios/solicitar` y dejar el contrato de selección documentado para la HU06 (sin escribir en BD); formato COP; estados vacío/sin vehículos/error; pruebas unitarias, e2e y RLS.
3. Lo que **se conserva de Santiago**: el módulo `servicios` con su puerto y caso de uso del catálogo, `WashTypeCard`, `VehicleSelector`, la pantalla `reservar-lavado` y su navegación.

## 6. Decisiones y verificaciones que necesito de ti

1. **¿Existe `tipos_lavado` en la base compartida y con qué forma?** Para no tocar la base desde aquí, ejecútalo tú en el SQL Editor de Supabase (solo lectura) y pégame el resultado:
   ```sql
   select column_name, data_type, is_nullable from information_schema.columns
    where table_schema='public' and table_name in ('tipos_lavado','clientes','vehiculos') order by table_name, ordinal_position;
   select * from public.tipos_lavado;
   select tablename, policyname, cmd, roles, qual from pg_policies
    where schemaname='public' and tablename in ('tipos_lavado','vehiculos','clientes');
   select event_object_table, trigger_name, action_statement from information_schema.triggers where trigger_schema='public';
   ```
   Si `tipos_lavado` no existe, o existe sin RLS/datos, propondré en la Fase 3 una migración nueva en `supabase/migrations/` y **no se ejecutará sin tu aprobación**.
2. **Método de integración**: ¿apruebas la opción A (merge)? ¿O prefieres B (cherry-pick -x)?
3. **`docs/09-onboarding-tecnico.md`**: ¿lo dejamos tal cual como aporte de Santiago (aunque desactualizado), lo actualizamos en la tarea final de README, o lo omitimos en esta rama?
4. **Árbol sucio**: `.gitignore`, `.agents/` y `skills-lock.json` no son de esta HU. ¿Los dejo sin tocar (stash/ignorar) al crear la rama? Los dejaré sin tocar y fuera de los commits salvo que me digas otra cosa.
5. **Alcance de `POST /servicios/solicitar`**: propongo eliminarlo (la creación de la solicitud es HU06). ¿De acuerdo?
