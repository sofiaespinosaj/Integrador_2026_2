import asyncio
import logging
from typing import List

from app.config import NUM_WORKERS
from app.core.db_client import guardar_verificacion_conductor
from app.core.queue_manager import QueueManager
from app.schemas import EstadoSimitJob
from app.workers.simit_extractor import execute_simit_extraction

logger = logging.getLogger("simit_supervisor")


class SimitWorkerSupervisor:
    """
    Supervisor del pool de trabajadores concurrentes para consultas SIMIT.
    """

    def __init__(self, queue_mgr: QueueManager, num_workers: int = NUM_WORKERS):
        self.queue_mgr = queue_mgr
        self.num_workers = max(1, min(num_workers, 10))
        self.tasks: List[asyncio.Task] = []
        self._running = False

    async def start(self) -> None:
        """Arranca los trabajadores SIMIT en segundo plano."""
        self._running = True
        logger.info(
            f"🚀 [SimitSupervisor] Iniciando pool con {self.num_workers} trabajadores para SIMIT..."
        )
        for worker_id in range(1, self.num_workers + 1):
            task = asyncio.create_task(
                self._worker_loop(worker_id),
                name=f"simit-worker-{worker_id}",
            )
            self.tasks.append(task)
        logger.info(
            f"✅ [SimitSupervisor] Pool SIMIT activo ({self.num_workers} workers)."
        )

    async def stop(self) -> None:
        """Detiene de forma ordenada todos los trabajadores SIMIT."""
        self._running = False
        logger.info("🛑 [SimitSupervisor] Deteniendo trabajadores SIMIT...")
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        self.tasks.clear()
        logger.info("👋 [SimitSupervisor] Todos los trabajadores SIMIT han finalizado.")

    async def _worker_loop(self, worker_id: int) -> None:
        """Loop individual de cada trabajador SIMIT."""
        logger.debug(f"[SimitWorker #{worker_id}] Listo para procesar solicitudes SIMIT.")
        while self._running:
            try:
                # 1. Espera atómica por el siguiente trabajo en la cola Redis SIMIT
                job_id = await self.queue_mgr.pop_simit_job(timeout=2)
                if not job_id:
                    continue

                logger.info(f"[SimitWorker #{worker_id}] 📥 Solicitud SIMIT {job_id} tomada de la cola.")

                # 2. Transición a estado 'Procesando'
                await self.queue_mgr.update_simit_job_status(job_id, EstadoSimitJob.Procesando)

                # 3. Leer datos del trabajo
                job_data = await self.queue_mgr.get_simit_job_status(job_id)
                if not job_data:
                    logger.warning(
                        f"[SimitWorker #{worker_id}] Metadatos del trabajo SIMIT {job_id} no encontrados."
                    )
                    continue

                if job_data.get("estado") == EstadoSimitJob.Cancelado.value:
                    logger.info(f"[SimitWorker #{worker_id}] Solicitud SIMIT {job_id} cancelada. Omitiendo.")
                    continue

                conductor_id = job_data["conductor_id"]
                cedula = job_data["cedula"]

                # 4. Ejecutar la extracción en el portal SIMIT
                try:
                    logger.info(
                        f"[SimitWorker #{worker_id}] ⚙️ Iniciando extracción SIMIT para Conductor={conductor_id}, Cédula={cedula} (Job ID: {job_id})..."
                    )
                    resultado = await execute_simit_extraction(
                        conductor_id,
                        cedula,
                        is_canceled=lambda: self.queue_mgr.is_simit_job_canceled(job_id),
                    )

                    if resultado.get("cancelado"):
                        logger.info(f"[SimitWorker #{worker_id}] ⏹️ Solicitud SIMIT {job_id} detenida por cancelación.")
                        continue

                    logger.info(
                        f"[SimitWorker #{worker_id}] 💾 Extracción finalizada con resultado='{resultado.get('resultado')}' "
                        f"(Comparendos={resultado.get('comparendos')}, Multas={resultado.get('multas')}, Acuerdos={resultado.get('acuerdos_pago')}). "
                        f"Persistiendo en tabla 'verificaciones_conductor'..."
                    )

                    # 5. Persistir en la tabla 'verificaciones_conductor' de Supabase
                    try:
                        db_record = await guardar_verificacion_conductor(
                            conductor_id=resultado["conductor_id"],
                            fuente=resultado["fuente"],
                            resultado=resultado["resultado"],
                            detalle=resultado["detalle"],
                            evidencia_url=resultado["evidencia_url"],
                            consultado_at=resultado["consultado_at"],
                            revisado_por=resultado["revisado_por"],
                            revisado_at=resultado["revisado_at"],
                        )
                        if db_record:
                            resultado["db_id"] = db_record.get("id")
                            logger.info(f"[SimitWorker #{worker_id}] ✅ Registro guardado en BD con ID: {db_record.get('id')}.")
                    except Exception as db_err:
                        logger.error(f"[SimitWorker #{worker_id}] Error al persistir trazabilidad SIMIT en BD: {db_err}")

                    # 6. Actualizar estado a 'Procesado'
                    await self.queue_mgr.update_simit_job_status(
                        job_id,
                        EstadoSimitJob.Procesado,
                        resultado=resultado,
                    )
                    logger.info(
                        f"[SimitWorker #{worker_id}] 🎉 Solicitud SIMIT {job_id} completada exitosamente. "
                        f"Estado: Procesado | Resultado: {resultado.get('resultado')}"
                    )

                except Exception as exc:
                    error_msg = str(exc) or "Error desconocido durante la extracción en SIMIT"
                    logger.error(
                        f"[SimitWorker #{worker_id}] ❌ Error en solicitud SIMIT {job_id}: {error_msg}",
                        exc_info=True,
                    )
                    await self.queue_mgr.update_simit_job_status(
                        job_id,
                        EstadoSimitJob.Error,
                        error=error_msg,
                    )

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(
                    f"[SimitWorker #{worker_id}] Excepción inesperada en el loop: {e}",
                    exc_info=True,
                )
                await asyncio.sleep(1)
