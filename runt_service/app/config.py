import os
from dotenv import load_dotenv

load_dotenv()

REDIS_URL: str = os.getenv("REDIS_URL", "redis://redis:6379/0")

# Número de trabajadores concurrentes (configurable desde Docker, default 10)
raw_workers = os.getenv("NUM_WORKERS", "10")
try:
    NUM_WORKERS: int = max(1, min(int(raw_workers), 20))
except ValueError:
    NUM_WORKERS = 10

PORT: int = int(os.getenv("PORT", "8001"))
JOB_TIMEOUT_SEC: int = int(os.getenv("JOB_TIMEOUT_SEC", "120"))
JOB_TTL_SEC: int = int(os.getenv("JOB_TTL_SEC", "86400"))  # 24 horas de expiración en Redis
QUEUE_KEY: str = "runt:queue:jobs"
JOB_KEY_PREFIX: str = "runt:job:"

# Configuración de cola SIMIT
SIMIT_QUEUE_KEY: str = "simit:queue:jobs"
SIMIT_JOB_KEY_PREFIX: str = "simit:job:"

# Configuración de cola RUNT Licencia (HU27)
RUNT_LICENCIA_QUEUE_KEY: str = "runt_licencia:queue:jobs"
RUNT_LICENCIA_JOB_KEY_PREFIX: str = "runt_licencia:job:"

# Configuración de cola Policía Nacional (HU34)
POLICIA_QUEUE_KEY: str = "policia:queue:jobs"
POLICIA_JOB_KEY_PREFIX: str = "policia:job:"

# Clave de Anti-Captcha para resolución de reCAPTCHA en portales judiciales
CAPTCHA_API_KEY: str = os.getenv("CAPTCHA_API_KEY", "")

# Configuración de Supabase para guardar en verificaciones_conductor
SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "") or os.getenv("SUPABASE_ANON_KEY", "")

# Clave de autenticación interna para llamadas de servicio a servicio (Backend -> Microservicio)
RUNT_SERVICE_API_KEY: str = os.getenv("RUNT_SERVICE_API_KEY", "lavacarti-internal-secret-key-2026")




