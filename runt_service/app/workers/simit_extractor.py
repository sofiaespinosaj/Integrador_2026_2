import asyncio
import logging
import os
import re
from datetime import datetime, timezone
from typing import Any, Dict, Optional, Callable, Awaitable
try:
    from playwright.async_api import Playwright, async_playwright
except ImportError:
    Playwright = None
    async_playwright = None

from app.schemas import validar_cedula

logger = logging.getLogger("simit_extractor")

SIMIT_HOME_URL = "https://www.fcm.org.co/simit/#/home_public"


def clasificar_texto_simit(cuerpo_texto: str) -> Dict[str, Any]:
    """
    Analiza el contenido textual retornado por el portal del SIMIT para extraer
    contadores de comparendos, multas y acuerdos de pago, y clasifica el estado del conductor.
    """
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
            "no posee comparendos",
            "no presenta comparendos",
        ]
    )

    total_hallazgos = comparendos + multas + acuerdos_pago

    if total_hallazgos == 0 or (sin_infracciones_texto and comparendos == 0 and multas == 0 and acuerdos_pago == 0):
        resultado_enum = "Sin hallazgos"
        resultado = "aprobado"
        detalle = "El conductor se encuentra a paz y salvo en el SIMIT"
    else:
        resultado_enum = "Con hallazgos"
        resultado = "con_hallazgos"
        detalle = (
            f"Comparendos: {comparendos}, Multas: {multas}, Acuerdos de pago: {acuerdos_pago}. "
            "El conductor registra infracciones o acuerdos pendientes en el SIMIT."
        )

    return {
        "resultado": resultado,
        "resultado_enum": resultado_enum,
        "detalle": detalle,
        "comparendos": comparendos,
        "multas": multas,
        "acuerdos_pago": acuerdos_pago,
    }


async def _limpiar_recursos_playwright(
    page: Optional[Any],
    context: Optional[Any],
    browser: Optional[Any],
    sesion_num: int,
) -> None:
    """
    Garantiza el cierre seguro y ordenado de la página, contexto y proceso del navegador,
    purgando cookies, almacenamiento web y caché para evitar residuos entre intentos.
    """
    logger.info(f"🧹 [SIMIT #{sesion_num}] Iniciando purga de caché, almacenamiento y cierre de navegador...")
    if page:
        try:
            if not page.is_closed():
                try:
                    await page.evaluate("() => { try { localStorage.clear(); sessionStorage.clear(); } catch(e){} }")
                    logger.debug(f"[SIMIT #{sesion_num}] LocalStorage y SessionStorage limpiados.")
                except Exception:
                    pass
                await page.close()
                logger.info(f"🧹 [SIMIT #{sesion_num}] Pestaña de navegación cerrada.")
        except Exception as err_p:
            logger.debug(f"[SIMIT #{sesion_num}] Nota al cerrar página: {err_p}")

    if context:
        try:
            await context.clear_cookies()
            await context.clear_permissions()
            await context.close()
            logger.info(f"🧹 [SIMIT #{sesion_num}] Contexto de navegación cerrado (cookies y permisos purgados).")
        except Exception as err_c:
            logger.debug(f"[SIMIT #{sesion_num}] Nota al cerrar contexto: {err_c}")

    if browser:
        try:
            await browser.close()
            logger.info(f"🧹 [SIMIT #{sesion_num}] Navegador Chromium cerrado completamente.")
        except Exception as err_b:
            logger.debug(f"[SIMIT #{sesion_num}] Nota al cerrar navegador: {err_b}")


