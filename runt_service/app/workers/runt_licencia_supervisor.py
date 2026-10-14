import asyncio
import logging
from datetime import datetime, timezone
from typing import List

from app.config import NUM_WORKERS
from app.core.db_client import guardar_verificacion_conductor
from app.core.queue_manager import QueueManager
from app.schemas import EstadoRuntLicenciaJob
from app.workers.runt_licencia_extractor import execute_runt_licencia_extraction

logger = logging.getLogger("runt_licencia_supervisor")


class RuntLicenciaWorkerSupervisor:
    """
    Supervisor del pool de trabajadores concurrentes para verificación
    de Licencias de Conducción en el RUNT (HU27).
    """

    def __init__(self, queue_mgr: QueueManager, num_workers: int = NUM_WORKERS):
        self.queue_mgr = queue_mgr
        self.num_workers = max(1, min(num_workers, 10))
        self.tasks: List[asyncio.Task] = []
        self._running = False

    async def start(self) -> None:
        """Arranca los trabajadores de licencias RUNT en segundo plano."""
        self._running = True
        logger.info(
            f"🚀 [RuntLicenciaSupervisor] Iniciando pool con {self.num_workers} trabajadores para RUNT Licencias..."
        )
        for worker_id in range(1, self.num_workers + 1):
            task = asyncio.create_task(
                self._worker_loop(worker_id),
                name=f"runt-licencia-worker-{worker_id}",
            )
            self.tasks.append(task)
        logger.info(
            f"✅ [RuntLicenciaSupervisor] Pool RUNT Licencias activo ({self.num_workers} workers)."
        )

    async def stop(self) -> None:
        """Detiene de forma ordenada todos los trabajadores de licencias RUNT."""
        self._running = False
        logger.info("🛑 [RuntLicenciaSupervisor] Deteniendo trabajadores RUNT Licencias...")
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        self.tasks.clear()
        logger.info("👋 [RuntLicenciaSupervisor] Todos los trabajadores RUNT Licencias han finalizado.")

    async def _worker_loop(self, worker_id: int) -> None:
        """Loop individual de cada trabajador de licencias RUNT."""
        logger.debug(f"[RuntLicenciaWorker #{worker_id}] Listo para procesar consultas de licencias RUNT.")
        while self._running:
            try:
                # 1. Espera atómica por el siguiente trabajo en la cola Redis
                job_id = await self.queue_mgr.pop_runt_licencia_job(timeout=2)
                if not job_id:
                    continue

                logger.info(f"[RuntLicenciaWorker #{worker_id}] 📥 Solicitud Licencia RUNT {job_id} tomada de la cola.")

                # 2. Transición a estado 'Procesando'
                await self.queue_mgr.update_runt_licencia_job_status(
                    job_id, EstadoRuntLicenciaJob.Procesando
                )

                # 3. Leer datos del trabajo
                job_data = await self.queue_mgr.get_runt_licencia_job_status(job_id)
                if not job_data:
                    logger.warning(
                        f"[RuntLicenciaWorker #{worker_id}] Metadatos del trabajo RUNT Licencia {job_id} no encontrados."
                    )
                    continue

                if job_data.get("estado") == EstadoRuntLicenciaJob.Cancelado.value:
                    logger.info(
                        f"[RuntLicenciaWorker #{worker_id}] Solicitud Licencia RUNT {job_id} cancelada. Omitiendo."
                    )
                    continue

                conductor_id = job_data["conductor_id"]
                cedula = job_data["cedula"]
                primer_apellido = job_data["primer_apellido"]

                # 4. Ejecutar la extracción en el portal RUNT Ciudadanos
                try:
                    logger.info(
                        f"[RuntLicenciaWorker #{worker_id}] ⚙️ Procesando RUNT Licencia para Conductor={conductor_id}, "
                        f"Cédula={cedula}, Apellido={primer_apellido}..."
                    )
                    resultado = await execute_runt_licencia_extraction(
                        conductor_id=conductor_id,
                        cedula=cedula,
                        primer_apellido=primer_apellido,
                        tipo_documento="C",
                        is_canceled=lambda: self.queue_mgr.is_runt_licencia_job_canceled(job_id),
                    )

                    if resultado.get("cancelado"):
                        logger.info(
                            f"[RuntLicenciaWorker #{worker_id}] ⏹️ Solicitud Licencia RUNT {job_id} detenida por cancelación."
                        )
                        continue

                    # 5. Persistir en la tabla 'verificaciones_conductor' de Supabase
                    try:
                        res_eval = resultado.get("resultado_evaluacion", "con_hallazgos")
                        motivo = resultado.get("motivo_hallazgo", "Sin detalle")
                        consultado_at = resultado.get("consultado_at", datetime.now(timezone.utc).isoformat())

                        db_record = await guardar_verificacion_conductor(
                            conductor_id=conductor_id,
                            fuente="runt",
                            resultado=res_eval,
                            detalle=motivo,
                            consultado_at=consultado_at,
                        )
                        resultado["db_record"] = db_record
                    except Exception as e:
                        logger.error(
                            f"[RuntLicenciaWorker #{worker_id}] ⚠️ Error al persistir en Supabase: {e}"
                        )

                    # 6. Actualizar Redis a estado 'Procesado'
                    await self.queue_mgr.update_runt_licencia_job_status(
                        job_id=job_id,
                        estado=EstadoRuntLicenciaJob.Procesado,
                        resultado=resultado,
                    )
                    logger.info(
                        f"[RuntLicenciaWorker #{worker_id}] ✅ Solicitud Licencia RUNT {job_id} finalizada exitosamente."
                    )

                except Exception as e:
                    logger.error(
                        f"[RuntLicenciaWorker #{worker_id}] ❌ Error procesando Licencia RUNT {job_id}: {e}",
                        exc_info=True,
                    )
                    await self.queue_mgr.update_runt_licencia_job_status(
                        job_id=job_id,
                        estado=EstadoRuntLicenciaJob.Error,
                        error=str(e),
                    )
                    # Registrar fallo técnico en Supabase para trazabilidad
                    try:
                        await guardar_verificacion_conductor(
                            conductor_id=conductor_id,
                            fuente="runt",
                            resultado="error_consulta",
                            detalle=f"Fallo técnico al consultar RUNT: {str(e)}",
                            consultado_at=datetime.now(timezone.utc).isoformat(),
                        )
                    except Exception as db_err:
                        logger.error(f"[RuntLicenciaWorker #{worker_id}] Error registrando fallo técnico en BD: {db_err}")

            except asyncio.CancelledError:
                logger.info(f"[RuntLicenciaWorker #{worker_id}] Tarea cancelada. Saliendo...")
                break
            except Exception as e:
                logger.error(
                    f"[RuntLicenciaWorker #{worker_id}] Error inesperado en el loop: {e}",
                    exc_info=True,
                )
                await asyncio.sleep(2)
