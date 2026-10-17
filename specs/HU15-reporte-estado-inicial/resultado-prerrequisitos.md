# HU15 — T03 · Resultado de la consulta de prerrequisitos

Consulta de **solo lectura** [`consultas/01-prerrequisitos-hu15.sql`](consultas/01-prerrequisitos-hu15.sql), corrida por Sofía el 2026-10-16 en la base compartida. Sin datos personales (solo valores de catálogo, definiciones y conteos).

| Comprobación | Resultado | Lectura |
|---|---|---|
| `valores_tipo_inspeccion` | `[inicial, final]` | `hu15_crear_reporte` puede exigir `tipo = 'inicial'`. |
| `checks_estado_inspeccion` | Admiten `cerrada` | `hu15_crear_reporte` puede exigir `estado = 'cerrada'`. |
| `md5_anonimizar_cuenta` | `37b2d1cf778a4222445e05f3a69840a8` | **Igual** a la guardia de la migración D (`37b2d1cf…`): D puede ejecutarse (tarea T23). |
| `md5_cambiar_estado_servicio` | `61bc7d8169dbe53d675c8dc7a5ae5de6` | **Igual** a la guardia de la migración C: C puede ejecutarse (tarea T22). |
| Conteo de inspecciones | 1 inicial, cerrada | Es la de la prueba manual de HU13 (servicio en `inspeccion_inicial`); **no se toca**. |
| `tablas_del_reporte` | Ambas sin existir | La migración A todavía no se ejecutó. |

**Puerta de T03: cumplida.** El prerrequisito de D (md5 real de `anonimizar_cuenta`) queda resuelto: coincide con el archivo de HU33. Esto **no** autoriza ejecutar D antes de su turno: el orden sigue siendo A → B → backend desplegado → C → D (T13, T14, T20, T22, T23).
