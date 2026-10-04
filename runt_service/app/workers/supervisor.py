import asyncio
import logging
from typing import List
from app.config import NUM_WORKERS
from app.core.queue_manager import QueueManager
from app.schemas import EstadoRuntJob
from app.workers.extractor import execute_runt_extraction

logger = logging.getLogger("runt_supervisor")


class WorkerSupervisor:
    """
    Supervisor del pool de trabajadores concurrentes.
    Controla el ciclo de vida de los N trabajadores (5 a 10) configurados desde Docker.
    """

    def __init__(self, queue_mgr: QueueManager, num_workers: int = NUM_WORKERS):
        self.queue_mgr = queue_mgr
        self.num_workers = max(1, min(num_workers, 20))
        self.tasks: List[asyncio.Task] = []
        self._running = False

    async def start(self) -> None:
        """Arranca los trabajadores en segundo plano."""
        self._running = True
        logger.info(
            f"🚀 [Supervisor] Iniciando pool con {self.num_workers} trabajadores concurrentes..."
        )
        for worker_id in range(1, self.num_workers + 1):
            task = asyncio.create_task(
                self._worker_loop(worker_id),
                name=f"runt-worker-{worker_id}",
            )
            self.tasks.append(task)
        logger.info(
            f"✅ [Supervisor] Pool de {self.num_workers} trabajadores activo y escuchando la cola."
        )

    async def stop(self) -> None:
        """Detiene de forma ordenada todos los trabajadores."""
        self._running = False
        logger.info("🛑 [Supervisor] Deteniendo trabajadores del pool...")
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        self.tasks.clear()
        logger.info("👋 [Supervisor] Todos los trabajadores han finalizado.")

    async def _worker_loop(self, worker_id: int) -> None:
        """Loop individual de cada trabajador."""
        logger.debug(f"[Worker #{worker_id}] Listo para procesar solicitudes.")
        while self._running:
            try:
                # 1. Espera atómica por el siguiente trabajo en la cola Redis
                job_id = await self.queue_mgr.pop_job(timeout=2)
                if not job_id:
                    continue

                logger.info(f"[Worker #{worker_id}] 📥 Solicitud {job_id} tomada de la cola.")

                # 2. Transición a estado: 'Procesando'
                await self.queue_mgr.update_job_status(job_id, EstadoRuntJob.Procesando)

                # 3. Leer datos del trabajo
                job_data = await self.queue_mgr.get_job_status(job_id)
                if not job_data:
                    logger.warning(
                        f"[Worker #{worker_id}] Metadatos del trabajo {job_id} no encontrados."
                    )
                    continue

                if job_data.get("estado") == EstadoRuntJob.Cancelado.value:
                    logger.info(f"[Worker #{worker_id}] Solicitud {job_id} ya fue cancelada. Omitiendo.")
                    continue

                placa = job_data["placa"]
                cedula = job_data["cedula"]

                # 4. Ejecutar la extracción en el portal RUNT con callback de cancelación
                try:
                    logger.info(
                        f"[Worker #{worker_id}] ⚙️ Procesando RUNT para Placa={placa}, Cédula={cedula}..."
                    )
                    resultado = await execute_runt_extraction(
                        placa,
                        cedula,
                        is_canceled=lambda: self.queue_mgr.is_job_canceled(job_id),
                    )

                    if resultado.get("cancelado"):
                        logger.info(f"[Worker #{worker_id}] ⏹️ Solicitud {job_id} detenida por cancelación.")
                        continue

                    inconsistencia_err = None
                    if resultado.get("inconsistencia"):
                        inconsistencia_err = (
                            resultado.get("error")
                            or "Los datos registrados no corresponden con los propietarios activos para el vehículo consultado."
                        )
                        logger.warning(
                            f"[Worker #{worker_id}] ⚠️ Solicitud {job_id} procesada con inconsistencia de propietarios: {inconsistencia_err}"
                        )
                    elif resultado.get("no_encontrado"):
                        inconsistencia_err = (
                            resultado.get("error")
                            or "Para el vehículo consultado no hay información registrada en el sistema RUNT."
                        )
                        logger.warning(
                            f"[Worker #{worker_id}] ⚠️ Solicitud {job_id} procesada: vehículo no registrado en RUNT."
                        )
                    else:
                        logger.info(
                            f"[Worker #{worker_id}] 🎉 Solicitud {job_id} completada exitosamente ('Procesado')."
                        )

                    # 5a. Transición a estado: 'Procesado' (con o sin error de inconsistencia/no_encontrado)
                    await self.queue_mgr.update_job_status(
                        job_id,
                        EstadoRuntJob.Procesado,
                        resultado=resultado,
                        error=inconsistencia_err,
                    )

                except Exception as exc:
                    error_msg = str(exc) or "Error desconocido durante la extracción en el RUNT"
                    logger.error(
                        f"[Worker #{worker_id}] ❌ Error en solicitud {job_id}: {error_msg}",
                        exc_info=True,
                    )
                    # 5b. Transición a estado: 'Error'
                    await self.queue_mgr.update_job_status(
                        job_id,
                        EstadoRuntJob.Error,
                        error=error_msg,
                    )

            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(
                    f"[Worker #{worker_id}] Excepción inesperada en el loop: {e}",
                    exc_info=True,
                )
                await asyncio.sleep(1)
