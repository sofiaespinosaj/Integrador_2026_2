import pytest
import asyncio
from app.core.redis_client import get_redis_client
from app.core.queue_manager import QueueManager
from app.schemas import EstadoRuntJob


@pytest.mark.anyio
async def test_queue_lifecycle_and_state_transitions():
    redis = await get_redis_client()
    queue_mgr = QueueManager(redis)

    # Usar clave de cola de prueba para que los workers activos del contenedor no lo consuman
    queue_test_key = "runt:queue:test_isolated"
    job_id = "test-job-uuid-1234"
    await redis.lpush(queue_test_key, job_id)

    # 1. Desapilar de la cola de prueba
    popped = await redis.brpop(queue_test_key, timeout=1)
    assert popped is not None
    assert popped[1] == job_id

    # 4. Transición a Procesando
    await queue_mgr.update_job_status(job_id, EstadoRuntJob.Procesando)
    status_processing = await queue_mgr.get_job_status(job_id)
    assert status_processing["estado"] == EstadoRuntJob.Procesando

    # 5. Transición a Procesado con resultado
    payload_resultado = {"marca": "MAZDA", "modelo": 2021}
    await queue_mgr.update_job_status(
        job_id, EstadoRuntJob.Procesado, resultado=payload_resultado
    )
    status_processed = await queue_mgr.get_job_status(job_id)
    assert status_processed["estado"] == EstadoRuntJob.Procesado
    assert status_processed["resultado"] == payload_resultado

    # 6. Transición a Error con mensaje
    await queue_mgr.update_job_status(
        job_id, EstadoRuntJob.Error, error="Fallo en la prueba"
    )
    status_error = await queue_mgr.get_job_status(job_id)
    assert status_error["estado"] == EstadoRuntJob.Error
    assert status_error["error"] == "Fallo en la prueba"

    # 7. Caso de Inconsistencia de Propietarios en RUNT:
    # Debe quedar como 'Procesado' pero con campo 'error' indicando la inconsistencia
    payload_inconsistencia = {
        "exito": False,
        "inconsistencia": True,
        "placa": "OUI42G",
        "cedula": "1053860546",
        "error": "Los datos registrados no corresponden con los propietarios activos para el vehículo consultado.",
    }
    await queue_mgr.update_job_status(
        job_id,
        EstadoRuntJob.Procesado,
        resultado=payload_inconsistencia,
        error="Los datos registrados no corresponden con los propietarios activos para el vehículo consultado.",
    )
    status_inconsistencia = await queue_mgr.get_job_status(job_id)
    assert status_inconsistencia["estado"] == EstadoRuntJob.Procesado
    assert status_inconsistencia["resultado"]["inconsistencia"] is True
    assert (
        status_inconsistencia["error"]
        == "Los datos registrados no corresponden con los propietarios activos para el vehículo consultado."
    )
