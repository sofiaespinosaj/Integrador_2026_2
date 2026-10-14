# HU29 · Revisión final

Rama `feature/HU29-cancelacion-cobro` · base `develop` `ff2b1d4`. Qué falta y quién lo decide: [`pendientes.md`](pendientes.md). Cómo funciona: [`README.md`](README.md).

## 1. Veredicto

> **HU29 cerrada con dependencia de negocio bloqueante (la tarifa de desplazamiento).**
> El código, las migraciones 1 y 2 y el backend están hechos, desplegados y verificados. **No está lista para producción** hasta que (1) se defina la tarifa, (2) se apruebe el texto de la política, (3) se ejecute la migración 3 y (4) el control `C1` dé `salida_lista = true`. Mientras tanto no se cobra a nadie: la HU solo **calcula y registra** el cobro (el pago real es la HU21).

---

## 2. Criterios del backlog

| Criterio | Resultado | Evidencia |
|---|---|---|
| Con ≥ 2 h de anticipación no se cobra; con < 2 h sí | ✅ **con una precisión:** se cobra solo si hay conductor asignado (regla de la política HU28; el backlog no lo decía). Sin conductor nunca se cobra. | `M2-prueba-bordes` (26 escenarios, 119:59 cobra; 120:00 y 120:01 no); `test:hu29 --e1` 40/40; prueba manual de Sofía |
| Antes de confirmar se muestra el tiempo restante y el valor | 🟡 Tiempo restante y costo se muestran. **El valor sale «valor por definir» porque la tarifa no está definida.** | Hoja `HojaCancelacion`; `cancelacion.test.ts`; prueba manual de Sofía |
| Pasa a «Cancelado» con fecha y hora | ✅ `cancelado_at`, `cancelado_por` y fila en `historial_estados` (rol `cliente`, motivo con código) | `M2-prueba-bordes` C02 a C08; `test:hu29 --e1` |
| Se notifica al conductor y queda liberado | 🟡 **Notificar:** se registra el evento (puerto `NotificadorCancelacion`) y el panel se entera en tiempo real (102 ms en la prueba). **No hay push** (HU23). **Liberado:** el servicio cancelado deja de ser su servicio activo y el conductor sigue disponible; no hay nada más que escribir. | `test:hu29 --conductor` 14/14 |
| El cobro se procesa por la pasarela (HU21) | ❌ **Fuera de alcance, como se acordó:** solo se calcula y se registra `monto_cobro_desplazamiento`. No se crean filas en `pagos`. | `test:hu29 --e1` («NO crea filas en pagos») |

---

## 3. Requisitos (`requirements.md`), agrupados

✅ cumplido y probado · 🟡 cumplido con una condición pendiente · ❌ no aplica o fuera de alcance. Agrupados por bloque; la evidencia es la de la sección 4.

| Requisitos | Tema | Estado | Nota |
|---|---|---|---|
| RF-01 a RF-07 | Regla de cobro en la base, bordes, umbral único | ✅ | M2 + bordes en SQL |
| RF-08, RF-09 | Estados cancelables; `puedeCancelar` solo por estado | ✅ | |
| RF-10 a RF-14 | Cotización de solo lectura | ✅ | |
| RF-15 a RF-19 | Confirmación, 409 por cambio, respuesta con `cancelacion` | ✅ | El 409 por cambio de **monto** se prueba por SQL (C06 y C07): el script no puede escribir en `parametros_cancelacion` |
| RF-20 a RF-24 | Registro (fecha, actor, cobro, monto, historial) | ✅ | |
| RF-25 a RF-28 | Idempotencia, concurrencia, puerta única | ✅ | Doble toque y carrera cancelar/avanzar en `--e1`. La puerta única queda **completa solo con M3** |
| RF-30 a RF-34 | Conductor: notificación y liberación | 🟡 | Evento registrado + Realtime; sin push (HU23) |
| RF-35, RF-36 | Panel y GPS del conductor; aviso al equipo | 🟡 | Probado con `--conductor`; falta confirmar el aviso 4 |
| RF-40 a RF-47 | Hoja de confirmación | 🟡 | Probada por código, contrato de fuente y a mano (parcial); falta T24 completo |
| RF-48, RF-49 | Texto de la política en la app | 🟡 | La redacción nueva espera aprobación de negocio |
| RF-50 a RF-52 | Solo calcular y registrar; sin pagos | ✅ | |
| RF-60 a RF-64 | Seguridad: guards, 404 uniforme, monto protegido | 🟡 | ✅ salvo que la RPC vieja sigue abierta hasta M3 |
| RF-70 a RF-74 | Mensajes, HU33, política | 🟡 | RF-74: `[TARIFA DE DESPLAZAMIENTO]` sin completar en `legal/` (no se tocó) |
| RF-80 | Configuración (umbral y tarifa) | ✅ | |
| RF-81 | Control de salida a producción | 🟡 | Consulta `C1` lista; **falta su JSON** (sección 5) |
| RF-82 | README con dependencias y honestidad sobre «notificar» | ✅ | |
| RNF-01 a RNF-11 | No funcionales (reloj de la base, accesibilidad, compatibilidad, entregas, etc.) | ✅ | Accesibilidad y texto grande: falta confirmar en el teléfono (T24) |

