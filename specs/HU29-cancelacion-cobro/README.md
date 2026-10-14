# HU29 · Cancelación del servicio por el cliente y cobro de desplazamiento

Qué hace, cómo se cambia y cómo se engancha con las otras historias. Los detalles de diseño están en `design.md`; los requisitos, en `requirements.md`; **lo que falta decidir o hacer, en [`pendientes.md`](pendientes.md)**; el resultado de cada criterio, en [`revision-final.md`](revision-final.md).

> **Estado:** el código, el backend y las migraciones 1 y 2 están hechos y verificados. **No se cobra nada todavía**: la HU solo **calcula y registra** el cobro. La tarifa sigue sin definir y la pasarela es la HU21.

---

## 1. Qué cambió

| Capa | Cambio |
|---|---|
| **Base de datos** (`supabase/migrations/`) | **M1** `…000000_hu29_a_parametros_y_monto.sql`: tabla `parametros_cancelacion` (una fila: umbral y tarifa), columna `servicios.monto_cobro_desplazamiento` y un trigger que impide escribirla por la API. **M2** `…000100_hu29_b_cancelacion.sql`: las funciones `cancelacion_evaluar` (la regla, interna), `cotizar_cancelacion_servicio` (solo lectura) y `cancelar_servicio_cliente` (regla + cancelación atómica + registro). **M3** (`sql/pendientes/M3-cerrar-rpc-vieja.sql`, **sin ejecutar**): quita `EXECUTE` a `authenticated` sobre la RPC vieja `cancelar_servicio(uuid)`. |
| **Backend** (`backend/src/servicios/`) | `GET /servicios/:id/cancelacion` (cotizar) y `POST /servicios/:id/cancelar` (confirmar), en un controlador nuevo `CancelacionServicioController` (solo cliente). `acciones.puedeCancelar` depende **solo del estado**. Se agregan los códigos 409 `CANCELACION_CAMBIO` y `SERVICIO_YA_AVANZO`. |
| **App** (`frontend/src/features/servicios/`) | La alerta «¿Seguro que quieres cancelar?» se reemplazó por una **hoja de confirmación** (`HojaCancelacion`) con el tiempo que falta y el costo. El panel del conductor se entera de la cancelación en tiempo real y deja de ligar el GPS al servicio cancelado. |
| **HU33** (`backend/src/cuenta/`) | Reescribe `SERVICIOS_SOLICITADOS` y `SERVICIO_EN_CURSO` (ahora se puede cancelar) y da un texto de `SERVICIO_EN_CURSO` aparte para el conductor. |

---

## 2. La regla

`faltan` = hora de recogida − hora **de la base** (nunca la del teléfono ni la del backend), con precisión de segundos. Umbral = `parametros_cancelacion.umbral_minutos` (hoy **120**).

**Hay cobro ⇔ hay conductor asignado y `faltan` < umbral.** Exactamente 120:00 **no** cobra; 119:59 sí.

| Estado | Conductor | `faltan ≥ 120:00` | `0 < faltan < 120:00` | Hora vencida |
|---|---|---|---|---|
| `solicitado` | no | cancela, sin cobro | cancela, sin cobro | cancela, sin cobro |
| `conductor_asignado` | sí | cancela, sin cobro | cancela, **con cobro** | cancela, **con cobro** |
| `en_camino_recogida` | sí | cancela, sin cobro | cancela, **con cobro** | cancela, **con cobro** |
| `inspeccion_inicial` en adelante | — | 409 `SERVICIO_YA_AVANZO` | 409 | 409 |
| `cancelado` | — | 200 idempotente | 200 | 200 |

Bordes (probados en SQL, `M2-prueba-bordes.sql`): **120:01** y **120:00** → sin cobro; **119:59** → con cobro.

### Cotizar y confirmar
1. La app abre la hoja, que llama a `GET /servicios/:id/cancelacion` y muestra «Faltan 3 h 20 min…», el costo y, con conductor y sin cobro, «Sin costo hasta las 3:45 p. m.».
2. Al confirmar, la app envía **solo lo que el cliente vio**: `POST /servicios/:id/cancelar` con `{ cotizacion: { aplicaCobro, monto } }`. El cliente nunca fija el cobro.
3. Si entre cotizar y confirmar **cambió** el cobro o el monto (por ejemplo, cruzó las 2 h), el backend responde **409 `CANCELACION_CAMBIO`** con la cotización nueva y **no cancela**; la hoja la muestra con un aviso y pide confirmar de nuevo.
4. Sin cuerpo, solo cancela si no hay cobro; si lo habría, responde el mismo 409.
5. Cancelar dos veces es seguro: la segunda devuelve lo guardado (200) sin duplicar el historial.

