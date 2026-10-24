# PR · feat(HU19): reporte comparativo inicial vs. final — auditoría del conductor (19-A)

> **Borrador (T45). El PR no está abierto y debe abrirse como BORRADOR (Draft PR).** Rama `feature/HU19-reporte-comparativo-entrega` → `develop`. Cuando se abra, pegar desde el siguiente título. Se pasa a «listo para revisar» cuando estén T44 (pruebas manuales M-01 a M-06) y los avisos enviados. **El push y el merge los decide Sofía.** 19-B (validación del cliente, GPS de regreso y entrega) irá en una rama derivada, después de fusionar este PR.

## Resumen

Con la inspección final cerrada y el servicio «en camino de regreso», el conductor abre el **reporte comparativo**: para cada ángulo, el par de fotos «antes y después» y las diferencias. Las propone una IA (si está encendida) o las registra el conductor a mano; el conductor las **confirma, corrige, descarta o agrega**, marca «sin diferencias» y **confirma el reporte**. El porcentaje de coincidencia es `(C − N) / C × 100` a un decimal. **La IA nunca da el veredicto**: lo que el cliente verá (en 19-B) es solo lo que el conductor confirmó.

**La IA está apagada por defecto.** Se enciende solo por `.env` (`COMPARATIVO_IA_ACTIVA`, `VISION_*`, `COMPARATIVO_PROMPT_CALIBRADO`) y por cuenta (`COMPARATIVO_IA_CLIENTES_PERMITIDOS`: vacía = ninguna, `*` = todas, y `*` solo tras la respuesta escrita de Kavantic y los textos legales). Sin IA (apagada, fallida, sin cupo o fuera de la lista) el reporte nace en **modo manual completo** y el servicio nunca se bloquea.

**Qué no hace este PR (es 19-B):** la validación o el desacuerdo del cliente, la resolución del administrador, el GPS de regreso, el botón «Confirmar entrega» con su candado `ES426` y la señal de cobro para HU21. HU21 (pago) y HU22 (cierre) son de Natalia. Detalle en [README.md](README.md).

## Qué incluye

| Capa | Cambios |
|---|---|
| **Base** | Tablas `reportes_comparativos`, `comparativo_angulos` y `comparativo_diferencias` con triggers de inmutabilidad y SQLSTATE `H1901`–`H1910`; funciones `hu19_*` (`SECURITY DEFINER`, solo `service_role`); `hu19_porcentaje`; extensión de `anonimizar_cuenta` para los comentarios de HU19. |
| **Backend** | Módulo `reportes-comparativo` (Clean Architecture): puerto `ComparadorEstadoVehiculo` con adaptador compatible con OpenAI y comparador simulado; 8 rutas bajo `servicios/:id/reporte-comparativo`; vistas por rol (el cliente nunca ve IA, confianza ni borradores); barrido cada 30 s; límite por usuario; scripts `comparar-pares-hu19` y `preparar-pares-hu19` para calibrar. |
| **App** | Pantalla `reporte-comparativo/[servicioId]` (par de fotos ampliable, diferencias con banda de confianza, acciones por diferencia y por ángulo, «Confirmar los N sin diferencias», confirmar reporte); entrada desde el panel y la tarjeta del conductor. |
| **Pruebas** | Suites unitarias; `npm run test:hu19` (integración, IA apagada); `prueba-ejecutable.sql` (32 claves). |
| **Documentos** | Specs, avisos, guías de integración y de calibración, pruebas manuales y textos legales propuestos en `specs/HU19-reporte-comparativo-entrega/`. |

## Migraciones y orden

Ya **ejecutadas por Sofía en la base compartida el 2026-10-23** y verificadas (ver [`resultado-migraciones-19A.md`](resultado-migraciones-19A.md)). Orden en `supabase/migrations/`:

| # | Archivo | Qué hace | Objeto compartido |
|---|---|---|---|
| 1 | `20261024000000_hu19_a_tablas.sql` (A) | Tablas, triggers, RLS sin políticas y permisos. | No (objetos nuevos). |
| 2 | `20261024000100_hu19_b_funciones.sql` (B) | Funciones `hu19_*`. | No. |
| 3 | `20261024000110_hu19_b2_porcentaje.sql` (B2) | `hu19_porcentaje(c, n)`: la misma fórmula que el TypeScript. | No. |
| 4 | `20261024000200_hu19_c_anonimizar.sql` (C) | `anonimizar_cuenta` pone en NULL los comentarios de HU19. Guard por md5 (`3c000832…` → `fc42536a…`). | **Sí:** tercera modificación de la función (HU33-A, HU15-D, HU19-C). |
| — | `20261024000150_hu19_a2_fk_diferibles.sql` (A2) | Contingencia para las FK hacia HU15. **No se ejecutó ni hace falta** (la prueba de cascada E30 pasó sin ella). | — |

