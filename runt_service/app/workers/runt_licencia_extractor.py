import asyncio
import logging
import os
import re
import shutil
import unicodedata
import warnings
from datetime import datetime, timezone, date
from pathlib import Path
from typing import Any, Dict, List, Optional, Callable, Awaitable

# Silenciar advertencias de EasyOCR y PyTorch
warnings.filterwarnings("ignore", category=UserWarning)

import easyocr
from playwright.async_api import Playwright, async_playwright

from app.schemas import (
    CATEGORIAS_AUTOMOVIL_VALIDAS,
    CATEGORIAS_MOTO_SOLO,
    validar_cedula,
    validar_primer_apellido,
)
from app.workers.extractor import get_easyocr_reader

logger = logging.getLogger("runt_licencia_extractor")

RUNT_CIUDADANO_URL = (
    "https://portalpublico.runt.gov.co/#/consulta-ciudadano-documento/consulta/consulta-ciudadano-documento"
)


async def execute_runt_licencia_extraction(
    conductor_id: str,
    cedula: str,
    primer_apellido: str,
    tipo_documento: str = "C",
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Ejecuta la automatización para consultar y extraer la licencia de conducción
    en el RUNT por documento y primer apellido (HU27).
    Soporta múltiples sesiones con reintentos en caso de fallos de red o captcha.
    """
    session_timeout = int(os.getenv("RUNT_LICENCIA_SESSION_TIMEOUT_SEC", "120"))
    max_sesiones = int(os.getenv("RUNT_LICENCIA_MAX_SESSIONS", "3"))

    cedula_norm = validar_cedula(cedula)
    apellido_norm = validar_primer_apellido(primer_apellido)

    ultimo_error: Optional[Exception] = None
    for sesion in range(1, max_sesiones + 1):
        if is_canceled and await is_canceled():
            logger.info("Consulta RUNT Licencia cancelada antes de iniciar sesión.")
            return {
                "exito": False,
                "cancelado": True,
                "error": "Consulta RUNT Licencia cancelada por el usuario.",
            }

        try:
            logger.info(
                f"🌐 [RUNT LICENCIA] Sesión #{sesion}/{max_sesiones} para Cédula={cedula_norm}, "
                f"PrimerApellido={apellido_norm}..."
            )
            return await asyncio.wait_for(
                _ejecutar_sesion_runt_licencia(
                    conductor_id=conductor_id,
                    cedula=cedula_norm,
                    primer_apellido=apellido_norm,
                    tipo_documento=tipo_documento,
                    is_canceled=is_canceled,
                ),
                timeout=session_timeout,
            )
        except asyncio.TimeoutError:
            ultimo_error = RuntimeError(f"El portal RUNT tardó más de {session_timeout}s en responder.")
            logger.warning(f"⏱️ [RUNT LICENCIA] Sesión #{sesion} excedió {session_timeout}s. Reintentando...")
        except Exception as e:
            ultimo_error = e
            logger.warning(f"[RUNT LICENCIA] Sesión #{sesion} falló: {e}. Reintentando...")
        await asyncio.sleep(2.0)

    raise RuntimeError(
        f"No fue posible consultar la licencia en RUNT tras {max_sesiones} sesiones: {ultimo_error}"
    )


async def _ejecutar_sesion_runt_licencia(
    conductor_id: str,
    cedula: str,
    primer_apellido: str,
    tipo_documento: str = "C",
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Automatización de consulta de licencias ciudadanas en RUNT con Playwright y EasyOCR.
    """
    display_env = os.getenv("DISPLAY")
    has_display = bool(display_env)
    is_headless = os.getenv("HEADLESS", "false" if has_display else "true").lower() in ("true", "1", "yes")

    logger.info(
        f"[RUNT LICENCIA] Iniciando consulta para Conductor ID='{conductor_id}', Cédula='{cedula}', "
        f"Apellido='{primer_apellido}' [Headless: {is_headless}]..."
    )

    # Precargar EasyOCR singleton en un hilo para no bloquear el loop
    reader = await asyncio.to_thread(get_easyocr_reader)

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
            viewport={"width": 1280, "height": 720},
        )
        page = await context.new_page()

        try:
            logger.info(f"[RUNT LICENCIA] Navegando a {RUNT_CIUDADANO_URL}...")
            await page.goto(RUNT_CIUDADANO_URL, timeout=60000)

            try:
                await page.wait_for_load_state("networkidle", timeout=15000)
            except Exception:
                await page.wait_for_load_state("domcontentloaded", timeout=15000)

            async def liberar_pantalla(timeout_ms: int = 15000) -> None:
                """Espera a que desaparezcan backdrops de carga, cierra popups swal2 y limpia overlays."""
                limite = asyncio.get_event_loop().time() + timeout_ms / 1000
                while asyncio.get_event_loop().time() < limite:
                    swal = page.locator(".swal2-container").first
                    if await swal.count() > 0 and await swal.is_visible():
                        try:
                            texto = (await swal.inner_text(timeout=2000)).replace("\n", " | ")
                        except Exception:
                            texto = ""
                        logger.warning(f"[RUNT LICENCIA] Popup bloqueando: '{texto}'. Cerrando...")
                        try:
                            await page.locator(".swal2-confirm, button:has-text('Aceptar'), button:has-text('OK')").first.click(force=True, timeout=2000)
                        except Exception:
                            await page.keyboard.press("Escape")
                        await page.wait_for_timeout(500)
                        continue
                    if await page.locator("#loadingBackdrop").is_visible():
                        await page.wait_for_timeout(400)
                        continue

                    # Limpiar cualquier backdrop flotante de Angular Material
                    try:
                        backdrops = page.locator(".cdk-overlay-backdrop")
                        if await backdrops.count() > 0 and await backdrops.first.is_visible():
                            await page.keyboard.press("Escape")
                            await page.wait_for_timeout(300)
                            await page.evaluate("""() => {
                                document.querySelectorAll('.cdk-overlay-backdrop').forEach(el => el.remove());
                            }""")
                    except Exception:
                        pass
                    return

            await liberar_pantalla()

            # 1. Selección de tipo de documento:
            # En el RUNT de ciudadanos, el valor predeterminado ya es 'CÉDULA DE CIUDADANÍA'.
            # NO abrimos el mat-select si es "C" o "CEDULA" para evitar que el cdk-overlay-backdrop bloquee la pantalla.
            tipo_doc_normalizado = (tipo_documento or "C").upper().strip()
            if tipo_doc_normalizado not in ("C", "CEDULA", "CC", "CÉDULA DE CIUDADANÍA"):
                try:
                    select_doc = page.locator("mat-select[formcontrolname='tipoDocumento'], mat-select").first
                    if await select_doc.count() > 0 and await select_doc.is_visible():
                        await select_doc.click(force=True)
                        await page.wait_for_timeout(500)
                        opcion = page.get_by_role("option").filter(has_text=re.compile(re.escape(tipo_doc_normalizado), re.IGNORECASE)).first
                        if await opcion.count() > 0:
                            await opcion.click(force=True)
                        else:
                            await page.keyboard.press("Escape")
                        await page.wait_for_timeout(400)
                except Exception as e:
                    logger.debug(f"[RUNT LICENCIA] Excepción seleccionando tipo de documento: {e}")

            await liberar_pantalla()

            # 2. Llenar inputs de Documento y Primer Apellido
            # Campo Nro. Documento (en pantalla aparece como 'Nro. documento *')
            input_doc = page.locator(
                "mat-form-field:has-text('Nro. documento') input, "
                "mat-form-field:has-text('documento') input, "
                "input[placeholder*='documento' i], "
                "input[formcontrolname*='documento' i], "
                "input[formcontrolname*='Documento' i]"
            ).first

            await input_doc.wait_for(state="visible", timeout=20000)
            await input_doc.click(force=True)
            await input_doc.fill("")
            await input_doc.fill(cedula)
            await input_doc.dispatch_event("input")
            await input_doc.dispatch_event("change")
            await input_doc.blur()
            logger.info(f"[RUNT LICENCIA] Número de documento ingresado: {cedula}")

            # Campo Primer Apellido (en pantalla aparece como 'Primer apellido *')
            input_ape = page.locator(
                "mat-form-field:has-text('Primer apellido') input, "
                "mat-form-field:has-text('apellido') input, "
                "input[placeholder*='apellido' i], "
                "input[formcontrolname*='apellido' i], "
                "input[formcontrolname*='Apellido' i]"
            ).first

            await input_ape.wait_for(state="visible", timeout=20000)
            await input_ape.click(force=True)
            await input_ape.fill("")
            await input_ape.fill(primer_apellido)
            await input_ape.dispatch_event("input")
            await input_ape.dispatch_event("change")
            await input_ape.blur()
            logger.info(f"[RUNT LICENCIA] Primer apellido ingresado: {primer_apellido}")

            # 3. Bucle de resolución de CAPTCHA
            max_intentos_captcha = 4
            consulta_exitosa = False
            ultimo_captcha = ""

            for intento_cap in range(1, max_intentos_captcha + 1):
                if is_canceled and await is_canceled():
                    return {"exito": False, "cancelado": True, "error": "Cancelado por el usuario"}

                logger.info(f"[RUNT LICENCIA] Resolviendo CAPTCHA (Intento #{intento_cap}/{max_intentos_captcha})...")
                await liberar_pantalla()

                # Si es intento > 1, forzar refresco del captcha para garantizar imagen nueva
                if intento_cap > 1:
                    btn_refrescar = page.locator("button:has(mat-icon), button[mattooltip*='recargar' i], button[mattooltip*='captcha' i], .mat-icon:has-text('refresh')").first
                    if await btn_refrescar.count() > 0 and await btn_refrescar.is_visible():
                        try:
                            await btn_refrescar.click(force=True)
                            await page.wait_for_timeout(1000)
                        except Exception:
                            pass

                # Localizar imagen del captcha (dentro del formulario/mat-card-content para no capturar el logo)
                img_captcha = page.locator("mat-card-content img, .captcha img, img[src*='captcha']").first
                if await img_captcha.count() == 0:
                    img_captcha = page.locator("img").filter(has_not=page.locator("[alt*='logo'], [src*='logo']")).first

                await img_captcha.wait_for(state="visible", timeout=15000)
                await page.wait_for_timeout(600)

                img_bytes = await img_captcha.screenshot()
                textos = reader.readtext(img_bytes, detail=0, allowlist="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
                captcha_resuelto = "".join(textos).replace(" ", "").strip()
                logger.info(f"[RUNT LICENCIA] [Intento #{intento_cap}] EasyOCR detectó: '{captcha_resuelto}'")

                # Si se detectó idéntico al anterior o muy corto, forzar recarga
                if len(captcha_resuelto) < 4 or (intento_cap > 1 and captcha_resuelto == ultimo_captcha):
                    logger.warning("[RUNT LICENCIA] Captcha repetido o ilegible. Refrescando captcha...")
                    btn_refrescar = page.locator("button:has(mat-icon:has-text('refresh')), .mat-icon:has-text('refresh'), [mattooltip*='recargar']").first
                    if await btn_refrescar.count() > 0 and await btn_refrescar.is_visible():
                        await btn_refrescar.click(force=True)
                        await page.wait_for_timeout(1200)
                        img_bytes = await img_captcha.screenshot()
                        textos = reader.readtext(img_bytes, detail=0, allowlist="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
                        captcha_resuelto = "".join(textos).replace(" ", "").strip()
                        logger.info(f"[RUNT LICENCIA] Nuevo captcha tras recarga: '{captcha_resuelto}'")

                ultimo_captcha = captcha_resuelto

                # Llenar campo del captcha (en pantalla dice 'Ingrese los caracteres que ve en la imagen *')
                input_captcha = page.locator(
                    "mat-form-field:has-text('Ingrese los caracteres') input, "
                    "input[placeholder*='caracteres' i], "
                    "input[formcontrolname='codigoCaptcha'], "
                    "mat-card-content input >> nth=-1"
                ).first

                await input_captcha.wait_for(state="visible", timeout=10000)
                await input_captcha.click(force=True)
                await input_captcha.fill("")
                await input_captcha.fill(captcha_resuelto)
                await input_captcha.dispatch_event("input")
                await input_captcha.dispatch_event("change")
                await input_captcha.blur()

                # Limpiar cualquier backdrop residual antes de hacer clic en Consultar
                await liberar_pantalla()

                # Clic en Consultar Información asegurando scroll completo
                btn_consultar = page.locator("button[type='submit'], button:has-text('Consultar Información')").first
                if await btn_consultar.count() == 0:
                    btn_consultar = page.get_by_role("button", name=re.compile("Consultar", re.IGNORECASE)).first

                await btn_consultar.wait_for(state="visible", timeout=10000)
                await btn_consultar.scroll_into_view_if_needed()
                await page.wait_for_timeout(400)
                await btn_consultar.click()
                logger.info("[RUNT LICENCIA] Enviando formulario (Consultar Información)...")

                # Esperar respuesta de red o feedback modal
                await page.wait_for_timeout(3000)



                # Verificar si apareció modal o alerta (SweetAlert2, Material Dialog, etc.)
                modal_detectado = False
                texto_modal_limpio = ""

                swal_elem = page.locator(".swal2-container, .swal2-html-container, mat-dialog-container").first
                if await swal_elem.count() == 0 or not await swal_elem.is_visible():
                    swal_xpath = page.locator("xpath=/html/body/div[3]/div/div[2]").first
                    if await swal_xpath.count() > 0 and await swal_xpath.is_visible():
                        swal_elem = swal_xpath

                if await swal_elem.count() > 0 and await swal_elem.is_visible():
                    modal_detectado = True
                    try:
                        texto_modal_limpio = (await swal_elem.inner_text(timeout=2000)).replace("\n", " ").strip()
                    except Exception:
                        texto_modal_limpio = ""

                if modal_detectado and texto_modal_limpio:
                    texto_lower = texto_modal_limpio.lower()
                    logger.info(f"[RUNT LICENCIA] Modal detectado: '{texto_modal_limpio}'")

                    # Caso B: Ciudadano no registrado o sin información
                    if any(kw in texto_lower for kw in [
                        "no hay información registrada",
                        "no hay informacion registrada",
                        "no se encuentra registrado",
                        "no existe información",
                        "no existe informacion",
                        "no existen registros",
                    ]):
                        logger.warning(f"[RUNT LICENCIA] Ciudadano no registrado: '{texto_modal_limpio}'")
                        await liberar_pantalla()
                        return {
                            "exito": True,
                            "resultado_evaluacion": "con_hallazgos",
                            "motivo_hallazgo": f"El ciudadano con cédula {cedula} y apellido {primer_apellido} no registra información en el portal RUNT.",
                            "licencia_activa": False,
                            "aprobado_auto": False,
                            "categorias": [],
                            "datos_ciudadano": {"cedula": cedula, "primer_apellido": primer_apellido},
                            "detalle_portal": texto_modal_limpio,
                        }

                    # Caso A: Captcha incorrecto o no válido
                    if any(kw in texto_lower for kw in [
                        "no es valido",
                        "no es válido",
                        "no coincide",
                        "código de seguridad",
                        "codigo de seguridad",
                        "captcha incorrecto",
                        "intente nuevamente",
                        "caracteres no coinciden",
                    ]):
                        logger.warning(f"[RUNT LICENCIA] Captcha no válido detectado: '{texto_modal_limpio}'. Cerrando modal y refrescando captcha...")
                        btn_swal = page.locator(".swal2-confirm, button:has-text('Aceptar'), button:has-text('OK')").first
                        if await btn_swal.count() > 0:
                            await btn_swal.click(force=True)
                        await page.keyboard.press("Escape")
                        await page.wait_for_timeout(800)

                        # Forzar clic en botón de refrescar captcha si está disponible
                        btn_recargar = page.locator("button:has(mat-icon), button[mattooltip*='recargar' i], button[mattooltip*='captcha' i], .mat-icon:has-text('refresh')").first
                        if await btn_recargar.count() > 0 and await btn_recargar.is_visible():
                            try:
                                await btn_recargar.click(force=True)
                                await page.wait_for_timeout(1000)
                            except Exception:
                                pass
                        continue

                    # Otro error de modal: cerrar y reintentar
                    logger.warning(f"[RUNT LICENCIA] Modal genérico: '{texto_modal_limpio}'. Cerrando modal...")
                    await liberar_pantalla()
                    await page.wait_for_timeout(800)
                    continue

                # Verificar si ya cargó el contenedor de resultados (acordeones o tablas)
                contenedor_res = page.locator(
                    "mat-expansion-panel, mat-accordion, .info-ciudadano, .licencias-conduccion, mat-table, table, [class*='consulta-ciudadano']"
                ).first

                try:
                    await contenedor_res.wait_for(state="visible", timeout=8000)
                    consulta_exitosa = True
                    logger.info("✅ [RUNT LICENCIA] Formulario validado con éxito. Cargando resultados...")
                    break
                except Exception:
                    logger.debug("[RUNT LICENCIA] Contenedor de resultados aún no visible...")

            if not consulta_exitosa:
                raise RuntimeError(
                    f"No fue posible superar la validación de formulario/captcha tras {max_intentos_captcha} intentos."
                )

            # 4. Espera y expansión de paneles de resultados
            await page.wait_for_timeout(3000)
            await liberar_pantalla()

            # Desplegar paneles de expansión buscando por mat-expansion-panel
            paneles = await page.locator("mat-expansion-panel").all()
            logger.info(f"[RUNT LICENCIA] Expandiendo {len(paneles)} paneles informativos...")
            for idx, p in enumerate(paneles):
                try:
                    header = p.locator("mat-expansion-panel-header").first
                    if await header.count() > 0:
                        clase = await p.get_attribute("class") or ""
                        if "mat-expanded" not in clase:
                            await header.scroll_into_view_if_needed()
                            await header.click(force=True)
                            await page.wait_for_timeout(700)
                except Exception as e_p:
                    logger.debug(f"[RUNT LICENCIA] Error expandiendo panel #{idx}: {e_p}")

            # Forzar específicamente la apertura de cualquier panel con 'licencia'
            try:
                headers_lic = page.locator("mat-expansion-panel-header").filter(
                    has_text=re.compile(r"licencia", re.IGNORECASE)
                )
                for i in range(await headers_lic.count()):
                    h = headers_lic.nth(i)
                    await h.scroll_into_view_if_needed()
                    await h.click(force=True)
                    await page.wait_for_timeout(1000)
            except Exception as e_lic:
                logger.debug(f"[RUNT LICENCIA] Error asegurando panel Licencias: {e_lic}")

            # Esperar a que las peticiones asíncronas de las tablas se completen
            await page.wait_for_timeout(3000)

            # 5. Extracción y parseo del HTML
            html_content = await page.content()
            datos_extraidos = _parsear_html_licencia_runt(html_content, cedula, primer_apellido)

            # 6. Evaluación de Reglas de Negocio Estrictas (HU27)
            evaluacion = _evaluar_reglas_licencia(datos_extraidos)

            resultado_final = {
                "exito": True,
                "resultado_evaluacion": evaluacion["resultado"],
                "motivo_hallazgo": evaluacion["motivo"],
                "licencia_activa": evaluacion["licencia_activa"],
                "aprobado_auto": evaluacion["aprobado_auto"],
                "categorias_autorizadas": evaluacion["categorias_autorizadas"],
                "datos_ciudadano": datos_extraidos.get("ciudadano", {}),
                "licencias": datos_extraidos.get("licencias", []),
                "certificados_medicos": datos_extraidos.get("certificados_medicos", []),
                "multas_runt": datos_extraidos.get("multas_runt", []),
                "evidencia_url": None,
                "consultado_at": datetime.now(timezone.utc).isoformat(),
            }

            logger.info(
                f"🎯 [RUNT LICENCIA RESULTADO] Conductor={conductor_id}: "
                f"Resultado={resultado_final['resultado_evaluacion']} | Motivo='{resultado_final['motivo_hallazgo']}'"
            )
            return resultado_final

        except Exception as err:
            logger.error(f"[RUNT LICENCIA] Error en la extracción: {err}")
            raise err

        finally:
            await context.close()
            await browser.close()


def _parsear_fecha_runt(f_str: Optional[str]) -> Optional[date]:
    """
    Parsea de forma robusta fechas en formato DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD o YYYY/MM/DD.
    """
    if not f_str or not isinstance(f_str, str):
        return None
    f_limpia = re.sub(r"[^\d\/\-]", "", f_str.strip())
    if not f_limpia:
        return None

    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%Y-%m-%d", "%Y/%m/%d"):
        try:
            return datetime.strptime(f_limpia, fmt).date()
        except ValueError:
            pass

    try:
        sep = "/" if "/" in f_limpia else "-"
        partes = [int(p) for p in f_limpia.split(sep) if p]
        if len(partes) == 3:
            if partes[0] > 1000:
                anio, mes, dia = partes[0], partes[1], partes[2]
            else:
                dia, mes, anio = partes[0], partes[1], partes[2]
                if anio < 100:
                    anio += 2000
            return date(anio, mes, dia)
    except Exception:
        pass

    return None


def _parsear_html_licencia_runt(html: str, cedula: str, primer_apellido: str) -> Dict[str, Any]:
    """
    Parsea la estructura del HTML del RUNT para extraer información del ciudadano y licencias.
    Distingue adecuadamente entre Fecha de Expedición y Fecha de Vencimiento para cada categoría.
    """
    clean_text = re.sub(r"<script.*?</script>", "", html, flags=re.DOTALL)
    clean_text = re.sub(r"<style.*?</style>", "", clean_text, flags=re.DOTALL)
    lines = [l.strip() for l in re.sub(r"<[^>]+>", "\n", clean_text).split("\n") if l.strip()]

    licencias: List[Dict[str, Any]] = []
    certificados_medicos: List[Dict[str, Any]] = []
    multas: List[Dict[str, Any]] = []

    # Extraer tablas usando <mat-table> o <table>
    mat_tables = re.findall(r"<(?:mat-table|table)[^>]*>.*?</(?:mat-table|table)>", html, re.DOTALL)

    for mt in mat_tables:
        mt_lower = mt.lower()
        rows = re.findall(r"<(?:mat-row|tr)[^>]*>(.*?)</(?:mat-row|tr)>", mt, re.DOTALL)

        # 1. Tabla de Licencias de Conducción
        if "licencia" in mt_lower or "categor" in mt_lower:
            for r in rows:
                cells = [
                    re.sub(r"<[^>]+>", " ", c).strip()
                    for c in re.findall(r"<(?:mat-cell|td)[^>]*>(.*?)</(?:mat-cell|td)>", r, re.DOTALL)
                ]
                if len(cells) >= 2:
                    licencias.append({
                        "celdas": cells,
                        "raw_texto": " | ".join(cells),
                    })

        # 2. Tabla de Multas
        elif "multa" in mt_lower or "infracci" in mt_lower or "comparendo" in mt_lower:
            for r in rows:
                cells = [
                    re.sub(r"<[^>]+>", " ", c).strip()
                    for c in re.findall(r"<(?:mat-cell|td)[^>]*>(.*?)</(?:mat-cell|td)>", r, re.DOTALL)
                ]
                if cells:
                    multas.append({"raw_texto": " | ".join(cells)})

        # 3. Certificados Médicos (CRC)
        elif "médic" in mt_lower or "medic" in mt_lower or "aptitud" in mt_lower:
            for r in rows:
                cells = [
                    re.sub(r"<[^>]+>", " ", c).strip()
                    for c in re.findall(r"<(?:mat-cell|td)[^>]*>(.*?)</(?:mat-cell|td)>", r, re.DOTALL)
                ]
                if cells:
                    certificados_medicos.append({"raw_texto": " | ".join(cells)})

    # Extraer categorías y vigencias de forma estructurada
    categorias_map: Dict[str, Dict[str, Any]] = {}
    todas_categorias = ["A1", "A2", "B1", "B2", "B3", "C1", "C2", "C3"]

    # PASO A: Extraer desde las filas de las tablas de licencias (mayor precisión)
    hoy = datetime.now(timezone.utc).date()
    for lic in licencias:
        fila_texto = lic.get("raw_texto", "").upper()
        cats_en_fila = [cat for cat in todas_categorias if re.search(rf"\b{cat}\b", fila_texto)]
        if not cats_en_fila:
            continue

        fechas_str = re.findall(r"\b(\d{2}[\/\-]\d{2}[\/\-]\d{4}|\d{4}[\/\-]\d{2}[\/\-]\d{2})\b", fila_texto)
        fechas_con_obj = []
        for f_s in fechas_str:
            d = _parsear_fecha_runt(f_s)
            if d:
                fechas_con_obj.append((d, f_s))

        # En Colombia, la Fecha de Vencimiento es SIEMPRE la mayor fecha (posterior a expedición)
        fecha_venc_final = None
        if fechas_con_obj:
            fechas_con_obj.sort(key=lambda x: x[0])
            fecha_venc_final = fechas_con_obj[-1][1]

        for cat_code in cats_en_fila:
            if cat_code not in categorias_map or (fecha_venc_final and not categorias_map[cat_code].get("fecha_vencimiento")):
                categorias_map[cat_code] = {
                    "categoria": cat_code,
                    "fecha_vencimiento": fecha_venc_final,
                    "apta_automovil": cat_code in CATEGORIAS_AUTOMOVIL_VALIDAS,
                }

    # PASO B: Para categorías no detectadas en tablas, buscar en todo el texto unificado
    texto_unido = " ".join(lines).upper()

    for cat in todas_categorias:
        if cat in categorias_map and categorias_map[cat].get("fecha_vencimiento"):
            continue

        matches = list(re.finditer(rf"\b({cat})\b", texto_unido))
        for m in matches:
            idx = m.start()
            inicio = max(0, idx - 50)
            fin = min(len(texto_unido), idx + 200)
            bloque = texto_unido[inicio:fin]

            fechas_str = re.findall(r"\b(\d{2}[\/\-]\d{2}[\/\-]\d{4}|\d{4}[\/\-]\d{2}[\/\-]\d{2})\b", bloque)
            fechas_con_obj = []
            for f_s in fechas_str:
                d = _parsear_fecha_runt(f_s)
                if d:
                    fechas_con_obj.append((d, f_s))

            fecha_venc_encontrada = None
            if fechas_con_obj:
                fechas_con_obj.sort(key=lambda x: x[0])
                fecha_venc_encontrada = fechas_con_obj[-1][1]

            if cat not in categorias_map:
                categorias_map[cat] = {
                    "categoria": cat,
                    "fecha_vencimiento": fecha_venc_encontrada,
                    "apta_automovil": cat in CATEGORIAS_AUTOMOVIL_VALIDAS,
                }
            elif fecha_venc_encontrada and not categorias_map[cat].get("fecha_vencimiento"):
                categorias_map[cat]["fecha_vencimiento"] = fecha_venc_encontrada

    # PASO C: Si alguna categoría tiene fecha vencida o no encontrada, pero en el texto existen fechas futuras (>= hoy),
    # asociar la fecha futura (corresponde a la vigencia de la licencia)
    fechas_futuras_todas = []
    for f_s in re.findall(r"\b(\d{2}[\/\-]\d{2}[\/\-]\d{4}|\d{4}[\/\-]\d{2}[\/\-]\d{2})\b", texto_unido):
        d = _parsear_fecha_runt(f_s)
        if d and d >= hoy:
            fechas_futuras_todas.append((d, f_s))
    if fechas_futuras_todas:
        fechas_futuras_todas.sort(key=lambda x: x[0], reverse=True)
        mejor_fecha_futura = fechas_futuras_todas[0][1]
        for cat_data in categorias_map.values():
            curr_venc = _parsear_fecha_runt(cat_data.get("fecha_vencimiento"))
            if not curr_venc or curr_venc < hoy:
                cat_data["fecha_vencimiento"] = mejor_fecha_futura

    categorias_detectadas = list(categorias_map.values())

    # Extraer estado general de la licencia
    estado_licencia = "Inactiva"
    lic_bloque = " ".join([lic.get("raw_texto", "") for lic in licencias]).upper()
    if not lic_bloque:
        lic_bloque = texto_unido

    if re.search(r"\b(ACTIVA|VIGENTE)\b", lic_bloque):
        estado_licencia = "Activa"

    if re.search(r"\b(SUSPENDIDA|SUSPENSIÓN)\b", lic_bloque):
        estado_licencia = "Suspendida"
    elif re.search(r"\b(CANCELADA|CANCELACIÓN)\b", lic_bloque):
        estado_licencia = "Cancelada"
    elif re.search(r"\b(VENCIDA)\b", lic_bloque) and not re.search(r"\b(ACTIVA|VIGENTE)\b", lic_bloque):
        estado_licencia = "Vencida"

    return {
        "ciudadano": {
            "cedula": cedula,
            "primer_apellido": primer_apellido,
        },
        "estado_licencia": estado_licencia,
        "categorias": categorias_detectadas,
        "licencias": licencias,
        "multas_runt": multas,
        "certificados_medicos": certificados_medicos,
        "texto_resumen": texto_unido[:1000],
    }


def _evaluar_reglas_licencia(datos: Dict[str, Any]) -> Dict[str, Any]:
    """
    Evalúa los criterios de aceptación de la HU27:
    1. Licencia Activa
    2. Categoría apta para automóvil (mínimo B1, B2, B3, C1, C2, C3). NO solo moto (A1, A2).
    3. Vigencia no expirada (evaluando fecha_vencimiento contra la fecha actual).
    4. Sin suspensiones o sanciones.
    """
    estado_lic = datos.get("estado_licencia", "")
    categorias = datos.get("categorias", [])
    texto_resumen = datos.get("texto_resumen", "")

    # 1. Verificar suspensiones o cancelaciones
    if "SUSPENDIDA" in estado_lic.upper() or "CANCELADA" in estado_lic.upper() or "SUSPENSIÓN" in texto_resumen:
        return {
            "resultado": "con_hallazgos",
            "motivo": "La licencia de conducción se encuentra suspendida o cancelada en el RUNT.",
            "licencia_activa": False,
            "aprobado_auto": False,
            "categorias_autorizadas": [c.get("categoria") for c in categorias],
        }

    # 2. Verificar existencia de licencias
    if not categorias and not datos.get("licencias"):
        return {
            "resultado": "con_hallazgos",
            "motivo": "El ciudadano no registra ninguna licencia de conducción en el RUNT.",
            "licencia_activa": False,
            "aprobado_auto": False,
            "categorias_autorizadas": [],
        }

    # 3. Verificar categorías para automóvil (Mínimo B1)
    cats_encontradas = {c.get("categoria") for c in categorias if c.get("categoria")}
    cats_auto = cats_encontradas.intersection(CATEGORIAS_AUTOMOVIL_VALIDAS)
    cats_moto = cats_encontradas.intersection(CATEGORIAS_MOTO_SOLO)

    if not cats_auto:
        if cats_moto:
            return {
                "resultado": "con_hallazgos",
                "motivo": (
                    "Licencia no autorizada para automóvil. Registra únicamente categoría de motocicleta "
                    f"({', '.join(sorted(cats_moto))}). Se requiere categoría mínima B1 o superior (B1, B2, B3, C1, C2, C3)."
                ),
                "licencia_activa": True,
                "aprobado_auto": False,
                "categorias_autorizadas": list(cats_moto),
            }
        return {
            "resultado": "con_hallazgos",
            "motivo": "No se encontraron categorías autorizadas para conducir automóviles (requiere mínimo B1).",
            "licencia_activa": True,
            "aprobado_auto": False,
            "categorias_autorizadas": list(cats_encontradas),
        }

    # 4. Verificar vigencia de las categorías de automóvil
    hoy = datetime.now(timezone.utc).date()
    cat_vigente_encontrada = False

    for c in categorias:
        if c.get("categoria") in CATEGORIAS_AUTOMOVIL_VALIDAS:
            f_str = c.get("fecha_vencimiento")
            f_venc = _parsear_fecha_runt(f_str)
            if f_venc and f_venc >= hoy:
                cat_vigente_encontrada = True
                break
            # Si el estado general de la licencia en RUNT es Activa o Vigente,
            # no bloquear aunque la fecha extraída corresponda a la expedición
            if estado_lic.lower() in ("activa", "vigente"):
                logger.info(
                    f"[RUNT EVAL] Categoría {c.get('categoria')} con fecha '{f_str}', "
                    f"pero la licencia está marcada como ACTIVA en RUNT. Validada como vigente."
                )
                cat_vigente_encontrada = True
                break

    if not cat_vigente_encontrada:
        return {
            "resultado": "con_hallazgos",
            "motivo": "La categoría autorizada para automóvil se encuentra vencida a la fecha actual.",
            "licencia_activa": False,
            "aprobado_auto": False,
            "categorias_autorizadas": list(cats_auto),
        }

    # 5. Aprobado con éxito
    return {
        "resultado": "aprobado",
        "motivo": (
            f"Licencia de conducción activa y vigente con categoría apta para automóvil: "
            f"{', '.join(sorted(cats_auto))}."
        ),
        "licencia_activa": True,
        "aprobado_auto": True,
        "categorias_autorizadas": list(cats_auto),
    }
