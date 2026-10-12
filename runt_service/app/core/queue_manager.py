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
    RUNT_LICENCIA_JOB_KEY_PREFIX,
    RUNT_LICENCIA_QUEUE_KEY,
    POLICIA_JOB_KEY_PREFIX,
    POLICIA_QUEUE_KEY,
)
from app.schemas import (
    EstadoRuntJob,
    EstadoSimitJob,
    EstadoRuntLicenciaJob,
    EstadoPoliciaJob,
)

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

    # ==========================================
    # Métodos para RUNT Licencias (HU27)
    # ==========================================

    async def create_runt_licencia_job(
        self,
        conductor_id: str,
        cedula: str,
        primer_apellido: str,
        tipo_documento: str = "C",
    ) -> Dict[str, Any]:
        """
        Crea un nuevo trabajo de verificación de Licencia RUNT con estado 'Pendiente',
        guarda metadatos en Redis y lo encola en queue:runt_licencia:jobs.
        """
        job_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        job_key = f"{RUNT_LICENCIA_JOB_KEY_PREFIX}{job_id}"

        job_payload = {
            "job_id": job_id,
            "conductor_id": conductor_id,
            "cedula": cedula,
            "primer_apellido": primer_apellido,
            "tipo_documento": tipo_documento,
            "estado": EstadoRuntLicenciaJob.Pendiente.value,
            "resultado": "",
            "error": "",
            "created_at": now_iso,
            "updated_at": now_iso,
        }

        await self.redis.hset(job_key, mapping=job_payload)
        await self.redis.expire(job_key, JOB_TTL_SEC)
        await self.redis.lpush(RUNT_LICENCIA_QUEUE_KEY, job_id)

        logger.info(
            f"[RUNT LICENCIA] Trabajo {job_id} creado y encolado "
            f"(Conductor={conductor_id}, Cédula={cedula}, PrimerApellido={primer_apellido})"
        )
        return {
            "job_id": job_id,
            "estado": EstadoRuntLicenciaJob.Pendiente,
            "conductor_id": conductor_id,
            "cedula": cedula,
            "primer_apellido": primer_apellido,
            "created_at": now_iso,
        }

    async def pop_runt_licencia_job(self, timeout: int = 2) -> Optional[str]:
        """
        Extrae de forma atómica y bloqueante el siguiente job_id de la cola de licencias RUNT.
        """
        result = await self.redis.brpop(RUNT_LICENCIA_QUEUE_KEY, timeout=timeout)
        if result:
            _, job_id = result
            return job_id
        return None

    async def update_runt_licencia_job_status(
        self,
        job_id: str,
        estado: EstadoRuntLicenciaJob,
        resultado: Optional[Dict[str, Any]] = None,
        error: Optional[str] = None,
    ) -> None:
        """
        Actualiza el estado de la solicitud de licencia RUNT en Redis.
        """
        job_key = f"{RUNT_LICENCIA_JOB_KEY_PREFIX}{job_id}"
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
        logger.debug(f"[RUNT LICENCIA] Trabajo {job_id} actualizado a '{estado.value}'")

    async def get_runt_licencia_job_status(self, job_id: str) -> Optional[Dict[str, Any]]:
        """
        Recupera el detalle y estado actual de una solicitud de licencia RUNT desde Redis.
        """
        job_key = f"{RUNT_LICENCIA_JOB_KEY_PREFIX}{job_id}"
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
            "estado": EstadoRuntLicenciaJob(data.get("estado", EstadoRuntLicenciaJob.Pendiente.value)),
            "conductor_id": data.get("conductor_id", ""),
            "cedula": data.get("cedula", ""),
            "primer_apellido": data.get("primer_apellido", ""),
            "resultado": resultado_obj,
            "error": error_val,
            "created_at": data.get("created_at", ""),
            "updated_at": data.get("updated_at", ""),
        }

    async def cancel_runt_licencia_job(self, job_id: str) -> bool:
        """
        Marca un trabajo de licencia RUNT como Cancelado y lo remueve de la cola.
        """
        job_key = f"{RUNT_LICENCIA_JOB_KEY_PREFIX}{job_id}"
        exists = await self.redis.exists(job_key)
        if not exists:
            return False

        now_iso = datetime.now(timezone.utc).isoformat()
        await self.redis.hset(
            job_key,
            mapping={
                "estado": EstadoRuntLicenciaJob.Cancelado.value,
                "error": "Consulta de licencia RUNT cancelada por el usuario.",
                "updated_at": now_iso,
            },
        )
        await self.redis.lrem(RUNT_LICENCIA_QUEUE_KEY, 0, job_id)
        logger.info(f"[RUNT LICENCIA] Trabajo {job_id} marcado como Cancelado.")
        return True

    async def is_runt_licencia_job_canceled(self, job_id: str) -> bool:
        """Verifica si un trabajo de licencia RUNT ha sido marcado como Cancelado."""
        job_key = f"{RUNT_LICENCIA_JOB_KEY_PREFIX}{job_id}"
        estado = await self.redis.hget(job_key, "estado")
        return estado == EstadoRuntLicenciaJob.Cancelado.value

    # ==========================================
    # Métodos para Policía Nacional (HU34)
    # ==========================================

    async def create_policia_job(
        self,
        conductor_id: str,
        cedula: str,
        primer_apellido: Optional[str] = None,
        tipo_documento: str = "CC",
    ) -> Dict[str, Any]:
        """
        Crea un nuevo trabajo de verificación en la Policía Nacional con estado 'Pendiente',
        guarda metadatos en Redis y lo encola en queue:policia:jobs.
        """
        job_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        job_key = f"{POLICIA_JOB_KEY_PREFIX}{job_id}"

        job_payload = {
            "job_id": job_id,
            "conductor_id": conductor_id,
            "cedula": cedula,
            "primer_apellido": primer_apellido or "",
            "tipo_documento": tipo_documento,
            "estado": EstadoPoliciaJob.Pendiente.value,
            "resultado": "",
            "error": "",
            "created_at": now_iso,
            "updated_at": now_iso,
        }

        await self.redis.hset(job_key, mapping=job_payload)
        await self.redis.expire(job_key, JOB_TTL_SEC)
        await self.redis.lpush(POLICIA_QUEUE_KEY, job_id)

        logger.info(
            f"[POLICIA] Trabajo {job_id} creado y encolado (Conductor={conductor_id}, Cédula={cedula})"
        )
        return {
            "job_id": job_id,
            "estado": EstadoPoliciaJob.Pendiente,
            "conductor_id": conductor_id,
            "cedula": cedula,
            "created_at": now_iso,
        }

    async def pop_policia_job(self, timeout: int = 2) -> Optional[str]:
        """
        Extrae de forma atómica y bloqueante el siguiente job_id de la cola de la Policía Nacional.
        """
        result = await self.redis.brpop(POLICIA_QUEUE_KEY, timeout=timeout)
        if result:
            _, job_id = result
            return job_id
        return None

    async def update_policia_job_status(
        self,
        job_id: str,
        estado: EstadoPoliciaJob,
        resultado: Optional[Dict[str, Any]] = None,
        error: Optional[str] = None,
    ) -> None:
        """
        Actualiza el estado de la solicitud de Policía Nacional en Redis.
        """
        job_key = f"{POLICIA_JOB_KEY_PREFIX}{job_id}"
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
        logger.debug(f"[POLICIA] Trabajo {job_id} actualizado a '{estado.value}'")

    async def get_policia_job_status(self, job_id: str) -> Optional[Dict[str, Any]]:
        """
        Recupera el detalle y estado actual de una solicitud de Policía Nacional desde Redis.
        """
        job_key = f"{POLICIA_JOB_KEY_PREFIX}{job_id}"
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
            "estado": EstadoPoliciaJob(data.get("estado", EstadoPoliciaJob.Pendiente.value)),
            "conductor_id": data.get("conductor_id", ""),
            "cedula": data.get("cedula", ""),
            "primer_apellido": data.get("primer_apellido", ""),
            "resultado": resultado_obj,
            "error": error_val,
            "created_at": data.get("created_at", ""),
            "updated_at": data.get("updated_at", ""),
        }

    async def cancel_policia_job(self, job_id: str) -> bool:
        """
        Marca un trabajo de Policía Nacional como Cancelado y lo remueve de la cola.
        """
        job_key = f"{POLICIA_JOB_KEY_PREFIX}{job_id}"
        exists = await self.redis.exists(job_key)
        if not exists:
            return False

        now_iso = datetime.now(timezone.utc).isoformat()
        await self.redis.hset(
            job_key,
            mapping={
                "estado": EstadoPoliciaJob.Cancelado.value,
                "error": "Consulta de Policía Nacional cancelada por el usuario.",
                "updated_at": now_iso,
            },
        )
        await self.redis.lrem(POLICIA_QUEUE_KEY, 0, job_id)
        logger.info(f"[POLICIA] Trabajo {job_id} marcado como Cancelado.")
        return True

    async def is_policia_job_canceled(self, job_id: str) -> bool:
        """Verifica si un trabajo de Policía Nacional ha sido marcado como Cancelado."""
        job_key = f"{POLICIA_JOB_KEY_PREFIX}{job_id}"
        estado = await self.redis.hget(job_key, "estado")
        return estado == EstadoPoliciaJob.Cancelado.value