---

## 4. Pruebas y resultados

| Prueba | Resultado | Quién / cuándo |
|---|---|---|
| `M1-verificar.sql` | `todo_ok = true` (21 comprobaciones) | Sofía, 2026-10-10 |
| `M2-verificar.sql` | `todo_ok = true` (13 comprobaciones; md5 sin CR: `cancelacion_evaluar` 93836046…, `cancelar_servicio_cliente` da330e6a…, `cotizar_cancelacion_servicio` b2e65af7…) | Sofía, 2026-10-10 |
| `M2-prueba-bordes.sql` | `todo_ok = true`, 26 escenarios (B01–B14, C01–C12), `pagos_sin_cambio = true` | Sofía, 2026-10-10 |
| `test:hu29 --prueba-en-seco` | 26/26, luego 27/27 | Sofía |
| `test:hu29 --e1` | **40/40**, limpieza en 0 | Sofía |
| `test:hu29 --conductor` | **14/14**, limpieza en 0 | Sofía |
| Prueba manual en Expo Go | Cuatro casos de cobro ✅ (hora vencida con conductor cobra; sin conductor no cobra, ni con < 2 h; > 2 h no cobra; < 1 h con conductor cobra). **Faltan** el borde con la hoja abierta, el doble toque, sin conexión, texto grande, ~320 dp, el panel en vivo y el cliente con documentos pendientes. | Sofía (parcial) |
| `M3-verificar.sql` y `test:hu29 --despues-de-m3` | ⏳ **Sin ejecutar** (M3 pendiente) | Sofía |

---

## 5. Control de salida a producción (`consultas/C1-control-salida-produccion.sql`)

⏳ **Pendiente: Sofía ejecuta el archivo y pega el JSON aquí.**

```json
(pegar aquí el resultado de C1)
```

`salida_lista = true` exige tarifa definida, `cobros_sin_monto = 0` y la RPC vieja cerrada. **Hoy se espera `false`** (tarifa sin definir y M3 sin ejecutar): por eso la HU se declara «cerrada con dependencia bloqueante», no «lista para producción».

---

## 6. Avisos al equipo (`avisos-equipo.md`)

Marca cada uno cuando se envíe.

| # | Aviso | Cuándo | Enviado |
|---|---|---|---|
| 1 | Migración 1 | antes de M1 | ☐ (M1 ya ejecutada: confirmar) |
| 2 | Migración 2 | antes de M2 | ☐ (M2 ya ejecutada: confirmar) |
| 3 | Migración 3 | antes de M3 | ☐ |
| 4 | Cambio en HU11/HU25 | antes de fusionar | ☐ |
| 5 | HU06/HU32 | antes de desplegar | ☐ (backend ya desplegado: confirmar) |
| 6 | Mensajes de HU33 | antes de desplegar | ☐ (backend ya desplegado: confirmar) |
| 7 | Errores de lint ajenos | cuando quieras | ☐ |

