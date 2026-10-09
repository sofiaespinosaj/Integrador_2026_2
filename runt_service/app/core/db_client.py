import logging
import uuid
from typing import Any, Dict, Optional
import httpx

from app.config import SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL

logger = logging.getLogger("db_client")


async def guardar_verificacion_conductor(
    conductor_id: str,
    fuente: str,
    resultado: str,
    detalle: str,
    consultado_at: str,
    evidencia_url: Optional[str] = None,
    revisado_por: Optional[str] = None,
    revisado_at: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Guarda la traza de la consulta realizada en la tabla 'verificaciones_conductor' de Supabase.
    """
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        logger.warning(
            "⚠️ SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY no configuradas. Omitiendo persistencia en BD."
        )
        return None

    # Normalización para los tipos ENUM de PostgreSQL en Supabase
    fuente_enum = fuente.lower() if fuente else "simit"
    if fuente_enum not in ("simit", "runt", "policia"):
        fuente_enum = "simit"

    resultado_str = str(resultado).strip().lower()
    if resultado_str in ("sin hallazgos", "sin_hallazgos", "aprobado", "paz y salvo"):
        resultado_enum = "aprobado"
    elif resultado_str in ("con hallazgos", "con_hallazgos"):
        resultado_enum = "con_hallazgos"
    else:
        resultado_enum = "error_consulta"

    endpoint_url = f"{SUPABASE_URL.rstrip('/')}/rest/v1/verificaciones_conductor"

    # Validar que revisado_por sea un UUID válido para PostgreSQL, si no es un UUID válido se envía None
    revisado_por_uuid = None
    if revisado_por:
        try:
            revisado_por_uuid = str(uuid.UUID(str(revisado_por)))
        except (ValueError, TypeError):
            revisado_por_uuid = None

    payload = {
        "id": str(uuid.uuid4()),
        "conductor_id": conductor_id,
        "fuente": fuente_enum,
        "resultado": resultado_enum,
        "detalle": detalle,
        "evidencia_url": evidencia_url,
        "consultado_at": consultado_at,
        "revisado_por": revisado_por_uuid,
        "revisado_at": revisado_at,
    }

    headers = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(endpoint_url, json=payload, headers=headers)
            if response.status_code in (200, 201):
                logger.info(
                    f"✅ Traza de verificación ({fuente}) guardada en 'verificaciones_conductor' "
                    f"para conductor {conductor_id}."
                )
                
                # Acción final sobre el estado del conductor tras verificación SIMIT
                if fuente_enum == "simit":
                    nuevo_estado = "aprobado" if resultado_enum == "aprobado" else "rechazado"
                    cond_payload = {"estado_verificacion": nuevo_estado}
                    if nuevo_estado == "rechazado":
                        cond_payload["estado_disponibilidad"] = "inactivo"
                    
                    cond_url = f"{SUPABASE_URL.rstrip('/')}/rest/v1/conductores?id=eq.{conductor_id}"
                    upd_res = await client.patch(cond_url, json=cond_payload, headers=headers)
                    if upd_res.status_code in (200, 204):
                        logger.info(f"✅ Estado del conductor {conductor_id} actualizado a '{nuevo_estado}' en 'conductores'.")
                    else:
                        logger.error(f"⚠️ Error actualizando estado de conductor {conductor_id}: HTTP {upd_res.status_code} {upd_res.text}")

                # Acción final sobre licencia y conductor tras verificación RUNT (HU27)
                elif fuente_enum == "runt":
                    # 1. Actualizar licencias_conduccion
                    lic_payload = {
                        "runt_verificado": True,
                        "runt_resultado": resultado_enum,
                        "runt_consultado_at": consultado_at,
                        "runt_detalle": detalle,
                    }
                    lic_url = f"{SUPABASE_URL.rstrip('/')}/rest/v1/licencias_conduccion?conductor_id=eq.{conductor_id}"
                    upd_lic = await client.patch(lic_url, json=lic_payload, headers=headers)
                    if upd_lic.status_code in (200, 204):
                        logger.info(f"✅ Trazabilidad RUNT actualizada en 'licencias_conduccion' para conductor {conductor_id}.")
                    else:
                        logger.warning(f"⚠️ Nota: No se actualizó 'licencias_conduccion' ({upd_lic.status_code}): {upd_lic.text}")

                    # 2. Si hay hallazgos o error, pasar conductor a rechazado / inactivo
                    if resultado_enum != "aprobado":
                        cond_payload = {
                            "estado_verificacion": "rechazado",
                            "estado_disponibilidad": "inactivo",
                        }
                        cond_url = f"{SUPABASE_URL.rstrip('/')}/rest/v1/conductores?id=eq.{conductor_id}"
                        upd_cond = await client.patch(cond_url, json=cond_payload, headers=headers)
                        if upd_cond.status_code in (200, 204):
                            logger.info(f"⚠️ Conductor {conductor_id} actualizado a 'rechazado'/'inactivo' debido a hallazgos en RUNT.")
                        else:
                            logger.warning(f"⚠️ Error actualizando conductor: HTTP {upd_cond.status_code} {upd_cond.text}")

                data = response.json()
                return data[0] if isinstance(data, list) and data else payload
            else:
                logger.error(
                    f"❌ Error al guardar en 'verificaciones_conductor' HTTP {response.status_code}: {response.text}"
                )
                return None
    except Exception as e:
        logger.error(f"❌ Excepción al comunicarse con Supabase REST API: {e}", exc_info=True)
        return None