async def _cerrar_modales_simit(page: Any, sesion_num: int = 1) -> bool:
    """
    Detecta y cierra avisos publicitarios, modales emergentes (ej. Acuerdo de pago virtual)
    y widgets de chat flotantes en el portal del SIMIT.
    Retorna True si cerró algún modal/aviso.
    """
    cerrado = False
    logger.info(f"[SIMIT #{sesion_num}] 🔍 Verificando presencia de modales, popups o avisos emergentes...")

    selectores_cerrar = [
        # Botones de cierre específicos de modal / header (ej. 'x' de Acuerdo de pago)
        ".modal-content button.close",
        ".modal-header button.close",
        ".modal-header button",
        "button[aria-label='Close']",
        "button[aria-label='Cerrar']",
        "button.btn-close",
        "button.close",
        ".modal button:has-text('×')",
        ".modal button:has-text('X')",
        ".modal button:has-text('x')",
        "button:has-text('×')",
        "button:has-text('X')",
        "span.close",
        "span:has-text('×')",
        ".modal .close",
        ".modal-dialog .close",
        "div[role='dialog'] button",
        "div[role='dialog'] [aria-label*='close' i]",
        "div[role='dialog'] [aria-label*='cerrar' i]",
        ".ng-trigger-fadeAnimation button",
        "button:has(.fa-times)",
        ".fa-times",
        ".popup-close",
        ".modal-close",
    ]

    for intento in range(2):
        encontrado_en_intento = False
        for sel in selectores_cerrar:
            try:
                elementos = page.locator(sel)
                count = await elementos.count()
                for idx in range(min(count, 3)):
                    btn = elementos.nth(idx)
                    if await btn.is_visible():
                        logger.info(
                            f"[SIMIT #{sesion_num}] 🎯 Modal/aviso emergente detectado con selector '{sel}' (ítem {idx+1}). "
                            f"Haciendo clic en la 'X' para cerrarlo..."
                        )
                        await btn.click(force=True, timeout=2500)
                        cerrado = True
                        encontrado_en_intento = True
                        await page.wait_for_timeout(600)
                        break
                if encontrado_en_intento:
                    break
            except Exception as e:
                logger.debug(f"[SIMIT #{sesion_num}] Selector '{sel}' no aplicable: {e}")

        # Intentar presionar tecla Escape
        try:
            await page.keyboard.press("Escape")
        except Exception:
            pass

        # Cerrar widget o burbuja de chat flotante si está presente
        selectores_chat = [
            "[class*='chat'] button.close",
            "[class*='chat'] .close",
            "[id*='chat'] button.close",
            "div:has-text('¡Hola! Estoy aquí para resolver') button",
            "div:has-text('resolver dudas') [class*='close']",
            "div:has-text('resolver dudas') button:has-text('×')",
            "div:has-text('resolver dudas') button:has-text('X')",
        ]
        for csel in selectores_chat:
            try:
                cbtn = page.locator(csel).first
                if await cbtn.count() > 0 and await cbtn.is_visible():
                    logger.info(f"[SIMIT #{sesion_num}] 💬 Cerrando tooltip de chatbot con selector '{csel}'...")
                    await cbtn.click(force=True, timeout=1500)
                    await page.wait_for_timeout(400)
            except Exception:
                pass

        if not encontrado_en_intento:
            break

    # Salvaguarda DOM: Si queda algún backdrop o modal publicitario residual cubriendo la pantalla, removerlo
    try:
        modales_removidos = await page.evaluate("""() => {
            let count = 0;
            // Eliminar backdrops oscuros que bloquean clics
            document.querySelectorAll('.modal-backdrop, .cdk-overlay-backdrop').forEach(el => {
                el.remove();
                count++;
            });
            // Ocultar modales publicitarios que sigan visibles
            document.querySelectorAll('.modal, div[role="dialog"]').forEach(el => {
                const txt = (el.innerText || '').toLowerCase();
                if (txt.includes('acuerdo de pago') || txt.includes('nuevo') || txt.includes('habilitados')) {
                    el.style.display = 'none';
                    el.remove();
                    count++;
                }
            });
            document.body.classList.remove('modal-open');
            return count;
        }""")
        if modales_removidos > 0:
            logger.info(f"[SIMIT #{sesion_num}] 🧹 Salvaguarda DOM: {modales_removidos} elementos overlay/backdrop residuales eliminados.")
            cerrado = True
    except Exception as eval_err:
        logger.debug(f"[SIMIT #{sesion_num}] Salvaguarda DOM no requerida o falló: {eval_err}")

    if not cerrado:
        logger.info(f"[SIMIT #{sesion_num}] No se detectaron modales emergentes bloqueantes activos.")
    else:
        logger.info(f"[SIMIT #{sesion_num}] ✅ Modales y avisos emergentes cerrados satisfactoriamente.")

    return cerrado


