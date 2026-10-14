import asyncio
import logging
from typing import List

from app.config import NUM_WORKERS
from app.core.db_client import guardar_verificacion_conductor
from app.core.queue_manager import QueueManager
from app.schemas import EstadoPoliciaJob
from app.workers.policia_extractor import execute_policia_extraction

logger = logging.getLogger("policia_supervisor")


class PoliciaWorkerSupervisor:
    """
    Supervisor del pool de trabajadores concurrentes para consultas en la Policía Nacional (HU34).
    """

    def __init__(self, queue_mgr: QueueManager, num_workers: int = NUM_WORKERS):
        self.queue_mgr = queue_mgr
        self.num_workers = max(1, min(num_workers, 10))
        self.tasks: List[asyncio.Task] = []
        self._running = False

    async def start(self) -> None:
        """Arranca los trabajadores de Policía Nacional en segundo plano."""
        self._running = True
        logger.info(
            f"🚀 [PoliciaSupervisor] Iniciando pool con {self.num_workers} trabajadores para Policía Nacional..."
        )
        for worker_id in range(1, self.num_workers + 1):
            task = asyncio.create_task(
                self._worker_loop(worker_id),
                name=f"policia-worker-{worker_id}",
            )
            self.tasks.append(task)
        logger.info(
            f"✅ [PoliciaSupervisor] Pool Policía activo ({self.num_workers} workers)."
        )

    async def stop(self) -> None:
        """Detiene de forma ordenada todos los trabajadores de Policía."""
        self._running = False
        logger.info("🛑 [PoliciaSupervisor] Deteniendo trabajadores de Policía Nacional...")
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        self.tasks.clear()
        logger.info("👋 [PoliciaSupervisor] Todos los trabajadores de Policía han finalizado.")

    async def _worker_loop(self, worker_id: int) -> None:
        """Loop individual de cada trabajador de Policía."""
        logger.debug(f"[PoliciaWorker #{worker_id}] Listo para procesar solicitudes de antecedentes.")
        while self._running:
            try:
                # 1. Espera atómica por el siguiente trabajo en la cola Redis
                job_id = await self.queue_mgr.pop_policia_job(timeout=2)
                if not job_id:
                    continue

                logger.info(f"[PoliciaWorker #{worker_id}] 📥 Solicitud Policía {job_id} tomada de la cola.")

                # 2. Transición a estado 'Procesando'
                await self.queue_mgr.update_policia_job_status(job_id, EstadoPoliciaJob.Procesando)

                # 3. Leer datos del trabajo
                job_data = await self.queue_mgr.get_policia_job_status(job_id)
                if not job_data:
                    logger.warning(
                        f"[PoliciaWorker #{worker_id}] Metadatos del trabajo Policía {job_id} no encontrados."
                    )
                    continue

                if job_data.get("estado") == EstadoPoliciaJob.Cancelado.value:
                    logger.info(f"[PoliciaWorker #{worker_id}] Solicitud Policía {job_id} cancelada. Omitiendo.")
                    continue

                conductor_id = job_data["conductor_id"]
                cedula = job_data["cedula"]
                primer_apellido = job_data.get("primer_apellido")

                # 4. Ejecutar la extracción en el portal de la Policía
                try:
                    logger.info(
                        f"[PoliciaWorker #{worker_id}] ⚙️ Procesando antecedentes para Conductor={conductor_id}, Cédula={cedula}..."
                    )
                    resultado = await execute_policia_extraction(
                        conductor_id,
                        cedula,
                        primer_apellido=primer_apellido,
                        is_canceled=lambda: self.queue_mgr.is_policia_job_canceled(job_id),
                    )

                    if resultado.get("cancelado"):
                        logger.info(f"[PoliciaWorker #{worker_id}] ⏹️ Solicitud Policía {job_id} detenida por cancelación.")
                        continue

                    # 5. Persistir en la tabla 'verificaciones_conductor' de Supabase
                    try:
                        db_record = await guardar_verificacion_conductor(
                            conductor_id=resultado["conductor_id"],
                            fuente=resultado["fuente"],
                            resultado=resultado["resultado"],
                            detalle=resultado["detalle"],
                            evidencia_url=resultado.get("evidencia_url"),
                            consultado_at=resultado["consultado_at"],
                            revisado_por=resultado.get("revisado_por"),
                            revisado_at=resultado.get("revisado_at"),
                        )
                        if db_record:
                            resultado["db_id"] = db_record.get("id")
                    except Exception as db_err:
                        logger.error(f"Error al persistir trazabilidad de Policía en BD: {db_err}")

                    # 6. Actualizar estado a 'Procesado'
                    await self.queue_mgr.update_policia_job_status(
                        job_id,
                        EstadoPoliciaJob.Procesado,
                        resultado=resultado,
                    )
                    logger.info(
                        f"[PoliciaWorker #{worker_id}] 🎉 Solicitud Policía {job_id} completada exitosamente."
                    )

                except Exception as exc:
                    error_msg = str(exc) or "Error desconocido durante la extracción en Policía Nacional"
                    logger.error(
                        f"[PoliciaWorker #{worker_id}] ❌ Error en solicitud Policía {job_id}: {error_msg}",
                        exc_info=True,
                    )
                    await self.queue_mgr.update_policia_job_status(
                        job_id,
                        EstadoPoliciaJob.Error,
                        error=error_msg,
                    )

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(
                    f"[PoliciaWorker #{worker_id}] Excepción inesperada en el loop: {e}",
                    exc_info=True,
                )
                await asyncio.sleep(1)