Cada una trae su `-verificar.sql` y su reversa en `specs/HU19-reporte-comparativo-entrega/sql/`. **Nadie debe ejecutar reversas sin hablar con Sofía.**

## Riesgos

1. **Migración C modifica `anonimizar_cuenta`** (compartida con HU33 y HU15). Mitigación: guard por md5, `C-verificar.sql`, reversa lista, y `test:hu15 --con-eliminacion` **67/67** y `test:hu33` **107/107** con C aplicada.
2. **Foreign keys hacia HU15** (`reportes_estado_inicial`, `reporte_hallazgos`): sin acción de borrado; se probó que borrar un servicio con todo enlazado cae en cascada sin error (E30).
3. **Archivos de otras historias tocados, con cambios mínimos:** `AppModule` (registro del módulo), `.env.example` (variables `COMPARATIVO_*`), `package.json` (`test:hu19`), `hu15-seguridad.mjs` (+ `.d.mts` y su prueba: reconoce el md5 de la migración C de HU19 como «D aplicada»), `app/_layout.tsx` (ruta nueva) y la tarjeta y el panel del conductor (HU16/HU18). **Una prueba de HU18 se ajustó:** `accionesTarjeta.final.test.ts` afirmaba que con la final cerrada la tarjeta no tenía botón principal; ahora ofrece «Ver reporte comparativo». Ninguna inspección final (HU18) se edita: el módulo solo importa el puerto `almacen-fotos` y una prueba de código lo vigila (CA-5, CA-25).
4. **IA y datos reales:** hasta la respuesta escrita de Kavantic (retención, entrenamiento, país, contrato) y la actualización de los textos legales (borrador en `texto-legal-y-aviso.md`, **[REVISIÓN LEGAL]**), la IA se usa solo con fotos de prueba y cuentas propias. La **calibración** (T18–T22) corre en paralelo y no bloquea este PR.
5. **El 429 de escritura** (20 por minuto y usuario) puede notarse al auditar muchos ángulos seguidos; la app muestra el mensaje y el script de integración reparte el ritmo.
6. **iOS sin probar:** la prueba manual en iPhone espera la subida del proyecto a la SDK 58 (el Expo Go de iOS ya no abre la SDK 57). Android sí se probó.

## Avisos al equipo

Catorce avisos en [`avisos-equipo.md`](avisos-equipo.md). **Los envía Sofía; ninguno se ha enviado.** Antes de fusionar 19-A deben haber llegado el **1, 2, 6, 7, 9, 12, 13 y 14**; el resto corresponde a 19-B.

## Cómo verificar

| Qué | Cómo |
|---|---|
| Backend | En `backend/`: `tsc --noEmit`, `vitest run`, `oxlint src/ test/`. |
| App | En `frontend/`: `tsc --noEmit`, `vitest run`, `expo lint`. |
| Integración | `npm run test:hu19 -- --prueba-en-seco`, luego `-- --confirmo` y `-- --confirmo --con-eliminacion`, **sin `*`** en `COMPARATIVO_IA_CLIENTES_PERMITIDOS`. |
| Manual | [`pruebas-manuales.md`](pruebas-manuales.md): M-01 a M-06. M-03 (IA encendida) espera el veredicto de la calibración. |

## Resultados (2026-10-24, rama al día con develop)

| Suite | Resultado |
|---|---|
| Backend (con develop `7d64c8d` ya integrada) | 214 archivos, **4 827 pruebas**, `tsc` 0, lint 0 |
| App | 136 archivos, **2 262 pruebas**, `tsc` 0, lint sin avisos |
| `prueba-ejecutable.sql` | **32/32** |
| `test:hu19` | **32/32** en seco · **55/55** · **61/61** con eliminación; limpieza en 0 |
| Integración de las HU vecinas con A, B, B2 y C aplicadas | `test:hu13` 62/62 · `test:hu15` 67/67 · `test:hu18` 56/56 · `test:hu33` 107/107 |
| Pruebas manuales M-01 a M-06 | **Pendientes de Sofía (T44)** |

🤖 Generated with [Claude Code](https://claude.com/claude-code)