La respuesta de `POST …/cancelar` agrega `cancelacion: { aplicoCobro, monto }`; la lista y el detalle no cambian.

---

## 3. De dónde sale el monto y cómo cambiarlo

- El monto sale de **`parametros_cancelacion.tarifa_desplazamiento`** al momento de cancelar y se guarda en `servicios.monto_cobro_desplazamiento` (un cambio posterior de tarifa **no** altera lo ya cobrado).
- **`NULL` = tarifa sin definir.** Hoy es `NULL`: la cancelación con cobro queda registrada con `cobro_desplazamiento = true` y `monto = NULL`, y la app dice «Se cobrará una tarifa de desplazamiento (valor por definir)». Nunca muestra un número inventado.
- Para fijar la tarifa o cambiar el umbral (lo hace Sofía en el editor SQL de Supabase, con permiso de `postgres`; el script de pruebas nunca escribe aquí):

```sql
update public.parametros_cancelacion set tarifa_desplazamiento = <valor mayor que 0>, updated_at = now();
update public.parametros_cancelacion set umbral_minutos = <valor mayor que 0>, updated_at = now();
```

- Tarifa `0` y umbral `0` se rechazan por restricción. Solo hay una fila.
- **Cuidado al cambiar el umbral:** «2 horas» está **escrito** en `TEXTO_CANCELACION` (app) y en la política legal. Cambiar el umbral en la base no actualiza esos textos. Ver `pendientes.md` (d).

---

## 4. Cómo se engancha con las otras historias

| Historia | Qué debe saber |
|---|---|
| **HU21 (pago)** | El pago se genera **desde `servicios.monto_cobro_desplazamiento`** (con `cobro_desplazamiento = true`). La HU29 **no crea filas en `pagos`** (se prueba en `test:hu29`). Antes de generar cobros, revisar los `cobros_sin_monto` (cobros registrados con tarifa sin definir): `consultas/C1-control-salida-produccion.sql`. |
| **Notificación al conductor (HU23)** | El puerto `NotificadorCancelacion` (`backend/src/servicios/application/notificador-cancelacion.ts`) hoy solo **registra el evento** (`servicioId`, `conductorId`; sin dirección ni datos personales). **No hay push.** «Notificar al conductor» se cumple con ese evento registrado más la señal en tiempo real del panel. Cuando exista HU23, se cambia la implementación (`NotificadorCancelacionRegistro`) sin tocar el caso de uso. |
| **HU09 (transiciones)** | `cancelar_servicio_cliente` **también fija** las variables de transacción `motor.*` (`motor.servicio`, `motor.actor`, `motor.rol = cliente`, `motor.motivo`) que lee `registrar_cambio_estado`. El comentario de `20261007130000_hu09_a_historial.sql` y el diseño de la HU09, que decían que solo las fija `cambiar_estado_servicio`, **quedan desactualizados** (no se edita una migración ya ejecutada). Una cancelación del cliente deja en `historial_estados` una fila con `rol = 'cliente'` y un motivo con código: `cobro:bajo_umbral;minutos=…;umbral=…`, `sin_cobro:sobre_umbral;…` o `sin_cobro:sin_conductor;…`. El admin sigue cancelando por `POST /servicios/:id/transicion`, **sin cobro**. No se modificaron `cambiar_estado_servicio`, `registrar_cambio_estado` ni `transiciones_estado`. |
| **HU08 (asignación)** | Al asignar conductor, ese servicio pasa a ser «con cobro» si el cliente cancela con menos de 2 h. Hoy nada vence ni reasigna un servicio `solicitado` cuya hora ya pasó. |
| **HU11/HU25 (panel y GPS del conductor)** | El panel abre un canal de Realtime de solo lectura sobre `servicios` filtrado por `conductor_id`; el contenido del evento (trae la dirección) **no se lee ni se registra**: solo dispara la recarga. Al cancelar, el panel muestra «Sin servicios en cola» sin recargar; el conductor **sigue en línea y disponible**. `registrarUbicacion` ignora un `servicio_id` que ya no está en curso (guarda la posición sin servicio, sin error). |
| **HU15 (reporte inicial)** | La nota «que pague el desplazamiento si el cliente no aprueba el reporte» es de la HU15 y no se implementó aquí. La política de servicio dice lo contrario (no se cobra por desacuerdo): decisión de negocio. |
| **HU06 (solicitud)** | **Cambia su «límite conocido»:** cotizar y cancelar ya **no** se bloquean por políticas pendientes (`@PermitePoliticasPendientes()` en el controlador nuevo) ni por el plazo de 2 h (ahora cobra o es gratis). Se eliminan `MSG_NO_CANCELABLE_PLAZO` y la regla de plazo de `evaluarCancelacion`. **Editar** no cambia (sigue con 2 h). |
| **HU33 (eliminar cuenta)** | `SERVICIOS_SOLICITADOS` dice «Cancela tus servicios solicitados antes de continuar». `SERVICIO_EN_CURSO` dice, al cliente, «…Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine» y, al conductor, «Tienes un servicio en curso. Podrás continuar cuando termine». Códigos y lógica no cambian. |
| **HU28/HU32 (políticas legales)** | No se tocó `legal/`. Completar `[TARIFA DE DESPLAZAMIENTO]` crea una versión nueva que exige nueva aceptación: decisión de negocio (ver `pendientes.md`). |