---

## 7. Medición final (T29, 2026-10-10)

Medida en un contenedor con Node 22.22.0 y npm 10, con dependencias instaladas con `--legacy-peer-deps`.

| Medición | Resultado | Línea base (`develop`) |
|---|---|---|
| Backend `vitest` | **1990/1990** | 1836 |
| Backend `test:e2e` | **383/384**: solo falla el 429 conocido del registro (`auth.e2e-spec.ts`), que no se tocó | 383/384 |
| Backend `tsc` | 0 errores | 0 |
| Backend `oxlint` | 0 errores, 3 advertencias (las previas) | 3 |
| App `vitest` | **943/943** | 829 |
| App `tsc` | 0 errores | 0 |
| App `expo lint` | 5 errores, 9 advertencias en este contenedor | 7 y 9 |
| `expo export --platform android` | sin errores (bundle de 4,8 MB) | — |

El `expo lint` más bajo **no es una mejora medida**: aquí `react-native-webview` sí se resuelve y un aviso de memoización desapareció al cambiar las dependencias de `usePanelConductor`. Ningún archivo nuevo de la HU29 agrega errores ni advertencias.

**Higiene del cambio** (`git diff origin/develop...HEAD`):
- ✅ **Sin llaves ni credenciales** en las líneas agregadas (búsqueda de JWT, `sk_`, `sb_secret_` y asignaciones de contraseña).
- ✅ **`legal/` sin cambios.**
- ✅ **Sin dependencias nuevas:** el único cambio en `package.json` es el script `test:hu29` en `backend/package.json`.
- ✅ **Migraciones:** solo M1 y M2 en `supabase/migrations/` (ambas con aviso y ya ejecutadas). M3 está en `specs/…/sql/pendientes/`, sin ejecutar.

---

## 8. Descripción sugerida del PR (no se abre; la abre Sofía contra `develop`)

**Título:** `feat(servicios): cancelación del cliente con cotización y cobro de desplazamiento (HU29)`

**Resumen**
- El cliente puede cancelar en `solicitado`, `conductor_asignado` y `en_camino_recogida`. Antes de confirmar ve el tiempo restante y el costo en una hoja de confirmación.
- Hay cobro de desplazamiento solo si hay conductor asignado y faltan menos de 2 horas (umbral en `parametros_cancelacion`). La regla vive en una sola función de la base, con la hora del servidor.
- Si el costo cambia entre cotizar y confirmar, el backend responde 409 `CANCELACION_CAMBIO` con la cotización nueva y no cancela.
- Se **calcula y registra** el cobro (`monto_cobro_desplazamiento`); **no se cobra** (pasarela = HU21). **La tarifa sigue sin definir** (`NULL`): la app dice «valor por definir».
- El panel del conductor se entera de la cancelación en tiempo real y el GPS deja de ligarse al servicio cancelado.

**Cambios con efecto en otros equipos**
- Cotizar y cancelar ya no se bloquean por políticas pendientes ni por el plazo de 2 h (HU06/HU32).
- Dos mensajes de HU33 cambian; nuevo texto de `SERVICIO_EN_CURSO` para conductores.
- `cancelar_servicio_cliente` también fija las variables `motor.*` (HU09).
- Cambios pequeños en el panel y el GPS del conductor (HU11/HU25).

**Base de datos:** M1 y M2 ya ejecutadas y verificadas. **M3** (cierra la RPC vieja `cancelar_servicio`) se ejecuta de última, después del despliegue.

**Pruebas:** backend 1990/1990 (e2e 383/384, solo el 429 conocido), app 943/943, `tsc` 0 errores, `M1`/`M2`/bordes en `todo_ok`, `test:hu29 --e1` 40/40 y `--conductor` 14/14.

**Pendiente antes de producción:** tarifa de desplazamiento, aprobación del texto de la política, M3 y `C1` con `salida_lista = true`. Detalle en `specs/HU29-cancelacion-cobro/pendientes.md`.
