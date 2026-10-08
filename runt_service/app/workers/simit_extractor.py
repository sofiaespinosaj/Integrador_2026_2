import asyncio
import logging
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional, Callable, Awaitable
from playwright.async_api import Playwright, async_playwright

from app.schemas import validar_cedula

logger = logging.getLogger("simit_extractor")

SIMIT_HOME_URL = "https://www.fcm.org.co/simit/#/home-public"


async def execute_simit_extraction(
    conductor_id: str,
    cedula: str,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Ejecuta la automatización para consultar el estado de cuenta de un conductor en el SIMIT.
    Reintenta en caso de errores de red o del portal SIMIT.
    """
    session_timeout = int(os.getenv("SIMIT_SESSION_TIMEOUT_SEC", "60"))
    max_sesiones = int(os.getenv("SIMIT_MAX_SESSIONS", "3"))

    cedula_normalizada = validar_cedula(cedula)

    ultimo_error: Optional[Exception] = None
    for sesion in range(1, max_sesiones + 1):
        if is_canceled and await is_canceled():
            logger.info("Consulta SIMIT cancelada antes de iniciar sesión.")
            return {
                "exito": False,
                "cancelado": True,
                "error": "Consulta SIMIT cancelada por el usuario.",
            }

        try:
            logger.info(f"🌐 [SIMIT] Sesión #{sesion}/{max_sesiones} para Cédula={cedula_normalizada}...")
            return await asyncio.wait_for(
                _ejecutar_sesion_simit(conductor_id, cedula_normalizada, is_canceled),
                timeout=session_timeout,
            )
        except asyncio.TimeoutError:
            ultimo_error = RuntimeError(f"El portal SIMIT tardó más de {session_timeout}s en responder.")
            logger.warning(f"⏱️ [SIMIT] Sesión #{sesion} excedió {session_timeout}s. Reintentando...")
        except Exception as e:
            ultimo_error = e
            logger.warning(f"[SIMIT] Sesión #{sesion} falló: {e}. Reintentando...")
        await asyncio.sleep(1.5)

    raise RuntimeError(
        f"No fue posible consultar el SIMIT tras {max_sesiones} intentos: {ultimo_error}"
    )


async def _ejecutar_sesion_simit(
    conductor_id: str,
    cedula: str,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Automatización de consulta en el portal público del SIMIT con Playwright.
    """
    display_env = os.getenv("DISPLAY")
    has_display = bool(display_env)
    is_headless = os.getenv("HEADLESS", "false" if has_display else "true").lower() in ("true", "1", "yes")

    logger.info(
        f"[SIMIT] Iniciando consulta para Conductor ID='{conductor_id}', Cédula='{cedula}' "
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
                "--window-size=1920,1080",
                "--start-maximized",
            ],
        )

        context = await browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1920, "height": 1080},
        )
        page = await context.new_page()

        try:
            logger.info(f"Navegando a {SIMIT_HOME_URL}...")
            await page.goto(SIMIT_HOME_URL, timeout=45000)

            try:
                await page.wait_for_load_state("domcontentloaded", timeout=15000)
            except Exception:
                pass

            await page.wait_for_timeout(2000)

            if is_canceled and await is_canceled():
                return {"exito": False, "cancelado": True, "error": "Consulta cancelada por el usuario."}

            # 1. Gestión de Popups/Modales flotantes publicitarios (Requisito Técnico #1)
            await _cerrar_modales_simit(page)

            # 2. Ingreso de Datos (Requisito Técnico #2)
            # Buscar el campo de entrada de cédula / búsqueda de estado de cuenta
            input_selector = None
            selectores_input = [
                "input[placeholder*='Ingresa']",
                "input[placeholder*='ingresa']",
                "input[placeholder*='cédula']",
                "input[placeholder*='cedula']",
                "input[placeholder*='documento']",
                "#txtBusqueda",
                "#txtNumeroDocumento",
                "input[type='text']",
                ".form-control",
            ]

            for sel in selectores_input:
                loc = page.locator(sel).first
                if await loc.count() > 0 and await loc.is_visible():
                    input_selector = sel
                    break

            if not input_selector:
                # Intentar esperar 3 segundos adicionales
                await page.wait_for_timeout(3000)
                await _cerrar_modales_simit(page)
                for sel in selectores_input:
                    loc = page.locator(sel).first
                    if await loc.count() > 0 and await loc.is_visible():
                        input_selector = sel
                        break

            if not input_selector:
                raise RuntimeError("No se encontró el campo de búsqueda de cédula/documento en el portal del SIMIT.")

            logger.info(f"Ingresando cédula '{cedula}' en selector '{input_selector}'...")
            campo_input = page.locator(input_selector).first
            await campo_input.click()
            await campo_input.fill("")
            await campo_input.fill(cedula)
            await page.wait_for_timeout(500)

            # Presionar botón de búsqueda (lupa o ENTER)
            logger.info("Ejecutando acción de búsqueda...")
            selectores_lupa = [
                "button:has(.fa-search)",
                "button:has-text('Buscar')",
                "button[type='submit']",
                ".input-group-append button",
                ".search-btn",
                "button.btn-primary",
            ]

            click_exitoso = False
            for sel in selectores_lupa:
                btn = page.locator(sel).first
                if await btn.count() > 0 and await btn.is_visible():
                    try:
                        await btn.click(timeout=3000)
                        click_exitoso = True
                        break
                    except Exception:
                        pass

            if not click_exitoso:
                # Fallback: presionar ENTER en el campo de texto
                await campo_input.press("Enter")

            logger.info("Esperando respuesta del estado de cuenta en SIMIT...")
            await page.wait_for_timeout(3000)

            # Esperar carga de resultados
            try:
                await page.wait_for_load_state("networkidle", timeout=15000)
            except Exception:
                pass

            # 3. Extracción y Análisis de Resultados (Requisito Técnico #3)
            # Leer el cuerpo del HTML/Texto para identificar contadores y mensajes
            cuerpo_texto = await page.locator("body").inner_text()
            cuerpo_lower = cuerpo_texto.lower()

            comparendos = 0
            multas = 0
            acuerdos_pago = 0

            # Buscar patrones numéricos para Comparendos, Multas y Acuerdos de Pago
            comp_match = re.search(r"comparendos?[\s:\-]+(\d+)", cuerpo_lower)
            if comp_match:
                comparendos = int(comp_match.group(1))

            multas_match = re.search(r"multas?[\s:\-]+(\d+)", cuerpo_lower)
            if multas_match:
                multas = int(multas_match.group(1))

            acuerdos_match = re.search(r"acuerdos?(?:\s+de\s+pago)?[\s:\-]+(\d+)", cuerpo_lower)
            if acuerdos_match:
                acuerdos_pago = int(acuerdos_match.group(1))

            # Verificar si hay paz y salvo o no hay hallazgos explícitos
            sin_infracciones_texto = any(
                frase in cuerpo_lower
                for frase in [
                    "no tiene comparendos",
                    "sin comparendos",
                    "paz y salvo",
                    "no registra multas",
                    "0 comparendos",
                    "no se encontraron comparendos",
                ]
            )

            total_hallazgos = comparendos + multas + acuerdos_pago

            if total_hallazgos == 0 or (sin_infracciones_texto and comparendos == 0):
                resultado_enum = "Sin hallazgos"
                detalle = "El conductor se encuentra a paz y salvo en el SIMIT"
            else:
                resultado_enum = "Con hallazgos"
                detalle = (
                    f"Comparendos: {comparendos}, Multas: {multas}, Acuerdos de pago: {acuerdos_pago}. "
                    "El conductor registra infracciones o acuerdos pendientes en el SIMIT."
                )

            # Generar captura de pantalla de evidencia
            recordings_dir = Path("/app/recordings") if os.path.exists("/app/recordings") else Path("./recordings")
            recordings_dir.mkdir(parents=True, exist_ok=True)
            timestamp_str = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
            evidencia_filename = f"simit_{cedula}_{timestamp_str}.png"
            evidencia_filepath = recordings_dir / evidencia_filename

            try:
                await page.screenshot(path=str(evidencia_filepath), full_page=True)
                evidencia_url = str(evidencia_filepath)
            except Exception as e:
                logger.warning(f"No se pudo guardar la captura de pantalla: {e}")
                evidencia_url = f"evidencia_simit_{cedula}_{timestamp_str}.png"

            now_iso = datetime.now(timezone.utc).isoformat()

            # Reglas de negocio para revisado_por y revisado_at
            if resultado_enum == "Sin hallazgos":
                revisado_por = None
                revisado_at = now_iso
            else:
                revisado_por = None
                revisado_at = None

            resultado_final = {
                "exito": True,
                "conductor_id": conductor_id,
                "cedula": cedula,
                "fuente": "SIMIT",
                "resultado": resultado_enum,
                "detalle": detalle,
                "comparendos": comparendos,
                "multas": multas,
                "acuerdos_pago": acuerdos_pago,
                "evidencia_url": evidencia_url,
                "consultado_at": now_iso,
                "revisado_por": revisado_por,
                "revisado_at": revisado_at,
            }

            logger.info(
                f"✅ [SIMIT] Consulta exitosa para cédula '{cedula}'. "
                f"Resultado: '{resultado_enum}' | Detalle: {detalle}"
            )
            return resultado_final

        finally:
            await context.close()
            await browser.close()


async def _cerrar_modales_simit(page) -> None:
    """
    Cierra avisos publicitarios, modales informativos u overlays emergentes en el portal del SIMIT.
    """
    selectores_cerrar = [
        ".modal-content button.close",
        ".modal-header button.close",
        "button.close",
        "button:has-text('×')",
        "button:has-text('X')",
        ".modal button:has-text('Cerrar')",
        ".fa-times",
        ".ng-trigger-fadeAnimation button",
        "div[role='dialog'] button",
        ".popup-close",
        ".modal-close",
    ]

    for _ in range(2):
        for sel in selectores_cerrar:
            try:
                btn = page.locator(sel).first
                if await btn.count() > 0 and await btn.is_visible():
                    logger.info(f"Cerrando modal emergente SIMIT con selector '{sel}'...")
                    await btn.click(force=True, timeout=2000)
                    await page.wait_for_timeout(600)
                    break
            except Exception:
                pass

        try:
            await page.keyboard.press("Escape")
        except Exception:
            pass
        await page.wait_for_timeout(300)
