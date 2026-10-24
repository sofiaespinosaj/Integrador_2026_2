# HU19 · Reporte comparativo y entrega del vehículo

Rama `feature/HU19-reporte-comparativo-entrega` (bloque 19-A). El bloque 19-B irá en una rama derivada una vez mergeado 19-A. Proyecto Integrador II, Equipo 5 (empresa aliada Credilondon).

**Estado (2026-10-24): 19-A con el código completo; faltan las pruebas manuales M-01 a M-06 (T44) y el punto de control (T46).** 19-B no ha empezado.

Esta historia absorbe lo que antes era la HU20 de retorno y validación (la HU20 vigente es «Registro de Lavadero Aliado y Catálogo de Servicios»). Todo se nombra «HU19». El alcance termina en `vehiculo_entregado`; el cierre a `servicio_finalizado` es de HU22, tras el pago de HU21.

## Regla de proceso: IA y datos de usuarios reales

La IA de esta historia **se usa en desarrollo y demostración** con el proveedor `VISION_*` actual, sin esperar la respuesta de Kavantic. Se enciende **solo con el `.env`** (`DANOS_IA_ACTIVA`, `COMPARATIVO_IA_ACTIVA`, `VISION_*` y `COMPARATIVO_PROMPT_CALIBRADO`); no hay bloqueo de código por esto.

- Mientras la **respuesta escrita de Kavantic** (retención, entrenamiento, país, contrato) y la **actualización de los textos legales** estén pendientes, la IA se usa **solo con fotos de prueba y cuentas propias**.
- Ambas cosas son condición previa de **uso con datos de usuarios reales**.
- **Alcance por cuenta:** `COMPARATIVO_IA_CLIENTES_PERMITIDOS` (ids de cliente separados por coma) limita la IA a esas cuentas; **vacía o ausente = la IA no se aplica a ningún servicio**. El valor `*` (todos) es el paso explícito que levanta esta regla y **se usa solo tras la respuesta de Kavantic y los textos legales**. La decisión es por servicio, al crear el reporte; si no está permitido, el reporte nace en modo manual. `test:hu19` se corre sin `*`.
- El modo manual y los topes de costo siguen vigentes: la IA puede fallar o estar apagada y el servicio nunca se bloquea.

## Qué hace 19-A (el conductor)

Con la inspección final cerrada y el servicio «en camino de regreso», el conductor abre el **reporte comparativo** (antes y después, ángulo por ángulo): el par de fotos, las diferencias propuestas (por la IA, si está encendida) o registradas a mano, y las acciones confirmar, corregir, descartar, agregar, marcar «sin diferencias» y **confirmar el reporte**. El porcentaje es `(C − N) / C × 100` a un decimal y el cliente solo verá lo que el conductor confirme (19-B). La IA **nunca decide**; sin IA (apagada, fallida, sin cupo o fuera de la lista de cuentas) el reporte nace en **modo manual completo**.

| Qué | Dónde |
|---|---|
| Base (A, B, B2, C) | `supabase/migrations/20261024*` — resultado en [`resultado-migraciones-19A.md`](resultado-migraciones-19A.md) |
| Backend | `backend/src/reportes-comparativo/` (8 rutas bajo `servicios/:id/reporte-comparativo`, barrido cada 30 s) |
| App | `frontend/src/features/reporte-comparativo/` y `frontend/src/app/reporte-comparativo/[servicioId].tsx` |
| Integración | `npm run test:hu19` — guía en [`guia-integracion.md`](guia-integracion.md) |
| Pruebas manuales | [`pruebas-manuales.md`](pruebas-manuales.md) |
| Calibración de la IA | [`guia-calibracion.md`](guia-calibracion.md) (T18–T22, en paralelo) |
| Cifras de verificación | [`linea-base.md`](linea-base.md) |

## Documentos

[`diagnostico.md`](diagnostico.md) · [`requirements.md`](requirements.md) · [`design.md`](design.md) · [`avisos-equipo.md`](avisos-equipo.md). [`tasks.md`](tasks.md).

## Mejoras futuras (fuera de alcance)

- **PDF descargable del reporte comparativo** (decisión D14). Hoy el reporte, como el inicial de HU15, se consulta en pantalla. Un PDF exigiría un generador nuevo, decidir qué datos incluye (sin confianza ni borradores) y la política de retención del archivo.
- Segunda ronda de ajuste tras un desacuerdo, y panel de HU26 con las métricas de `consultas/01-telemetria.sql`.
- Máscara de placas antes de enviar las fotos a un proveedor externo.
