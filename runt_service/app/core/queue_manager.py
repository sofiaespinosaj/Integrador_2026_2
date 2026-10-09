import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional
import redis.asyncio as aioredis
from app.config import (
    JOB_KEY_PREFIX,
    JOB_TTL_SEC,
    QUEUE_KEY,
    SIMIT_JOB_KEY_PREFIX,
    SIMIT_QUEUE_KEY,
)
from app.schemas import EstadoRuntJob, EstadoSimitJob

logger = logging.getLogger("runt_queue_manager")



class QueueManager:
    def __init__(self, redis: aioredis.Redis):
        self.redis = redis

    async def create_job(self, placa: str, cedula: str) -> Dict[str, Any]:
        """
        Crea un nuevo trabajo con estado 'Pendiente', guarda los metadatos en Redis
        y lo encola en la lista de trabajo FIFO.
        """
        job_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        job_key = f"{JOB_KEY_PREFIX}{job_id}"

        job_payload = {
            "job_id": job_id,
            "placa": placa,
            "cedula": cedula,
            "estado": EstadoRuntJob.Pendiente.value,
            "resultado": "",
            "error": "",
            "created_at": now_iso,
            "updated_at": now_iso,
        }

        # 1. Guardar hash en Redis y fijar tiempo de expiración
        await self.redis.hset(job_key, mapping=job_payload)
        await self.redis.expire(job_key, JOB_TTL_SEC)

        # 2. Encolar el ID del trabajo para los workers (FIFO: push a la izquierda, pop a la derecha)
        await self.redis.lpush(QUEUE_KEY, job_id)

        logger.info(f"Trabajo {job_id} creado y encolado (Placa={placa}, Cédula={cedula})")
        return {
            "job_id": job_id,
            "estado": EstadoRuntJob.Pendiente,
            "placa": placa,
            "cedula": cedula,
            "created_at": now_iso,
        }

    async def pop_job(self, timeout: int = 2) -> Optional[str]:
        """
        Extrae de forma atómica y bloqueante el siguiente job_id de la cola.
        Retorna None si se agota el timeout.
        """
        result = await self.redis.brpop(QUEUE_KEY, timeout=timeout)
        if result:
            _, job_id = result
            return job_id
        return None

    async def update_job_status(
        self,
        job_id: str,
        estado: EstadoRuntJob,
        resultado: Optional[Dict[str, Any]] = None,
        error: Optional[str] = None,
    ) -> None:
        """
        Actualiza el estado de la solicitud en Redis con marcas de tiempo y resultados.
        """
        job_key = f"{JOB_KEY_PREFIX}{job_id}"
        now_iso = datetime.now(timezone.utc).isoformat()

        updates = {
            "estado": estado.value,
            "updated_at": now_iso,
        }

        if resultado is not None:
            updates["resultado"] = json.dumps(resultado, ensure_ascii=False)
        if error is not None:
            updates["error"] = error

        await self.redis.hset(job_key, mapping=updates)
        # Refrescar TTL
        await self.redis.expire(job_key, JOB_TTL_SEC)
        logger.debug(f"Trabajo {job_id} actualizado a estado '{estado.value}'")

    async def get_job_status(self, job_id: str) -> Optional[Dict[str, Any]]:
        """
        Recupera el detalle y estado actual de una solicitud desde Redis.
        """
        job_key = f"{JOB_KEY_PREFIX}{job_id}"
        data = await self.redis.hgetall(job_key)

        if not data:
            return None

        resultado_raw = data.get("resultado")
        resultado_obj = None
        if resultado_raw:
            try:
                resultado_obj = json.loads(resultado_raw)
            except Exception:
                resultado_obj = {"raw": resultado_raw}

        error_val = data.get("error") or None

        return {
            "job_id": data.get("job_id", job_id),
            "estado": EstadoRuntJob(data.get("estado", EstadoRuntJob.Pendiente.value)),
            "placa": data.get("placa", ""),
            "cedula": data.get("cedula", ""),
            "resultado": resultado_obj,
            "error": error_val,
            "created_at": data.get("created_at", ""),
            "updated_at": data.get("updated_at", ""),
        }

    async def cancel_job(self, job_id: str) -> bool:
        """
        Marca un trabajo como Cancelado y lo retira de la cola si aún no fue tomado.
        """
        job_key = f"{JOB_KEY_PREFIX}{job_id}"
        exists = await self.redis.exists(job_key)
        if not exists:
            return False

        now_iso = datetime.now(timezone.utc).isoformat()
        await self.redis.hset(
            job_key,
            mapping={
                "estado": EstadoRuntJob.Cancelado.value,
                "error": "Consulta RUNT cancelada por el usuario.",
                "updated_at": now_iso,
            },
        )
        # Intentar remover de la cola pendiente en caso de que aún no haya sido extraído
        await self.redis.lrem(QUEUE_KEY, 0, job_id)
        logger.info(f"Trabajo {job_id} marcado como Cancelado.")
        return True

    async def is_job_canceled(self, job_id: str) -> bool:
        """Verifica si un trabajo ha sido marcado como Cancelado."""
        job_key = f"{JOB_KEY_PREFIX}{job_id}"
        estado = await self.redis.hget(job_key, "estado")
        return estado == EstadoRuntJob.Cancelado.value

    # ==========================================
    # Métodos para la Cola SIMIT
    # ==========================================

    async def create_simit_job(self, conductor_id: str, cedula: str) -> Dict[str, Any]:
        """
        Crea un nuevo trabajo SIMIT con estado 'Pendiente' en Redis.
        """
        job_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        job_key = f"{SIMIT_JOB_KEY_PREFIX}{job_id}"

        job_payload = {
            "job_id": job_id,
            "conductor_id": conductor_id,
            "cedula": cedula,
            "estado": EstadoSimitJob.Pendiente.value,
            "resultado": "",
            "error": "",
            "created_at": now_iso,
            "updated_at": now_iso,
        }

        await self.redis.hset(job_key, mapping=job_payload)
        await self.redis.expire(job_key, JOB_TTL_SEC)
        await self.redis.lpush(SIMIT_QUEUE_KEY, job_id)

        logger.info(f"[SIMIT] Trabajo {job_id} creado y encolado (Conductor={conductor_id}, Cédula={cedula})")
        return {
            "job_id": job_id,
            "estado": EstadoSimitJob.Pendiente,
            "conductor_id": conductor_id,
            "cedula": cedula,
            "created_at": now_iso,
        }

    async def pop_simit_job(self, timeout: int = 2) -> Optional[str]:
        """
        Extrae el siguiente job_id de la cola SIMIT.
        """
        result = await self.redis.brpop(SIMIT_QUEUE_KEY, timeout=timeout)
        if result:
            _, job_id = result
            return job_id
        return None

    async def update_simit_job_status(
        self,
        job_id: str,
        estado: EstadoSimitJob,
        resultado: Optional[Dict[str, Any]] = None,
        error: Optional[str] = None,
    ) -> None:
        """
        Actualiza el estado de la solicitud SIMIT en Redis.
        """
        job_key = f"{SIMIT_JOB_KEY_PREFIX}{job_id}"
        now_iso = datetime.now(timezone.utc).isoformat()

        updates = {
            "estado": estado.value,
            "updated_at": now_iso,
        }

        if resultado is not None:
            updates["resultado"] = json.dumps(resultado, ensure_ascii=False)
        if error is not None:
            updates["error"] = error

        await self.redis.hset(job_key, mapping=updates)
        await self.redis.expire(job_key, JOB_TTL_SEC)
        logger.debug(f"[SIMIT] Trabajo {job_id} actualizado a '{estado.value}'")

    async def get_simit_job_status(self, job_id: str) -> Optional[Dict[str, Any]]:
        """
        Recupera el detalle y estado actual de una solicitud SIMIT desde Redis.
        """
        job_key = f"{SIMIT_JOB_KEY_PREFIX}{job_id}"
        data = await self.redis.hgetall(job_key)

        if not data:
            return None

        resultado_raw = data.get("resultado")
        resultado_obj = None
        if resultado_raw:
            try:
                resultado_obj = json.loads(resultado_raw)
            except Exception:
                resultado_obj = {"raw": resultado_raw}

        error_val = data.get("error") or None

        return {
            "job_id": data.get("job_id", job_id),
            "estado": EstadoSimitJob(data.get("estado", EstadoSimitJob.Pendiente.value)),
            "conductor_id": data.get("conductor_id", ""),
            "cedula": data.get("cedula", ""),
            "resultado": resultado_obj,
            "error": error_val,
            "created_at": data.get("created_at", ""),
            "updated_at": data.get("updated_at", ""),
        }

    async def cancel_simit_job(self, job_id: str) -> bool:
        """
        Marca un trabajo SIMIT como Cancelado y lo remueve de la cola.
        """
        job_key = f"{SIMIT_JOB_KEY_PREFIX}{job_id}"
        exists = await self.redis.exists(job_key)
        if not exists:
            return False

        now_iso = datetime.now(timezone.utc).isoformat()
        await self.redis.hset(
            job_key,
            mapping={
                "estado": EstadoSimitJob.Cancelado.value,
                "error": "Consulta SIMIT cancelada por el usuario.",
                "updated_at": now_iso,
            },
        )
        await self.redis.lrem(SIMIT_QUEUE_KEY, 0, job_id)
        logger.info(f"[SIMIT] Trabajo {job_id} marcado como Cancelado.")
        return True

    async def is_simit_job_canceled(self, job_id: str) -> bool:
        """Verifica si un trabajo SIMIT ha sido marcado como Cancelado."""
        job_key = f"{SIMIT_JOB_KEY_PREFIX}{job_id}"
        estado = await self.redis.hget(job_key, "estado")
        return estado == EstadoSimitJob.Cancelado.value

