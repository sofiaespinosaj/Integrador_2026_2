# HU09 · Diagnóstico (Fase 0)

> Solo lectura: no se cambió código ni la base. Fuente de la base: consulta `sql/00-consulta-diagnostico.sql`, resultado recibido el 2026-10-07.

## 1. Estado de la rama

- `develop` = `origin/develop` = `c8fc428` (PR #15 de la HU36 fusionado; la HU33 ya estaba).
- Rama `feature/HU09-transicion-estados` creada desde `c8fc428` y subida. **Commit de partida: `c8fc428`.**
- Sin trabajo previo de máquina de estados, historial, Realtime ni HU08/15/22 en ninguna rama remota. Las 5 confirmaciones de `origin/main` por delante son reverts de la HU32.

## 2. Línea base medida en `develop` (c8fc428)

| Medida | Valor |
|---|---|
| tsc de la app | 0 errores |
| Pruebas de la app | **648** de 648 (44 archivos) |
| Pruebas del backend | **691** de 691 (45 archivos) |
| `expo lint` | 3 errores y 7 advertencias (igual que el previo) |
| Lint del backend | 3 advertencias |
| e2e del backend | no corrido (1 fallo previo conocido por el 429) |
| `test:rls`, `test:hu28`, `test:hu33` | **no corridos**: escriben en la base compartida |

## 3. Dos supuestos del prompt que la base desmiente

1. **El trigger ya no duplica.** `registrar_cambio_estado` hace `if tg_op = 'INSERT' or new.estado is distinct from old.estado`. Un `UPDATE` con el mismo estado **no** inserta fila. Se mide: **0 filas duplicadas consecutivas**. **No hace falta corregir el trigger.**
2. **El historial no tiene huecos hoy.** 22 filas (12 `solicitado`, 10 `cancelado`); 0 servicios sin historial, 0 sin fila inicial y 0 con estado actual distinto del último historial. **No hay relleno que proponer.**

Confirmado: `created_at` es `timestamptz` con default `now()` (hora del servidor) en `historial_estados` y `servicios`. El enum tiene 12 valores y su orden coincide con el de la app, así que los **10 hitos son los 10 estados operativos**, con `servicio_finalizado` y `cancelado` fuera de la secuencia. La migración 2 de la HU33 **sí está ejecutada**: `historial_estados` solo conserva la FK a `servicios` (`ON DELETE CASCADE`).

## 4. Mapa de quién cambia `servicios.estado` hoy

| # | Ruta | Rol | Estados que permite | Comentario |
|---|---|---|---|---|
| 1 | Backend `cancelar()` ([supabase-servicios.repositorio.ts:278](../../backend/src/servicios/infrastructure/supabase-servicios.repositorio.ts#L278)), `POST /servicios/:id/cancelar` | cliente, llave de servicio | solo `solicitado` | Atómica: `UPDATE … WHERE estado = 'solicitado'`. Idempotente. Historial con `cambiado_por` nulo y el actor en `cancelado_por`. |
| 2 | RPC `cancelar_servicio(uuid)`, ejecutable por `authenticated` | cliente dueño o admin | `solicitado`, `conductor_asignado`, `en_camino_recogida` | Esquiva el backend y el plazo de 2 h (riesgo ya anotado en la HU06 para la HU29). El historial queda con `auth.uid()`. |
| 3 | **`UPDATE` directo por la API de Supabase** con la política `conductor_acepta_y_actualiza` | conductor | **cualquier estado menos `cancelado`** | **Salto de la matriz.** `proteger_campos_servicio` solo bloquea precio, cliente, vehículo, tipo de lavado, cobro y `estado = 'cancelado'`. Un conductor puede poner su servicio en `servicio_finalizado` o saltar hitos. Con `with_check` solo exige `conductor_id = mi_conductor_id()`, y también puede tomar servicios `solicitado` sin conductor. |
| 4 | `UPDATE` directo con la política `admin_todo` (ALL) | admin | cualquiera | Sin motivo ni registro del actor. |
| 5 | Scripts de prueba (`probar-rls-hu06.mjs`, `probar-flujo-hu33.mjs`) con la llave de servicio | prueba | cualquiera | Solo en pruebas; escriben en la base compartida. |

No existe ningún endpoint ni caso de uso de «avanzar estado». **Hoy nadie avanza el servicio por el backend**: los estados intermedios solo se alcanzarían por las rutas 3 y 4, sin validación.

Otros hallazgos del código:

- `ServiciosController` tiene `@Roles('cliente')` en toda la clase, así que un admin no puede usar `/servicios`. No existe endpoint de trazabilidad.
- Backend y base **no coinciden en cancelar**: el backend cancela solo desde `solicitado` y la base desde 3 estados. La matriz debe reflejar la base (tu decisión 3: no ampliar la HU29), pero hoy el backend es más estricto.

## 5. Historial: calidad y seguridad

- **Actor sin registrar:** las 22 filas tienen `cambiado_por` nulo (el backend usa la llave de servicio, donde `auth.uid()` es nulo). Hoy el historial **no dice quién** cambió nada. La tabla **no tiene** columnas de rol ni de motivo.
- **No es inmutable:** `authenticated` tiene `INSERT`, `UPDATE` y `DELETE` sobre `historial_estados`, y la política `admin_todo` es `ALL`. **Un admin puede reescribir el historial desde la API.** Los participantes solo tienen `SELECT`. El trigger es `SECURITY DEFINER`, así que quitar esos permisos no lo afecta.
- **Orden:** no hay empates de `created_at` hoy. Pero `id` es `gen_random_uuid()` (no cronológico), así que «desempate por id» es estable, no cronológico. **Recomiendo desempatar por el orden del enum `estado`** (el flujo es lineal), y por `id` solo como último recurso.
- **Lectura:** `participantes_ven_historial` (SELECT por `es_participante`) y `admin_todo`. El cliente ve solo lo suyo y el admin todo. Está bien.

## 6. Realtime

- La publicación `supabase_realtime` existe con `servicios`, `mensajes` y `ubicaciones_conductor`. **`historial_estados` no está publicada**. `REPLICA IDENTITY` es `default` en ambas.
- **`servicios` ya está publicada: no hace falta migración para recibir cambios de estado.** Un evento `UPDATE` trae la fila nueva completa (dirección y coordenadas incluidas); por eso el evento solo debe disparar una relectura, nunca usarse como dato.
- **La app no tiene sesión en `supabase-js`** ([supabase.ts](../../frontend/src/core/lib/supabase.ts): `persistSession: false`, los tokens están en SecureStore y todo va por la API). Para que Realtime respete RLS hay que darle el JWT del usuario con `realtime.setAuth(token)` y renovarlo cuando la app refresca la sesión. Es un punto de enganche nuevo en `client.ts`/`AuthContext`.
- `supabase-js` ya está en la app (`^2.117.2`): no hace falta ninguna dependencia nueva. No hay ninguna suscripción Realtime hoy.
- El detalle y la tarjeta de Home leen el servicio por API (`useFocusEffect` + recarga), no por Realtime. Hoy no se actualizan solos.

## 7. Administrador

No hay panel (HU26). Existen `GET /admin/ping`, solicitudes de cuenta de admin (HU33) y un botón en `(app)/index.tsx` condicionado a `role === 'admin'`. El rol vive en dos sitios: `app_metadata.role` (API) y la tabla `administradores` (`es_admin()`, RLS), y deben coincidir (HU01 D-15).

## 8. Qué se reutiliza

- Matriz base: `NOMBRES_ESTADO` y `esEstadoActivo` ([estados.ts](../../frontend/src/features/servicios/domain/estados.ts), **la ruta real; el prompt decía `domain/estados.ts`**), `SECUENCIA_ACTIVA` y `progresoServicio` ([progreso.ts](../../frontend/src/features/home/domain/progreso.ts)), `ESTADOS_NO_ACTIVOS` del backend.
- Patrón de casos de uso con puertos del módulo `servicios`, `@Roles`, el reloj inyectable y el UPDATE atómico de `cancelar()`.
- Para los scripts con base: el patrón de cuentas desechables de `probar-flujo-hu33.mjs`.

## 9. Discrepancias

| Fuente | Dice | Realidad |
|---|---|---|
| Prompt | trigger inserta aunque el estado no cambie | ya tiene el `is distinct from` |
| Prompt | `domain/estados.ts` | `features/servicios/domain/estados.ts` |
| Backlog (HU09) | «10 estados operativos» | coincide con el enum (12 menos 2 terminales) |
| Backend vs base | cancelar | backend: 1 estado; base: 3 |
| BPMN `lavado.pdf` | — | **No está en el repositorio**; no pude contrastarlo. Si lo quieres comparado, pásame el PDF. |

## 10. Riesgos

1. **Las rutas 3 y 4 hacen inútil el motor** si no se cierran. Cerrarlas toca una función compartida (`proteger_campos_servicio`) y afecta a la **HU08** (aceptar servicio hoy sería un `UPDATE` directo de conductor) y a **HU15/HU22**.
2. La RPC `cancelar_servicio` es otra puerta de cancelación. Si pasa a ser una llamada del motor, se toca la HU29.
3. Realtime sobre `servicios` expone en el evento datos que la pantalla no debe usar (dirección); la app los ignora.
4. El JWT en Realtime caduca: sin `setAuth` renovado el canal deja de recibir en silencio.
5. Un cambio en `registrar_cambio_estado` o `servicios_proteger` afecta a HU06, HU28 y HU33 (`anonimizar_cuenta` no cambia `estado`; ya probado en S8).

## 11. Preguntas abiertas, con mi recomendación

**P1 · Dónde vive el motor (decisión 2).** Recomiendo **función SQL única `cambiar_estado_servicio(...)` (SECURITY DEFINER, solo `service_role`) invocada por un caso de uso del backend**. La base garantiza lo que no se puede esquivar (atomicidad `UPDATE … WHERE estado = $esperado`, matriz, registro del actor y del motivo en la misma transacción); el backend valida rol y expone el endpoint. Costo: una migración nueva y la función enchufable a HU15/HU22. La alternativa «solo backend» es más simple, pero **deja abiertas las rutas 3 y 4**.

**P2 · Cerrar las rutas 3 y 4.** Recomiendo un cambio mínimo y compatible: que `proteger_campos_servicio` rechace **cualquier cambio de `estado`** hecho por un usuario de la app (`es_usuario_app()`), incluido el admin, **salvo que lo haga el motor** (marca local de transacción). `cancelar_servicio` no se rompe: al ser `SECURITY DEFINER`, `current_user` no es `authenticated`. **Esto se avisa al equipo (HU08 deberá pasar por el motor).** ¿Lo apruebas, o prefieres solo documentar el riesgo en la HU09?

**P3 · Matriz (decisión 3).** Lineal de un paso. Cancelar solo desde `solicitado`, `conductor_asignado` y `en_camino_recogida` (igual que la base). El admin puede hacer **correcciones puntuales (retroceso o salto) solo con motivo obligatorio**, registradas. Ganchos de precondición para HU15 («En camino al lavadero») y HU22 («Servicio finalizado»). ¿Admites que el admin retroceda, o solo avance y cancele?

**P4 · Quién avanza (rol).** Conductor asignado al servicio avanza un paso; admin con motivo; cliente solo cancela. Como la HU08 no existe, **¿quién asigna el conductor (`solicitado` → `conductor_asignado`) mientras tanto?** Propongo que sea una transición del motor permitida a admin, y que la HU08 la use después.

**P5 · Tiempo real (decisión 6).** Recomiendo **(c)**: suscripción a `servicios` filtrada por `id` (ya está publicada: **sin migración**), el evento solo dispara la relectura del endpoint de trazabilidad, más relectura al volver a primer plano y **polling de respaldo cada ~15 s si el canal se cae**. Publicar `historial_estados` evitaría mandar la fila del servicio, pero exige una migración con puerta; no la recomiendo. Requiere `setAuth` con el JWT de la sesión.

**P6 · Inmutabilidad (decisión 5).** Recomiendo una migración que **quite `INSERT`, `UPDATE` y `DELETE` de `authenticated` y `anon` sobre `historial_estados`** y deje `admin_todo` solo como `SELECT`. Es compatible hacia atrás: el trigger es `SECURITY DEFINER`. Y que el historial guarde **actor, rol y motivo** con tres columnas nuevas **nulables** (aviso al equipo).

**P7 · Admin (decisión 7).** No hay panel. Entrego un endpoint `GET /admin/servicios/:id/trazabilidad` protegido por `@Roles('admin')`, **sin pantalla**. ¿Estás de acuerdo en no hacer pantalla de admin?

**P8 · Entregas (decisión 12).** Recomiendo el corte propuesto: (1) motor + matriz + historial, con migraciones; (2) lectura por rol + línea de tiempo del cliente; (3) tiempo real + respaldo + endpoint de admin.

**P9 · BPMN.** ¿Quieres que contraste la matriz con `lavado.pdf`? No está en el repo.