async def execute_simit_extraction(
    conductor_id: str,
    cedula: str,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Ejecuta la automatización para consultar el estado de cuenta de un conductor en el SIMIT.
    Garantiza aislamiento de caché y sesiones limpias por cada intento.
    """
    session_timeout = int(os.getenv("SIMIT_SESSION_TIMEOUT_SEC", "40"))
    max_sesiones = int(os.getenv("SIMIT_MAX_SESSIONS", "2"))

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
            logger.info(
                f"🌐 [SIMIT] Iniciando Sesión #{sesion}/{max_sesiones} "
                f"para Conductor={conductor_id}, Cédula={cedula_normalizada} (entorno limpio)..."
            )
            return await asyncio.wait_for(
                _ejecutar_sesion_simit(conductor_id, cedula_normalizada, is_canceled, sesion_num=sesion),
                timeout=session_timeout,
            )
        except asyncio.TimeoutError:
            ultimo_error = RuntimeError(f"El portal SIMIT tardó más de {session_timeout}s en responder en la sesión #{sesion}.")
            logger.warning(f"⏱️ [SIMIT] Sesión #{sesion} excedió el tiempo límite de {session_timeout}s.")
        except Exception as e:
            ultimo_error = e
            logger.warning(f"⚠️ [SIMIT] Sesión #{sesion} falló con error: {e}.")

        if sesion < max_sesiones:
            logger.info(f"🔄 [SIMIT] Pausa de 2s para liberación completa antes de lanzar sesión #{sesion + 1}...")
            await asyncio.sleep(2.0)

    raise RuntimeError(
        f"No fue posible consultar el SIMIT tras {max_sesiones} intentos: {ultimo_error}"
    )


async def _ejecutar_sesion_simit(
    conductor_id: str,
    cedula: str,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
    sesion_num: int = 1,
) -> Dict[str, Any]:
    """
    Automatización de consulta en el portal público del SIMIT con Playwright.
    Maneja configuración de navegador sin caché, cierre de modales y validación de campos.
    """
    display_env = os.getenv("DISPLAY")
    has_display = bool(display_env)
    is_headless = os.getenv("HEADLESS", "false" if has_display else "true").lower() in ("true", "1", "yes")

    logger.info(
        f"[SIMIT #{sesion_num}] Configurando Chromium (Headless={is_headless}, Flags anti-caché activos)..."
    )

    page = None
    context = None
    browser = None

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
                "--disable-http-cache",
                "--disable-application-cache",
                "--disable-gpu-program-cache",
                "--disable-gpu-shader-disk-cache",
                "--media-cache-size=0",
                "--disk-cache-size=0",
            ],
        )

        context = await browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1366, "height": 768},
            ignore_https_errors=True,
            service_workers="block",
        )
        page = await context.new_page()

        try:
            # 1. Navegación al portal SIMIT
            logger.info(f"🚀 [SIMIT #{sesion_num}] Navegando a {SIMIT_HOME_URL}...")
            await page.goto(SIMIT_HOME_URL, wait_until="domcontentloaded", timeout=35000)
            logger.info(f"🌐 [SIMIT #{sesion_num}] Conexión inicial establecida con SIMIT. Esperando estabilización del DOM...")

            try:
                await page.wait_for_load_state("load", timeout=12000)
            except Exception:
                logger.debug(f"[SIMIT #{sesion_num}] Timeout esperando evento 'load' completo (continuando con DOM disponible).")

            # Validar información básica del sitio cargado
            page_title = await page.title()
            current_url = page.url
            logger.info(f"📄 [SIMIT #{sesion_num}] Información del sitio: Título='{page_title}' | URL='{current_url}'.")

            if is_canceled and await is_canceled():
                return {"exito": False, "cancelado": True, "error": "Consulta cancelada por el usuario."}

            # 2. Gestión de Popups / Modales flotantes publicitarios (el popup con la X de la imagen)
            await page.wait_for_timeout(2000)
            await _cerrar_modales_simit(page, sesion_num)

            # 3. Esperar a que el campo de búsqueda de cédula esté completamente visible e interactuable
            logger.info(
                f"⏳ [SIMIT #{sesion_num}] Esperando a que el campo de búsqueda de cédula esté visible e interactuable en la página..."
            )

            selectores_input = [
                "#txtBusqueda",
                "input[name='txtBusqueda']",
                "input[formcontrolname='busqueda']",
                "input[formcontrolname='numeroDocumento']",
                "#txtNumeroDocumento",
                "input[placeholder*='Ingresa' i]",
                "input[placeholder*='cédula' i]",
                "input[placeholder*='cedula' i]",
                "input[placeholder*='documento' i]",
                "input[placeholder*='placa' i]",
                "#numeroDocumento",
                "input.form-control[type='text']",
                "input[type='text']",
            ]

            campo_input = None
            selector_input = None
            timeout_espera = 20.0
            inicio_espera = asyncio.get_event_loop().time()

            while (asyncio.get_event_loop().time() - inicio_espera) < timeout_espera:
                if is_canceled and await is_canceled():
                    return {"exito": False, "cancelado": True, "error": "Consulta SIMIT cancelada por el usuario."}

                # Revisar si apareció algún modal tardío tapando la vista
                await _cerrar_modales_simit(page, sesion_num)

                for sel in selectores_input:
                    try:
                        loc = page.locator(sel).first
                        if await loc.count() > 0 and await loc.is_visible() and await loc.is_enabled():
                            campo_input = loc
                            selector_input = sel
                            break
                    except Exception:
                        continue

                if campo_input:
                    break

                await page.wait_for_timeout(1000)

            if not campo_input or not selector_input:
                logger.error(
                    f"❌ [SIMIT #{sesion_num}] Timeout ({timeout_espera}s): No se detectó el campo de búsqueda de cédula. "
                    f"URL actual: '{page.url}' | Título: '{page_title}'."
                )
                raise RuntimeError("No se encontró el campo de búsqueda de cédula/documento en el portal del SIMIT.")

            logger.info(f"✅ [SIMIT #{sesion_num}] Campo de cédula visible y listo para interacción con selector: '{selector_input}'.")

            # 4. Ingreso de Datos y Verificación
            logger.info(f"🖱️ [SIMIT #{sesion_num}] Enfocando y limpiando campo de entrada de cédula...")
            await campo_input.click()
            await campo_input.fill("")
            await page.wait_for_timeout(200)

            logger.info(f"⌨️ [SIMIT #{sesion_num}] Ingresando cédula '{cedula}' en el campo...")
            await campo_input.fill(cedula)
            await page.wait_for_timeout(400)

            # Validación explícita del valor escrito en el DOM
            valor_escrito = await campo_input.input_value()
            if valor_escrito != cedula:
                logger.warning(
                    f"⚠️ [SIMIT #{sesion_num}] El valor en el campo ('{valor_escrito}') no coincidió con la cédula ('{cedula}'). "
                    f"Reescribiendo caracter por caracter..."
                )
                await campo_input.click()
                await campo_input.press("Control+A")
                await campo_input.press("Backspace")
                await campo_input.type(cedula, delay=60)
                valor_escrito = await campo_input.input_value()

            logger.info(
                f"📝 [SIMIT #{sesion_num}] Cédula verificada en el campo de texto: '{valor_escrito}' "
                f"(Coincide con cédula solicitada: {valor_escrito == cedula})."
            )

            # 5. Presionar botón de búsqueda (lupa o ENTER)
            logger.info(f"🔍 [SIMIT #{sesion_num}] Localizando botón de consulta / búsqueda...")
            selectores_lupa = [
                "button:has(.fa-search)",
                "button:has(i.fa-search)",
                "button:has(svg)",
                "button:has-text('Buscar')",
                "button:has-text('Consultar')",
                "button[type='submit']",
                ".search-btn",
                ".btn-search",
                ".input-group-append button",
                "button.btn-primary",
            ]

            click_exitoso = False
            for sel in selectores_lupa:
                try:
                    btn = page.locator(sel).first
                    if await btn.count() > 0 and await btn.is_visible() and await btn.is_enabled():
                        logger.info(f"👉 [SIMIT #{sesion_num}] Haciendo clic en botón de búsqueda ('{sel}')...")
                        await btn.click(timeout=3000)
                        click_exitoso = True
                        break
                except Exception:
                    pass

            if not click_exitoso:
                logger.info(f"⌨️ [SIMIT #{sesion_num}] Botón de clic directo no interactuable. Presionando 'Enter' en el campo...")
                await campo_input.press("Enter")

            logger.info(f"⏳ [SIMIT #{sesion_num}] Consulta enviada. Esperando respuesta del estado de cuenta en portal SIMIT...")

            # 6. Esperar respuesta de resultados en SIMIT
            resultado_detectado = False
            tiempo_espera_res = 18.0
            inicio_res = asyncio.get_event_loop().time()

            while (asyncio.get_event_loop().time() - inicio_res) < tiempo_espera_res:
                await page.wait_for_timeout(1000)
                cuerpo = (await page.locator("body").inner_text()).lower()
                if any(
                    k in cuerpo
                    for k in [
                        "comparendo",
                        "multa",
                        "paz y salvo",
                        "no registra",
                        "acuerdo de pago",
                        "estado de cuenta",
                        "no se encontraron",
                        "resumen",
                    ]
                ):
                    resultado_detectado = True
                    segundos = round(asyncio.get_event_loop().time() - inicio_res, 1)
                    logger.info(f"📄 [SIMIT #{sesion_num}] Resultados detectados en el DOM del portal tras {segundos}s.")
                    break

            if not resultado_detectado:
                logger.warning(
                    f"⚠️ [SIMIT #{sesion_num}] No se detectaron palabras clave de resultados tras {tiempo_espera_res}s. "
                    "Procediendo a analizar el contenido disponible..."
                )

            # 7. Extracción y Clasificación de Resultados
            cuerpo_texto = await page.locator("body").inner_text()
            clasificacion = clasificar_texto_simit(cuerpo_texto)

            logger.info(
                f"📊 [SIMIT #{sesion_num}] Contadores extraídos: Comparendos={clasificacion['comparendos']}, "
                f"Multas={clasificacion['multas']}, Acuerdos de Pago={clasificacion['acuerdos_pago']}."
            )
            logger.info(
                f"⚖️ [SIMIT #{sesion_num}] Clasificación final: '{clasificacion['resultado_enum']}' | "
                f"Detalle: {clasificacion['detalle']}."
            )

            now_iso = datetime.now(timezone.utc).isoformat()
            resultado_final = {
                "exito": True,
                "conductor_id": conductor_id,
                "cedula": cedula,
                "fuente": "SIMIT",
                "resultado": clasificacion["resultado"],
                "resultado_enum": clasificacion["resultado_enum"],
                "detalle": clasificacion["detalle"],
                "comparendos": clasificacion["comparendos"],
                "multas": clasificacion["multas"],
                "acuerdos_pago": clasificacion["acuerdos_pago"],
                "evidencia_url": None,
                "consultado_at": now_iso,
                "revisado_por": None,
                "revisado_at": now_iso if clasificacion["resultado"] == "aprobado" else None,
            }

            logger.info(
                f"🎉 [SIMIT #{sesion_num}] Extracción finalizada con éxito para cédula '{cedula}'. "
                f"Resultado: {clasificacion['resultado_enum']}."
            )
            return resultado_final

        finally:
            await asyncio.shield(_limpiar_recursos_playwright(page, context, browser, sesion_num))
