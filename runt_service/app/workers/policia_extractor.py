import asyncio
import logging
import os
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Callable, Awaitable
import httpx
try:
    from playwright.async_api import Playwright, async_playwright
except ImportError:
    Playwright = None
    async_playwright = None

from app.config import CAPTCHA_API_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL
from app.schemas import validar_cedula

logger = logging.getLogger("policia_extractor")

POLICIA_PORTAL_URL = "https://antecedentes.policia.gov.co:7005/WebJudicial/index.xhtml"
ANTI_CAPTCHA_CREATE_TASK_URL = "https://api.anti-captcha.com/createTask"
ANTI_CAPTCHA_GET_RESULT_URL = "https://api.anti-captcha.com/getTaskResult"


def clasificar_texto_policia(texto_completo: str) -> Dict[str, str]:
    """
    Clasifica de manera determinista el resultado de la consulta judicial
    de la Policía Nacional según el contenido textual de la certificación.
    """
    if not texto_completo or not texto_completo.strip():
        return {
            "resultado": "error_consulta",
            "detalle": "No se obtuvo contenido legible del portal de la Policía Nacional.",
        }

    import unicodedata
    sin_tildes = (
        unicodedata.normalize("NFKD", texto_completo)
        .encode("ASCII", "ignore")
        .decode("utf-8")
        .upper()
    )

    # Caso 1: Certificado limpio sin asuntos judiciales
    if (
        re.search(r"\bNO\s+TIENE\s+ASUNTOS\s+PENDIENTES\s+CON\s+LAS\s+AUTORIDADES\s+JUDICIALES\b", sin_tildes)
        or re.search(r"\bNO\s+REGISTRA\s+ANTECEDENTES\b", sin_tildes)
    ):
        return {
            "resultado": "aprobado",
            "detalle": "El ciudadano NO TIENE ASUNTOS PENDIENTES CON LAS AUTORIDADES JUDICIALES según certificación oficial de la Policía Nacional.",
        }

    # Caso 2: Tiene antecedentes o requerimientos judiciales activos
    if (
        re.search(r"\bTIENE\s+ASUNTOS\s+PENDIENTES\b", sin_tildes)
        or re.search(r"\bREGISTRA\s+ANTECEDENTES\b", sin_tildes)
        or re.search(r"\bORDEN\s+DE\s+CAPTURA\b", sin_tildes)
        or re.search(r"\bREQUERIDO\s+POR\s+AUTORIDAD\b", sin_tildes)
        or re.search(r"\bCONDENA\s+VIGENTE\b", sin_tildes)
        or re.search(r"\bANOTACIONES\s+JUDICIALES\b", sin_tildes)
    ):
        return {
            "resultado": "con_hallazgos",
            "detalle": "El portal de la Policía Nacional reporta que el ciudadano registra antecedentes o requerimientos judiciales pendientes.",
        }

    # Caso 3: Fallos técnicos del portal
    if (
        "ERROR EN EL SISTEMA" in sin_tildes
        or "NO SE PUDO ESTABLECER COMUNICACION" in sin_tildes
        or "INTENTE MAS TARDE" in sin_tildes
        or "SERVICIO NO DISPONIBLE" in sin_tildes
    ):
        return {
            "resultado": "error_consulta",
            "detalle": "El portal de la Policía Nacional reportó una falla técnica transitoria durante la consulta.",
        }

    # Caso 4: Ambiguo por precaución
    return {
        "resultado": "con_hallazgos",
        "detalle": f"Respuesta ambigua del portal de Policía Nacional: '{texto_completo[:160]}...'. Escalar a revisión.",
    }