---

## 5. Seguridad

- Las funciones de cotizar y cancelar son `SECURITY DEFINER`, con `search_path` fijo y `EXECUTE` solo para `service_role`; `cancelacion_evaluar` no tiene `EXECUTE` para nadie.
- Un servicio ajeno o inexistente responde **404 con el mismo cuerpo**, nunca 403.
- Ni el conductor ni el admin pueden escribir `monto_cobro_desplazamiento` por la API (trigger `servicios_proteger_monto`).
- La RPC vieja `cancelar_servicio(uuid)` sigue llamable con un token de usuario **hasta que se ejecute M3** (ver `pendientes.md`).
- El script de pruebas no escribe contraseñas en archivos ni en logs, y solo borra cuentas que él mismo creó.

---

## 6. Cómo probarlo

| Qué | Comando |
|---|---|
| Pruebas unitarias | `cd backend && npx vitest run` · `cd frontend && npx vitest run` |
| Regla y bordes (base) | `M2-verificar.sql` y `M2-prueba-bordes.sql` en el editor SQL (`BEGIN … ROLLBACK`) |
| Flujo contra el backend | `cd backend && npm run test:hu29 -- --prueba-en-seco`, luego `npm run test:hu29 -- --confirmo --e1` |
| Panel del conductor (Realtime) | `npm run test:hu29 -- --conductor --confirmo` |
| Después de M3 | `npm run test:hu29 -- --despues-de-m3 --confirmo` |
| Probar en Expo Go | `npm run test:hu29 -- --manual --confirmo` (imprime solo las credenciales del cliente); limpiar con `--limpiar --confirmo` |

El cambio de **monto** entre cotizar y confirmar se prueba por SQL (`M2-prueba-bordes.sql`, casos C06 y C07), porque `test:hu29` no puede escribir en `parametros_cancelacion`.

---

## 7. Avisos al equipo

Los textos están en [`avisos-equipo.md`](avisos-equipo.md). Marca cuáles se enviaron en `revision-final.md` §6.

## 8. Errores de `expo lint` que no son de la HU29

Medidos en `develop` (`ff2b1d4`) con `git blame`; no se corrigen aquí:

| Equipo | Archivo | Regla |
|---|---|---|
| HU25 (panel del conductor) | `frontend/src/app/(app)/perfil.tsx:282` | `setState` síncrono dentro de un efecto |
| HU25 | `frontend/src/features/conductor/application/usePanelConductor.ts` | `setState` síncrono dentro de un efecto |
| HU11 (mapa Leaflet) | `frontend/src/features/conductor/presentation/MapaRealLeaflet.tsx:3` | `import/no-unresolved` de `react-native-webview` |
| HU03 (vehículos) | `frontend/src/features/vehiculos/presentation/PantallaEscanearTarjeta.tsx:396` (×2) | `react/no-unescaped-entities` |
| HU32 (documentos legales) | `frontend/src/app/legal/[doc].tsx:96` | `react/display-name` |
