import logging
from typing import Optional
import redis.asyncio as aioredis
from app.config import REDIS_URL

logger = logging.getLogger("runt_redis")

_redis_client: Optional[aioredis.Redis] = None


async def get_redis_client() -> aioredis.Redis:
    global _redis_client
    if _redis_client is None:
        logger.info(f"Conectando a Redis en: {REDIS_URL}")
        _redis_client = aioredis.from_url(
            REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
            health_check_interval=30,
        )
    return _redis_client


async def close_redis_client() -> None:
    global _redis_client
    if _redis_client is not None:
        logger.info("Cerrando conexión de Redis...")
        await _redis_client.aclose()
        _redis_client = None