async def _resolver_recaptcha_anticaptcha(
    site_key: str,
    page_url: str,
) -> Optional[str]:
    """
    Envía y sondea la resolución de reCAPTCHA en el servicio Anti-Captcha.
    """
    if not CAPTCHA_API_KEY:
        logger.warning("⚠️ CAPTCHA_API_KEY no está configurada. No es posible resolver el captcha externamente.")
        return None

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            logger.info("Enviando tarea de resolución reCAPTCHA a Anti-Captcha...")
            task_payload = {
                "clientKey": CAPTCHA_API_KEY,
                "task": {
                    "type": "RecaptchaV2EnterpriseTaskProxyless",
                    "websiteURL": page_url,
                    "websiteKey": site_key,
                },
            }

            resp = await client.post(ANTI_CAPTCHA_CREATE_TASK_URL, json=task_payload)
            data = resp.json()

            if data.get("errorId", 0) != 0:
                logger.warning(f"Fallback a RecaptchaV2 normal debido a: {data.get('errorDescription')}")
                task_payload["task"]["type"] = "RecaptchaV2TaskProxyless"
                resp = await client.post(ANTI_CAPTCHA_CREATE_TASK_URL, json=task_payload)
                data = resp.json()

            if data.get("errorId", 0) != 0:
                logger.error(f"Error creando tarea en Anti-Captcha: {data.get('errorDescription')}")
                return None

            task_id = data.get("taskId")
            logger.info(f"Tarea Anti-Captcha creada con ID: {task_id}. Esperando resolución...")

            # Polling con timeout de 90 segundos
            for intento in range(1, 19):
                await asyncio.sleep(5)
                res_resp = await client.post(
                    ANTI_CAPTCHA_GET_RESULT_URL,
                    json={"clientKey": CAPTCHA_API_KEY, "taskId": task_id},
                )
                res_data = res_resp.json()

                if res_data.get("status") == "ready":
                    token = res_data.get("solution", {}).get("gRecaptchaResponse")
                    logger.info("✅ Anti-Captcha resolvió exitosamente el reCAPTCHA.")
                    return token
                elif res_data.get("errorId", 0) != 0:
                    logger.error(f"Error en tarea Anti-Captcha: {res_data.get('errorDescription')}")
                    return None

            logger.error("Timeout esperando resolución en Anti-Captcha.")
            return None
    except Exception as exc:
        logger.error(f"Excepción comunicando con Anti-Captcha: {exc}", exc_info=True)
        return None


async def _subir_evidencia_supabase(
    conductor_id: str,
    screenshot_bytes: bytes,
) -> Optional[str]:
    """
    Sube la captura de pantalla probatoria al bucket de Supabase Storage.
    """
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        return None

    try:
        filename = f"policia_{conductor_id}_{int(datetime.now().timestamp())}_{uuid.uuid4().hex[:6]}.png"
        endpoint = f"{SUPABASE_URL.rstrip('/')}/storage/v1/object/evidencias-verificaciones/{filename}"

        headers = {
            "apikey": SUPABASE_SERVICE_ROLE_KEY,
            "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
            "Content-Type": "image/png",
            "x-upsert": "true",
        }

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(endpoint, content=screenshot_bytes, headers=headers)
            if resp.status_code in (200, 201):
                public_url = f"{SUPABASE_URL.rstrip('/')}/storage/v1/object/public/evidencias-verificaciones/{filename}"
                logger.info(f"📸 Evidencia subida a Supabase Storage: {public_url}")
                return public_url
            else:
                logger.warning(f"No se pudo subir screenshot a Supabase Storage HTTP {resp.status_code}: {resp.text}")
                return None
    except Exception as e:
        logger.error(f"Error subiendo evidencia de screenshot a Supabase: {e}")
        return None


