# HU29 · Lo que falta para salir a producción

La HU se **cierra** con código, base y backend verificados, pero **con una dependencia de negocio bloqueante: la tarifa de desplazamiento**. Este archivo lista todo lo que falta, quién lo decide o lo hace, y cómo se resuelve. Se actualiza aquí, no en el README.

Leyenda: 🔴 bloquea salir a producción · 🟡 se debe resolver pronto, no bloquea · ⚪ mejora o decisión futura.

---

## 1. Decisiones de negocio (Credilondon / Sofía)

| | Pendiente | Hoy | Cómo se resuelve | |
|---|---|---|---|---|
| (a) | **Monto de la tarifa de desplazamiento** | `NULL` (sin definir). Una cancelación con cobro queda registrada con `cobro_desplazamiento = true` y `monto = NULL`; la app dice «valor por definir». | Credilondon da la cifra y Sofía ejecuta en el editor SQL: `update public.parametros_cancelacion set tarifa_desplazamiento = <valor > 0>, updated_at = now();`. No requiere migración ni desplegar. | 🔴 |
| (a2) | **Qué hacer con los cobros ya registrados sin monto** | Los servicios cancelados con cobro **antes** de fijar la tarifa quedan con `monto = NULL`. Un cobro sin monto no se puede cobrar después. | Decidir: ¿se cobran con la tarifa que se fije (hay que actualizarlos a mano), se perdonan, o se avisa al cliente? `consultas/C1-control-salida-produccion.sql` cuenta `cobros_sin_monto`. **Ideal: fijar la tarifa antes de abrir a clientes reales**, para que ese conteo sea 0. | 🔴 |
| (d) | **Texto de la política y su versión** | La política legal (`legal/`) tiene `[TARIFA DE DESPLAZAMIENTO]` sin completar. La app muestra una línea propia (`TEXTO_CANCELACION`) cuya redacción nueva **no está aprobada por negocio**: «Puedes cancelar sin cargo con 2 horas o más de anticipación. Si faltan menos de 2 horas y ya hay un conductor asignado, se cobra una tarifa de desplazamiento.» | Aprobar o ajustar esa línea. Completar la política en `legal/` crea una **versión nueva que exige nueva aceptación** de todos los usuarios (decisión de Sofía; la HU29 no toca `legal/`). Si cambia el umbral, hay que cambiar ambos textos a mano. | 🔴 para producción |
| (e) | **Cobro si el cliente elimina su cuenta con una tarifa debida** | Sin definir. Como no hay fila en `pagos`, la HU33 no ve la deuda y deja eliminar. | Definir la regla (¿bloquea la eliminación? ¿se cobra antes?). Se implementa junto con la HU21. | 🟡 |
| (b) | **Regla con/sin conductor** (la política y la base la cobran solo con conductor; el backlog decía otra cosa) | Se implementó la de la política: **sin conductor nunca se cobra**. | Subir a Credilondon como decisión. Cambiarla es tocar la función `cancelacion_evaluar` (nueva migración). | 🟡 |
| (c) | **Umbral: 2 h frente a la nota del 18/09 («una hora antes»)** | Rige **2 h** (backlog v2), guardado en `parametros_cancelacion.umbral_minutos`. | Si negocio prefiere otro valor: `update public.parametros_cancelacion set umbral_minutos = <valor>, updated_at = now();` **y** actualizar `TEXTO_CANCELACION` y la política. | 🟡 |
| (f) | **¿Se cobra distinto si el conductor ya va en camino?** (`en_camino_recogida`) | Misma regla que `conductor_asignado`. | Decidir; si cambia, es una regla nueva en `cancelacion_evaluar`. | ⚪ |
| (g) | **Hasta qué estado se puede cancelar** («recogió el vehículo» frente a `inspeccion_inicial`) | Se cancela hasta `en_camino_recogida`. Desde `inspeccion_inicial`, 409. La política dice «después de que el conductor recogió»; difiere un poco. | Decidir con la HU15 (reporte inicial). | ⚪ |
| (h) | **Hora vencida con conductor** (cliente que no aparece) | Cobra igual que con menos de 2 h. La política §5 («no encontrar al cliente») sigue `[DEFINIR]`. | Decidir si el cobro por no-show es distinto. | ⚪ |

