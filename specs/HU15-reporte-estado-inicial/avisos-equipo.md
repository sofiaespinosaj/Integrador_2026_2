# HU15 — Avisos al equipo (T02)

Textos listos para enviar. **Los envía Sofía** antes de cada paso (no los envío yo). Cada uno dice qué cambia, qué no, qué debe vigilar el responsable y cómo se revierte.

## Objetos compartidos y archivos de otras HU que HU15 toca

| Objeto / archivo | HU | Cambio | Aviso | Entrega |
|---|---|---|---|---|
| `cambiar_estado_servicio` (migración C) | HU09 | Un bloque nuevo (8 líneas añadidas), solo rol `conductor` | 2 | 1 |
| `backend/src/servicios/servicios.module.ts`, `infrastructure/supabase-motor-estados.gateway.ts` (+ spec), `domain/mensajes-transicion.ts` | HU09 | Registrar la precondición, traducir `ES424`, un mensaje | 4 | 1 |
| `anonimizar_cuenta` (migración D) | HU33 | 4 `UPDATE` de comentarios (14 líneas añadidas) | 3 | 1 |
| `backend/src/app.module.ts` | — | Importar `ReportesInicialModule` | 4 | 1 |
| `backend/.env.example` | — | Variables nuevas **sin valores** (`DANOS_*`) | 4 | 2 |
| `frontend/src/app/inspeccion/[servicioId].tsx` | HU13 | Pedir el reporte tras cerrar | 5 | 3 |
| `frontend/src/features/conductor/domain/accionesTarjeta.ts`, `presentation/ModuloServiciosAsignados.tsx` | HU13 / HU25 | Estado del reporte y botón «Llevar al lavadero» | 5 | 3–4 |
| `frontend/src/features/conductor/presentation/PanelConductor.tsx` | HU25 | Banner de avisos al conductor (**ya está en conflicto con `develop`**) | 5 | 3 |
| `frontend/src/app/(app)/servicios/[id]/index.tsx` y el inicio | HU06 / HU36 | Banner del reporte pendiente | 5 | 4 |

**No se tocan:** `cuenta.controller.ts`, `ThrottlerModule`, `legal/`, `develop`, las columnas de IA de `inspecciones`, la matriz `transiciones_estado`, ningún archivo de backend de HU13.

## Aviso 1 · Migraciones A y B (tablas y funciones nuevas)

> **Asunto:** HU15 — dos tablas y 14 funciones nuevas en la base compartida.
>
> HU15 (reporte de estado inicial) agrega las tablas `reportes_estado_inicial` y `reporte_hallazgos` y 14 funciones `hu15_*` (7 del backend y 7 de trigger). **No modifica ningún objeto existente.** Las tablas no tienen acceso para la app: solo el backend con la llave de servicio. Si alguien crea objetos que referencien `inspecciones`, `inspeccion_fotos` o `servicios`, el borrado de un servicio sigue funcionando en cascada (probado). Cada migración tiene su verificación y su reversa. Se ejecutan en horario de baja carga; la verificación y la prueba ejecutable (en `BEGIN … ROLLBACK`) se corren justo después.

## Aviso 2 · Migración C (HU09)

> **Asunto:** HU15 — candado en `cambiar_estado_servicio` (responsable de HU09).
>
> A partir de la migración C, el **rol `conductor`** no puede pasar un servicio a `en_camino_lavadero` sin un reporte de estado inicial **aceptado** por el cliente (error `ES424`, hint `reporte_no_aceptado`; el backend lo muestra como 409 en español). **El admin conserva su transición con motivo** (≥ 10 caracteres) y la matriz `transiciones_estado` no cambia. El cuerpo de la función es idéntico salvo **8 líneas añadidas** (diff literal en `specs/HU15-reporte-estado-inicial/sql/comprobar_md5.py`; guarda de md5 `61bc7d81…`, que ya coincide con la base). Si HU08 o HU22 usan esa transición como conductor, deben tenerlo en cuenta. Reversa: `C-reversa.sql`. Se ejecuta **de última**, con el backend de HU15 ya desplegado.

## Aviso 3 · Migración D (HU33)

> **Asunto:** HU15 — cuatro `UPDATE` más en `anonimizar_cuenta` (responsable de HU33).
>
> `anonimizar_cuenta` gana cuatro `UPDATE` que ponen en NULL los comentarios libres del reporte inicial (de conductor y de cliente; al anonimizar a un conductor se borran también sus comentarios sobre hallazgos de IA, que no llevan autor, pero nunca el texto de origen «cliente»). El reporte y los hallazgos se conservan sin vínculo a la identidad; los `uuid` de autor quedan como identificadores huérfanos (decisión aceptada). El cuerpo es idéntico salvo **14 líneas añadidas** (guarda de md5 `37b2d1cf…`, que ya coincide con la base). `npm run test:hu33` debe seguir en 107/107. Reversa: `D-reversa.sql`.

## Aviso 4 · Archivos de backend de HU09 y `app.module.ts`

> **Asunto:** HU15 — cambios mínimos en el módulo de servicios.
>
> HU15 toca `servicios.module.ts` (registra una precondición en `PRECONDICIONES_TRANSICION`, el gancho que HU09 dejó para esto), `supabase-motor-estados.gateway.ts` (traduce `ES424`) y `mensajes-transicion.ts` (un mensaje), más `app.module.ts` (importa `ReportesInicialModule`). Sin tocar las pruebas existentes de HU09.

## Aviso 5 · Archivos de la app de otras HU

> **Asunto:** HU15 — cambios mínimos en pantallas de otras HU.
>
> HU15 toca `inspeccion/[servicioId].tsx` (HU13: pedir el reporte tras cerrar), `accionesTarjeta.ts` y `ModuloServiciosAsignados.tsx` (estado del reporte y botón «Llevar al lavadero»), `PanelConductor.tsx` (HU25: banner de avisos; **este archivo ya está en conflicto con `develop`**), y el detalle del servicio y el inicio (HU06/HU36: banner del reporte pendiente). Cambios mínimos y listados en cada commit.