async def execute_policia_extraction(
    conductor_id: str,
    cedula: str,
    primer_apellido: Optional[str] = None,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Punto de entrada principal para el worker de consulta en la Policía Nacional.
    Maneja reintentos automáticos ante fallas transitorias de red o del portal.
    """
    session_timeout = int(os.getenv("POLICIA_SESSION_TIMEOUT_SEC", "120"))
    max_sesiones = int(os.getenv("POLICIA_MAX_SESSIONS", "2"))

    cedula_normalizada = validar_cedula(cedula)

    ultimo_error: Optional[Exception] = None
    for sesion in range(1, max_sesiones + 1):
        if is_canceled and await is_canceled():
            logger.info("Consulta Policía cancelada antes de iniciar sesión.")
            return {
                "exito": False,
                "cancelado": True,
                "error": "Consulta Policía cancelada por el usuario.",
            }

        try:
            logger.info(f"🌐 [POLICÍA] Sesión #{sesion}/{max_sesiones} para Cédula={cedula_normalizada}...")
            return await asyncio.wait_for(
                _ejecutar_sesion_policia(conductor_id, cedula_normalizada, is_canceled),
                timeout=session_timeout,
            )
        except asyncio.TimeoutError:
            ultimo_error = RuntimeError(f"El portal de Policía tardó más de {session_timeout}s en responder.")
            logger.warning(f"⏱️ [POLICÍA] Sesión #{sesion} excedió {session_timeout}s. Reintentando...")
        except Exception as e:
            ultimo_error = e
            logger.warning(f"[POLICÍA] Sesión #{sesion} falló: {e}. Reintentando...")
        await asyncio.sleep(2)

    raise RuntimeError(
        f"No fue posible consultar la Policía Nacional tras {max_sesiones} intentos: {ultimo_error}"
    )


async def _ejecutar_sesion_policia(
    conductor_id: str,
    cedula: str,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Automatización de navegación headless con Playwright en el portal de la Policía Nacional.
    """
    display_env = os.getenv("DISPLAY")
    has_display = bool(display_env)
    is_headless = os.getenv("HEADLESS", "false" if has_display else "true").lower() in ("true", "1", "yes")

    logger.info(
        f"[POLICÍA] Navegando con Playwright para Conductor='{conductor_id}', Cédula='{cedula}' "
        f"[Headless: {is_headless}]..."
    )

    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            headless=is_headless,
            args=[
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-blink-features=AutomationControlled",
                "--window-size=1280,720",
            ],
        )

        context = await browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1280, "height": 720},
        )
        page = await context.new_page()

        try:
            logger.info(f"Navegando a {POLICIA_PORTAL_URL}...")
            await page.goto(POLICIA_PORTAL_URL, timeout=45000)

            try:
                await page.wait_for_load_state("domcontentloaded", timeout=15000)
            except Exception:
                pass

            if is_canceled and await is_canceled():
                return {"exito": False, "cancelado": True, "error": "Cancelado por el usuario."}

            # ========================================================
            # PASO 1: Aceptación de Términos (PrimeFaces radio + botón)
            # ========================================================
            logger.info("[POLICÍA] Aceptando términos y condiciones...")
            label_acepto = page.locator("label[for='aceptaOption:0'], label:has-text('Acepto')").first
            radio_acepto = page.locator("#aceptaOption\\:0, input[id*='aceptaOption'][value='true']").first

            if await label_acepto.count() > 0:
                await label_acepto.click()
            elif await radio_acepto.count() > 0:
                await radio_acepto.click(force=True)

            try:
                await page.wait_for_selector("#continuarBtn:not([disabled])", timeout=6000)
            except Exception:
                pass

            await page.wait_for_timeout(500)

            btn_continuar = page.locator("#continuarBtn, button[id*='continuarBtn'], input[id*='continuarBtn'], button:has-text('Enviar')").first
            if await btn_continuar.count() > 0:
                await btn_continuar.click()
            else:
                await page.keyboard.press("Enter")

            # Esperar carga del formulario de cédula
            try:
                await page.wait_for_selector("#cedulaInput, input[name*='cedulaInput']", timeout=15000)
            except Exception:
                await page.wait_for_timeout(3000)

            if is_canceled and await is_canceled():
                return {"exito": False, "cancelado": True, "error": "Cancelado por el usuario."}

            # ========================================================
            # PASO 2: Diligenciamiento de Formulario de Consulta
            # ========================================================
            logger.info(f"[POLICÍA] Ingresando cédula '{cedula}'...")
            
            select_tipo = page.locator("select[id*='cedulaTipo'], select[name*='cedulaTipo']").first
            if await select_tipo.count() > 0 and await select_tipo.is_visible():
                try:
                    await select_tipo.select_option(value="cc")
                except Exception:
                    pass

            input_cedula = page.locator("#cedulaInput, input[id*='cedulaInput'], input[name*='cedulaInput'], input[id*='numeroDoc'], input[type='text']:visible").first
            if await input_cedula.count() > 0:
                await input_cedula.fill("")
                await input_cedula.fill(cedula)
            else:
                raise RuntimeError("No se encontró el campo de número de cédula en el portal de la Policía.")

            # ========================================================
            # PASO 3: Detección y Resolución de reCAPTCHA
            # ========================================================
            # Sitekey oficial del portal de antecedentes de Policía Nacional
            sitekey = "6LcsIwQaAAAAAFCsaI-dkR6hgKsZwwJRsmE0tIJH"
            try:
                iframe = page.locator("iframe[src*='recaptcha']").first
                if await iframe.count() > 0:
                    src = await iframe.get_attribute("src")
                    m = re.search(r"[?&]k=([^&]+)", src or "")
                    if m:
                        sitekey = m.group(1)
            except Exception as ex_sk:
                logger.debug(f"[POLICÍA] Extrayendo sitekey de iframe: {ex_sk}")

            if CAPTCHA_API_KEY and sitekey:
                logger.info(f"[POLICÍA] Resolviendo reCAPTCHA con Anti-Captcha (Sitekey={sitekey[:12]}...)...")
                token_captcha = await _resolver_recaptcha_anticaptcha(sitekey, page.url)
                if token_captcha:
                    logger.info("[POLICÍA] Inyectando token resuelto y activando callbacks...")
                    await page.evaluate("""(token) => {
                        const elems = document.querySelectorAll('[name="g-recaptcha-response"], #g-recaptcha-response');
                        elems.forEach(el => {
                            el.value = token;
                            el.innerHTML = token;
                            el.style.display = 'block';
                            el.dispatchEvent(new Event('input', { bubbles: true }));
                            el.dispatchEvent(new Event('change', { bubbles: true }));
                        });

                        try {
                            if (window.___grecaptcha_cfg && window.___grecaptcha_cfg.clients) {
                                for (const cid of Object.keys(window.___grecaptcha_cfg.clients)) {
                                    const client = window.___grecaptcha_cfg.clients[cid];
                                    for (const k of Object.keys(client)) {
                                        const val = client[k];
                                        if (val && typeof val === 'object') {
                                            if (typeof val.callback === 'function') {
                                                val.callback(token);
                                            }
                                        }
                                    }
                                }
                            }
                        } catch (e) {}
                    }""", token_captcha)
                    await page.wait_for_timeout(1000)
                else:
                    logger.warning("[POLICÍA] No se obtuvo token de Anti-Captcha. Procediendo con intento de envío...")

            # Clic en botón "Consultar"
            btn_consultar = page.locator("#j_idt17, button[id*='consultarBtn'], input[id*='consultarBtn'], button:has-text('Consultar'), button[type='submit']").first
            if await btn_consultar.count() > 0:
                await btn_consultar.click()
            else:
                await page.keyboard.press("Enter")

            # Esperar renderizado del certificado de respuesta
            await page.wait_for_timeout(5000)
            try:
                await page.wait_for_load_state("networkidle", timeout=10000)
            except Exception:
                pass

            # ========================================================
            # PASO 4: Extracción de Texto, Captura y Evidencia
            # ========================================================
            cuerpo_texto = await page.locator("body").inner_text()
            clasificacion = clasificar_texto_policia(cuerpo_texto)

            # Tomar screenshot como soporte probatorio para Supabase Storage
            screenshot_bytes = await page.screenshot(full_page=True)
            evidencia_url = await _subir_evidencia_supabase(conductor_id, screenshot_bytes)

            now_iso = datetime.now(timezone.utc).isoformat()

            resultado_final = {
                "exito": True,
                "conductor_id": conductor_id,
                "cedula": cedula,
                "fuente": "policia",
                "resultado": clasificacion["resultado"],
                "detalle": clasificacion["detalle"],
                "evidencia_url": evidencia_url,
                "consultado_at": now_iso,
                "revisado_por": None,
                "revisado_at": now_iso if clasificacion["resultado"] == "aprobado" else None,
            }

            logger.info(
                f"✅ [POLICÍA] Consulta completada para cédula '{cedula}'. "
                f"Resultado='{clasificacion['resultado']}' | Detalle='{clasificacion['detalle']}'"
            )
            return resultado_final

        finally:
            await context.close()
            await browser.close()