---

## 2. Pasos técnicos que faltan

| | Pendiente | Quién | Cómo | |
|---|---|---|---|---|
| T26 | **Ejecutar M3**: quitar `EXECUTE` a `authenticated` sobre la RPC vieja `cancelar_servicio(uuid)`. Hasta entonces un usuario con token puede cancelar por la RPC **sin pasar por la regla** (sin cotización ni cobro). | Sofía | Enviar el **aviso 3**; ejecutar `sql/pendientes/M3-cerrar-rpc-vieja.sql`; luego `M3-verificar.sql` (`todo_ok = true`) y `npm run test:hu29 -- --despues-de-m3 --confirmo`. Reversa: `M3-reversa.sql`. | 🔴 |
| T28 | **Control de salida a producción** | Sofía | Ejecutar `consultas/C1-control-salida-produccion.sql` y pegar el JSON en `revision-final.md` §5. `salida_lista = true` exige: tarifa definida, `cobros_sin_monto = 0` y RPC vieja cerrada. | 🔴 |
| T24 | **Pruebas manuales en Expo Go** que el script no cubre: el borde con la hoja abierta («El costo de cancelar cambió»), el doble toque, sin conexión (error y «Reintentar»), texto grande, ~320 dp, el panel del conductor sin recargar y un cliente con documentos pendientes. Ya probados a mano: los cuatro casos de cobro. | Sofía | `npm run test:hu29 -- --manual --confirmo`; limpiar con `--limpiar --confirmo`. Anotar el resultado en `revision-final.md` §4. | 🟡 |
| T30 | **Avisos al equipo** y **PR** | Sofía | Enviar los avisos que falten (`avisos-equipo.md`: 4 antes de fusionar, 7 cuando quiera) y marcarlos en `revision-final.md` §6. Abrir el PR contra `develop` con la descripción de `revision-final.md` §8. | 🟡 |

---

## 3. Dependencias con otras historias

| Historia | Pendiente | |
|---|---|---|
| **HU21 (pago)** | Generar el pago desde `servicios.monto_cobro_desplazamiento` cuando `cobro_desplazamiento = true`. La HU29 no crea filas en `pagos`. Resolver también (a2) y (e). | 🔴 para cobrar de verdad |
| **HU23 (push)** | Notificar de verdad al conductor. Hoy el puerto `NotificadorCancelacion` solo registra el evento y el panel se entera por Realtime. Cambiar la implementación `NotificadorCancelacionRegistro`. | 🟡 |
| **HU08 (asignación) o una regla de caducidad** | Hoy **nada vence ni reasigna** un servicio `solicitado` cuya hora de recogida ya pasó: se queda así y el cliente puede cancelarlo sin cobro. Definir qué pasa con esos servicios (¿se vencen solos? ¿se etiquetan «vencido» en «Mis servicios»?). | 🟡 |
| **HU15 (reporte inicial)** | La nota «que pague el desplazamiento si no aprueba el reporte» es suya; la política dice lo contrario. Resolver con (g). | ⚪ |
| **HU03, HU11, HU25, HU32 (lint)** | Los 7 errores de `expo lint` listados en el README §8 son de otros equipos; avisarles (aviso 7). | ⚪ |

---

## 4. Orden sugerido para cerrar del todo

1. Credilondon define la **tarifa** → Sofía la fija con el `update` de (a). *(Hasta aquí: la HU está «cerrada con dependencia bloqueante».)*
2. Aprobar el texto de la política (d) y, si hace falta, crear la versión nueva en `legal/`.
3. Terminar T24 en Expo Go.
4. Enviar el aviso 3, ejecutar **M3** y correr `--despues-de-m3`.
5. Ejecutar `C1-control-salida-produccion.sql`: debe dar `salida_lista = true`.
6. Abrir el PR y desplegar.
7. Con la HU21, generar los pagos desde `monto_cobro_desplazamiento`.
