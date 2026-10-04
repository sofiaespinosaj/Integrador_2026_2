import asyncio
import logging
import os
import re
import warnings
from typing import Any, Dict, Optional, Callable, Awaitable

# Silenciar advertencias de EasyOCR y PyTorch
warnings.filterwarnings("ignore", category=UserWarning)

import easyocr
from playwright.async_api import Playwright, async_playwright

from app.schemas import validar_cedula, validar_placa

logger = logging.getLogger("runt_extractor")

# Singleton de EasyOCR Reader para no recargar los pesos de la red neuronal en cada petición
_reader: Optional[easyocr.Reader] = None


def get_easyocr_reader() -> easyocr.Reader:
    global _reader
    if _reader is None:
        logger.info("Inicializando modelo EasyOCR (idioma: 'en', CPU)...")
        _reader = easyocr.Reader(["en"], gpu=False)
        logger.info("Modelo EasyOCR inicializado correctamente.")
    return _reader


import unicodedata

def parse_runt_html_data(html: str, placa: str, cedula: str) -> Dict[str, Any]:
    """
    Parsea el HTML renderizado de la página detallada del RUNT y extrae
    todos los campos requeridos de forma estructurada.
    """
    clean_text = re.sub(r"<script.*?</script>", "", html, flags=re.DOTALL)
    clean_text = re.sub(r"<style.*?</style>", "", clean_text, flags=re.DOTALL)
    lines = [l.strip() for l in re.sub(r"<[^>]+>", "\n", clean_text).split("\n") if l.strip()]

    def norm(s: str) -> str:
        s_ascii = unicodedata.normalize('NFKD', s).encode('ASCII', 'ignore').decode('utf-8')
        return re.sub(r"[:\(\)\s]", "", s_ascii).lower()

    def get_field_val(label: str) -> str:
        clean_lbl = norm(label)
        for i, line in enumerate(lines):
            clean_line = norm(line)
            if clean_line == clean_lbl or clean_line.startswith(clean_lbl):
                if i + 1 < len(lines):
                    next_val = lines[i + 1]
                    if next_val in ["calendar_month", "directions_car", "car_crash", "credit_card", "eco"]:
                        if i + 2 < len(lines):
                            next_val = lines[i + 2]
                        else:
                            return ""
                    if next_val.endswith(":") or any(
                        kw in norm(next_val)
                        for kw in [
                            "marca", "linea", "modelo", "color", "numerode", "cilindraje",
                            "tipode", "tipocombustible", "fechade", "autoridad", "puertas",
                            "capacidad", "pesobruto", "gravamenes", "clasico", "repotenciado", "regrabacion",
                            "datostecnicos", "polizasoat", "poliza", "rtm", "certificadode", "solicitudes"
                        ]
                    ):
                        return ""
                    return next_val.strip()
                return ""
        return ""

    vehiculo = {
        "placa": get_field_val("Placa del vehículo") or placa,
        "nro_licencia_transito": get_field_val("Nro. de licencia de tránsito"),
        "estado_vehiculo": get_field_val("Estado del vehículo"),
        "tipo_servicio": get_field_val("Tipo de servicio"),
        "clase_vehiculo": get_field_val("Clase de vehículo"),
    }

    info_general = {
        "marca": get_field_val("Marca"),
        "linea": get_field_val("Línea"),
        "modelo": get_field_val("Modelo"),
        "color": get_field_val("Color"),
        "numero_serie": get_field_val("Número de serie"),
        "numero_motor": get_field_val("Número de motor"),
        "numero_chasis": get_field_val("Número de chasis"),
        "numero_vin": get_field_val("Número de VIN"),
        "cilindraje": get_field_val("Cilindraje"),
        "tipo_carroceria": get_field_val("Tipo de carrocería"),
        "tipo_combustible": get_field_val("Tipo Combustible"),
        "fecha_matricula_inicial": get_field_val("Fecha de Matricula Inicial"),
        "autoridad_transito": get_field_val("Autoridad de tránsito"),
        "puertas": get_field_val("Puertas"),
    }

    datos_tecnicos = {
        "capacidad_carga": get_field_val("Capacidad de Carga"),
        "peso_bruto_vehicular": get_field_val("Peso Bruto Vehicular"),
        "pasajeros_sentados": get_field_val("Capacidad Pasajeros Sentados") or get_field_val("Pasajeros Sentados"),
        "numero_ejes": get_field_val("Número de ejes"),
    }

    # SOAT parsing
    soat_data: Dict[str, Any] = {}
    mat_tables = re.findall(r"<mat-table[^>]*>.*?</mat-table>", html, re.DOTALL)
    for mt in mat_tables:
        if "póliza" in mt.lower() or "poliza" in mt.lower():
            rows = re.findall(r"<mat-row[^>]*>(.*?)</mat-row>", mt, re.DOTALL)
            polizas = []
            for r in rows:
                cells = [re.sub(r"<[^>]+>", " ", c).strip() for c in re.findall(r"<mat-cell[^>]*>(.*?)</mat-cell>", r, re.DOTALL)]
                if len(cells) >= 7:
                    estado_raw = cells[6]
                    estado_clean = "VIGENTE" if "vigente" in estado_raw.lower() and "no vigente" not in estado_raw.lower() else "NO VIGENTE"
                    polizas.append({
                        "numero_poliza": cells[0],
                        "fecha_expedicion": cells[1],
                        "fecha_inicio_vigencia": cells[2],
                        "fecha_fin_vigencia": cells[3],
                        "entidad_expide": cells[4],
                        "codigo_tarifa": cells[5],
                        "estado": estado_clean,
                    })
            vigentes = [p for p in polizas if p["estado"] == "VIGENTE"]
            if vigentes:
                soat_data = vigentes[0]
            elif polizas:
                soat_data = polizas[0]
            break

    # RTM parsing
    rtm_data: Dict[str, Any] = {}
    for mt in mat_tables:
        if "rtm" in mt.lower() or "técnico mecánica" in mt.lower() or "tecnico mecanica" in mt.lower() or "cda expide" in mt.lower():
            rows = re.findall(r"<mat-row[^>]*>(.*?)</mat-row>", mt, re.DOTALL)
            rtms = []
            for r in rows:
                cells = [re.sub(r"<[^>]+>", " ", c).strip() for c in re.findall(r"<mat-cell[^>]*>(.*?)</mat-cell>", r, re.DOTALL)]
                if len(cells) >= 7:
                    rtms.append({
                        "tipo_revision": cells[0],
                        "fecha_expedicion": cells[1],
                        "fecha_vigencia": cells[2],
                        "cda_expide": cells[3],
                        "vigente": cells[4],
                        "nro_certificado": cells[5],
                        "informacion_consistente": cells[6],
                    })
            vigentes = [r for r in rtms if r["vigente"].upper() == "SI"]
            if vigentes:
                rtm_data = vigentes[0]
            elif rtms:
                rtm_data = rtms[0]
            break

    return {
        "exito": True,
        "inconsistencia": False,
        "placa": placa,
        "cedula": cedula,
        "vehiculo": vehiculo,
        "informacion_general": info_general,
        "datos_tecnicos": datos_tecnicos,
        "soat": soat_data,
        "rtm": rtm_data,
        "mensaje": f"Consulta exitosa en el RUNT. Vehículo localizado con placa '{placa}'.",
    }


import time
from pathlib import Path


async def execute_runt_extraction(
    placa: str,
    cedula: str,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Ejecuta la consulta RUNT con reinicio automático del navegador: si una sesión tarda más de
    SESSION_TIMEOUT_SEC o falla por lentitud/errores del portal, se cierra Chromium y se abre uno nuevo.
    Los errores de validación de entrada (placa/cédula) no se reintentan.
    """
    session_timeout = int(os.getenv("SESSION_TIMEOUT_SEC", "90"))
    max_sesiones = int(os.getenv("MAX_BROWSER_SESSIONS", "3"))

    # Validar entrada una sola vez (lanza ValueError sin reintentos)
    validar_placa(placa)
    validar_cedula(cedula)

    ultimo_error: Optional[Exception] = None
    for sesion in range(1, max_sesiones + 1):
        if is_canceled and await is_canceled():
            logger.info("Consulta RUNT cancelada antes de iniciar sesión de navegador.")
            return {"exito": False, "cancelado": True, "error": "Consulta RUNT cancelada por el usuario."}

        try:
            logger.info(f"🌐 Sesión de navegador #{sesion}/{max_sesiones} (límite {session_timeout}s)...")
            return await asyncio.wait_for(_ejecutar_sesion_runt(placa, cedula, is_canceled), timeout=session_timeout)
        except asyncio.TimeoutError:
            ultimo_error = RuntimeError(f"El portal RUNT tardó más de {session_timeout}s en responder.")
            logger.warning(f"⏱️ Sesión #{sesion} excedió {session_timeout}s. Reiniciando navegador...")
        except Exception as e:
            ultimo_error = e
            logger.warning(f"Sesión #{sesion} falló: {e}. Reiniciando navegador...")
        await asyncio.sleep(1.5)

    raise RuntimeError(
        f"No fue posible consultar el RUNT tras {max_sesiones} sesiones de navegador: {ultimo_error}"
    )


async def _ejecutar_sesion_runt(
    placa: str,
    cedula: str,
    is_canceled: Optional[Callable[[], Awaitable[bool]]] = None,
) -> Dict[str, Any]:
    """
    Automatización de consulta en el portal público del RUNT con Playwright y EasyOCR.
    Ejecuta en modo visual sobre pantalla virtual Xvfb y graba la simulación en video con FFmpeg.

    Args:
        placa (str): Placa del vehículo (ej: 'OUI42G' o 'ABC123').
        cedula (str): Número de documento/cédula del propietario (ej: '1053860546').

    Returns:
        dict: Resultado de la consulta web estructurada.
    """
    # 1. Validaciones previas de formato y normalización
    placa_normalizada = validar_placa(placa)
    cedula_normalizada = validar_cedula(cedula)

    # 2. Configurar simulación visual en Xvfb (headless=False por defecto si hay DISPLAY)
    display_env = os.getenv("DISPLAY")
    has_display = bool(display_env)
    # Si hay pantalla física o virtual (DISPLAY=:99), corremos en modo visual real
    is_headless = os.getenv("HEADLESS", "false" if has_display else "true").lower() in ("true", "1", "yes")

    logger.info(
        f"Iniciando consulta RUNT para Placa='{placa_normalizada}', Cédula='{cedula_normalizada}' "
        f"[Modo visual: {'Activo (headless=False en ' + str(display_env) + ')' if not is_headless else 'Headless'}]..."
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
            screen={"width": 1920, "height": 1080},
        )
        await context.clear_cookies()
        page = await context.new_page()

        # Precargar EasyOCR en un hilo antes de navegar (evita bloquear el event loop durante la consulta)
        reader = await asyncio.to_thread(get_easyocr_reader)

        try:
            logger.info("Navegando a la página de consulta ciudadana del RUNT...")
            await page.goto(
                "https://portalpublico.runt.gov.co/#/consulta-vehiculo/consulta/consulta-ciudadana",
                timeout=60000,
            )

            # Esperar carga inicial de red
            try:
                await page.wait_for_load_state("networkidle", timeout=15000)
            except Exception:
                await page.wait_for_load_state("domcontentloaded", timeout=15000)

            async def liberar_pantalla(timeout_ms: int = 25000) -> None:
                """Espera a que desaparezca el backdrop de carga y cierra popups swal2 que bloqueen clics."""
                limite = asyncio.get_event_loop().time() + timeout_ms / 1000
                while asyncio.get_event_loop().time() < limite:
                    swal = page.locator(".swal2-container").first
                    if await swal.count() > 0 and await swal.is_visible():
                        try:
                            texto = (await swal.inner_text(timeout=2000)).replace("\n", " | ")
                        except Exception:
                            texto = ""
                        logger.warning(f"Popup del portal bloqueando la pantalla: '{texto}'. Cerrando...")
                        try:
                            await page.locator(".swal2-confirm").first.click(force=True, timeout=2000)
                        except Exception:
                            await page.keyboard.press("Escape")
                        await page.wait_for_timeout(700)
                        continue
                    if await page.locator("#loadingBackdrop").is_visible():
                        await page.wait_for_timeout(400)
                        continue
                    return

            xpath_placa = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/"
                "div[1]/div/div/mat-form-field/div/div[1]/div[3]/input"
            )
            xpath_documento = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/"
                "div[6]/div[2]/div/mat-form-field/div/div[1]/div[3]/input"
            )

            async def preparar_formulario() -> None:
                """Selecciona procedencia/tipo de consulta e ingresa placa y documento."""
                # 1. Procedencia: Seleccionar 'NACIONAL'
                logger.info("Seleccionando Procedencia: NACIONAL...")
                procedencia_btn = page.locator("#mat-select-value-1")
                await procedencia_btn.wait_for(state="visible", timeout=20000)
                await liberar_pantalla()
                await procedencia_btn.click()
                await page.get_by_role("option", name="NACIONAL").click()

                # 2. Consultar Por: Seleccionar 'Placa y Propietario'
                logger.info("Seleccionando Consultar Por: Placa y Propietario...")
                consultar_por_btn = page.locator("#mat-select-value-3")
                await consultar_por_btn.wait_for(state="visible", timeout=15000)
                await liberar_pantalla()
                await consultar_por_btn.click()
                await page.get_by_role("option", name="Placa y Propietario").click()
                await liberar_pantalla()

                # 3. Ingresar Placa (dinámica)
                logger.info(f"Ingresando Placa: '{placa_normalizada}'...")
                input_placa = page.locator(xpath_placa)
                await input_placa.wait_for(state="visible", timeout=10000)
                await input_placa.fill(placa_normalizada)

                # 4. Ingresar Cédula / Documento (dinámico)
                logger.info(f"Ingresando Cédula: '{cedula_normalizada}'...")
                input_doc = page.locator(xpath_documento)
                await input_doc.wait_for(state="visible", timeout=10000)
                await input_doc.fill(cedula_normalizada)

            await preparar_formulario()

            # XPaths y Selectores clave especificados por el RUNT
            # Selectores robustos: el índice del div del captcha varía según el layout (div[7]/div[9]),
            # por eso se localiza por contenido y no por posición.
            xpath_captcha_img = "mat-card-content img"
            xpath_captcha_input = "mat-card-content input >> nth=-1"
            xpath_modal_alerta = "xpath=/html/body/div[3]/div/div[2]"
            xpath_placa_resultado = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div/div[2]/div[2]/cyrconsultavehiculo-info-vehiculo-detallada/"
                "div/div[1]/div[2]/div/div/div[1]/div[2]"
            )

            # Helper para cerrar cualquier modal emergente (SweetAlert2, Material Dialog, etc.)
            async def cerrar_modal_alerta():
                selectores_cerrar = [
                    ".swal2-confirm",
                    "button.swal2-confirm",
                    "button:has-text('Aceptar')",
                    "button:has-text('OK')",
                    "xpath=/html/body/div[3]//button",
                    "xpath=/html/body/div[4]//button",
                    "mat-dialog-actions button",
                ]
                for sel in selectores_cerrar:
                    try:
                        btn = page.locator(sel).first
                        if await btn.is_visible():
                            await btn.click(force=True, timeout=2000)
                            await page.wait_for_timeout(500)
                            break
                    except Exception:
                        pass

                try:
                    await page.keyboard.press("Escape")
                    await page.keyboard.press("Enter")
                except Exception:
                    pass

                try:
                    await page.locator(".swal2-container, .cdk-overlay-backdrop, mat-dialog-container").first.wait_for(
                        state="hidden", timeout=3000
                    )
                except Exception:
                    pass

            # 5. Bucle de resolución de Captcha y Envío (con reintento si el captcha no es válido)
            max_intentos_captcha = 4

            for intento in range(1, max_intentos_captcha + 1):
                if is_canceled and await is_canceled():
                    logger.info("Consulta RUNT cancelada por el usuario antes del intento de captcha.")
                    return {"exito": False, "cancelado": True, "error": "Consulta RUNT cancelada por el usuario."}

                logger.info(
                    f"--- Intento de validación y consulta #{intento} de {max_intentos_captcha} ---"
                )

                # Asegurar que no quede ningún modal residual cubriendo la pantalla
                await cerrar_modal_alerta()
                await page.wait_for_timeout(800)

                # 5a. Capturar imagen de captcha (si el portal no la genera, recargar y reintentar)
                img_element = page.locator(xpath_captcha_img).first
                captcha_cargado = False
                for recarga in range(1, 4):
                    try:
                        await img_element.wait_for(state="visible", timeout=10000)
                        captcha_cargado = True
                        break
                    except Exception:
                        logger.warning(
                            f"Captcha no se generó en el portal (intento de recarga {recarga}/3). Recargando página..."
                        )
                        await page.screenshot(path=f"/app/recordings/err_{placa_normalizada}_{intento}_{recarga}.png")
                        await page.reload()
                        try:
                            await page.wait_for_load_state("networkidle", timeout=15000)
                        except Exception:
                            pass
                        await preparar_formulario()
                if not captcha_cargado:
                    raise RuntimeError("El portal RUNT no generó la imagen del captcha tras 3 recargas.")
                await page.wait_for_timeout(500)  # Breve pausa para asegurar renderizado completo

                img_buffer = await img_element.screenshot()

                # 5b. Resolver con EasyOCR en thread pool
                detected_chars = await asyncio.to_thread(
                    reader.readtext,
                    img_buffer,
                    detail=0,
                    allowlist="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
                )
                final_captcha = "".join(detected_chars).replace(" ", "").strip()

                # Si EasyOCR capturó texto del modal residual (ej. 'ElcaptchanoesvalicAceptar'), limpiar y refrescar
                if any(w in final_captcha.lower() for w in ["captcha", "valido", "valid", "aceptar", "error"]):
                    logger.warning(f"Texto detectado parece un diálogo residual ('{final_captcha}'). Descartando modal y recapturando...")
                    await cerrar_modal_alerta()
                    await page.wait_for_timeout(1000)
                    img_buffer = await img_element.screenshot()
                    detected_chars = await asyncio.to_thread(
                        reader.readtext,
                        img_buffer,
                        detail=0,
                        allowlist="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
                    )
                    final_captcha = "".join(detected_chars).replace(" ", "").strip()

                logger.info(f"[Intento #{intento}] Captcha detectado por EasyOCR: '{final_captcha}'")

                # 5c. Ingresar código captcha
                input_captcha = page.locator(xpath_captcha_input)
                await input_captcha.wait_for(state="visible", timeout=10000)
                await input_captcha.fill(final_captcha)

                # 5d. Clic en botón 'Consultar Información'
                logger.info("Enviando formulario (Consultar Información)...")
                btn_consultar = page.get_by_role("button", name="Consultar Información")
                try:
                    await btn_consultar.click(timeout=8000)
                except Exception:
                    logger.info("Reintentando clic en 'Consultar Información' con force=True...")
                    await btn_consultar.click(force=True, timeout=5000)

                # 6. Espera activa de respuesta: Éxito (Placa) vs Alerta Modal (Inconsistencia / Captcha inválido)
                tiempo_inicio = asyncio.get_event_loop().time()
                timeout_espera = 20.0  # 20 segundos máximo por intento
                captcha_invalido_detectado = False

                while (asyncio.get_event_loop().time() - tiempo_inicio) < timeout_espera:
                    # Detectar si la página se quedó en blanco o no responde
                    try:
                        cuerpo = await page.locator("body").inner_text(timeout=1500)
                        if not cuerpo.strip():
                            raise RuntimeError("Página en blanco detectada (blank page). Reiniciando sesión...")
                    except Exception as e:
                        if "Página en blanco" in str(e):
                            raise e

                    # Caso A: Ingreso exitoso -> Aparece el componente detallado con la placa
                    elem_placa = page.locator(xpath_placa_resultado)
                    if await elem_placa.is_visible():
                        try:
                            placa_extraida = (await elem_placa.inner_text(timeout=3000)).strip()
                        except Exception:
                            placa_extraida = placa_normalizada
                        logger.info(
                            f"✅ [Éxito] Consulta RUNT completada. Placa confirmada: '{placa_extraida}'. Expandiendo acordeones..."
                        )

                        # Expandir 'Datos Técnicos del Vehículo'
                        try:
                            panel_tecnicos = page.locator("mat-expansion-panel").filter(has_text="Datos Técnicos del Vehículo")
                            if await panel_tecnicos.count() > 0:
                                await panel_tecnicos.locator("mat-expansion-panel-header").first.click()
                                await page.wait_for_timeout(1000)
                        except Exception as e:
                            logger.warning(f"No se pudo expandir panel de Datos Técnicos: {e}")

                        # Expandir 'Póliza SOAT'
                        try:
                            panel_soat = page.locator("mat-expansion-panel").filter(has_text="Póliza SOAT")
                            if await panel_soat.count() > 0:
                                await panel_soat.locator("mat-expansion-panel-header").first.click()
                                await page.wait_for_timeout(1500)
                        except Exception as e:
                            logger.warning(f"No se pudo expandir panel de SOAT: {e}")

                        # Expandir 'Certificado de revisión técnico mecánica'
                        try:
                            panel_rtm = page.locator("mat-expansion-panel").filter(has_text="revisión técnico mecánica")
                            if await panel_rtm.count() > 0:
                                await panel_rtm.locator("mat-expansion-panel-header").first.click()
                                await page.wait_for_timeout(1500)
                        except Exception as e:
                            logger.warning(f"No se pudo expandir panel de RTM: {e}")

                        # Extraer todo el HTML enriquecido
                        full_html = await page.content()
                        resultado_final = parse_runt_html_data(full_html, placa_normalizada, cedula_normalizada)
                        resultado_final["placa_runt"] = placa_extraida
                        resultado_final["captcha_utilizado"] = final_captcha
                        resultado_final["url"] = page.url
                        resultado_final["titulo_pagina"] = await page.title()
                        logger.info(f"Extracción estructurada completada para placa '{placa_normalizada}'.")
                        return resultado_final

                    # Caso B: Aparece modal de alerta en /html/body/div[3]/div/div[2] (o overlays asociados)
                    modal_elem = page.locator(xpath_modal_alerta)
                    modal_visible = False
                    mensaje_modal = ""

                    if await modal_elem.is_visible():
                        modal_visible = True
                        try:
                            mensaje_modal = (await modal_elem.inner_text(timeout=2000)).strip()
                        except Exception:
                            mensaje_modal = "Error modal (timeout)"
                    elif await page.locator(".swal2-html-container").first.is_visible():
                        modal_visible = True
                        try:
                            mensaje_modal = (await page.locator(".swal2-html-container").first.inner_text(timeout=2000)).strip()
                        except Exception:
                            mensaje_modal = "Error swal (timeout)"
                    elif await page.locator("mat-dialog-container").first.is_visible():
                        modal_visible = True
                        try:
                            mensaje_modal = (await page.locator("mat-dialog-container").first.inner_text(timeout=2000)).strip()
                        except Exception:
                            mensaje_modal = "Error dialog (timeout)"

                    if modal_visible and mensaje_modal:
                        mensaje_lower = mensaje_modal.lower()
                        logger.info(f"Modal de notificación detectado en RUNT: '{mensaje_modal}'")

                        # B.1. Inconsistencia de Propietario
                        if "no corresponden con los propietarios activos" in mensaje_lower:
                            logger.warning(
                                "⚠️ [Inconsistencia RUNT] Los datos no corresponden con propietarios activos."
                            )
                            await cerrar_modal_alerta()

                            return {
                                "exito": False,
                                "inconsistencia": True,
                                "no_encontrado": False,
                                "placa": placa_normalizada,
                                "cedula": cedula_normalizada,
                                "error": (
                                    "Los datos registrados no corresponden con los propietarios "
                                    "activos para el vehículo consultado."
                                ),
                                "mensaje": mensaje_modal,
                                "captcha_utilizado": final_captcha,
                            }

                        # B.1.b. Vehículo no encontrado / sin información registrada en el RUNT
                        if (
                            "no hay información registrada" in mensaje_lower
                            or "no hay informacion registrada" in mensaje_lower
                            or "no se encuentra registrado" in mensaje_lower
                            or "no existe información" in mensaje_lower
                            or "no existe informacion" in mensaje_lower
                            or "no existen registros" in mensaje_lower
                        ):
                            logger.warning(
                                f"⚠️ [RUNT No Encontrado] '{mensaje_modal}'. Finalizando consulta de inmediato sin reintentos."
                            )
                            await cerrar_modal_alerta()

                            return {
                                "exito": False,
                                "inconsistencia": False,
                                "no_encontrado": True,
                                "placa": placa_normalizada,
                                "cedula": cedula_normalizada,
                                "error": "Para el vehículo consultado no hay información registrada en el sistema RUNT.",
                                "mensaje": mensaje_modal,
                                "captcha_utilizado": final_captcha,
                            }

                        # B.2. Captcha inválido ("no es valido" / "no es válido")
                        if "no es valido" in mensaje_lower or "no es válido" in mensaje_lower:
                            logger.warning(
                                f"⚠️ Captcha no válido detectado ('{mensaje_modal}'). Cerrando alerta para reintentar..."
                            )
                            await cerrar_modal_alerta()
                            captcha_invalido_detectado = True
                            break

                        # B.3. Error secundario del banner SOAT: es ruido del portal, se cierra y se sigue esperando
                        if "banner" in mensaje_lower:
                            logger.info("Error del banner SOAT del portal (irrelevante). Cerrando y continuando...")
                            await cerrar_modal_alerta()
                            await asyncio.sleep(0.5)
                            continue

                        # B.4. Error genérico del portal ('Ha ocurrido un error', etc.): reintentar de inmediato
                        logger.warning(f"⚠️ Error del portal RUNT ('{mensaje_modal}'). Cerrando y reintentando...")
                        await cerrar_modal_alerta()
                        captcha_invalido_detectado = True
                        break

                    await asyncio.sleep(0.4)

                if captcha_invalido_detectado:
                    # Esperar que la imagen del captcha se recargue
                    await page.wait_for_timeout(1500)
                    continue

                # Si no detectó ni éxito ni modal en el tiempo límite del intento
                logger.warning(
                    f"Intento #{intento}: No se detectó cambio en {timeout_espera}s. Reintentando..."
                )
                await page.wait_for_timeout(1000)

            # Si se agotaron todos los intentos de captcha sin éxito
            raise RuntimeError(
                f"No fue posible validar el captcha tras {max_intentos_captcha} intentos en el portal RUNT (código no válido)."
            )

        finally:
            await context.close()
            await browser.close()


if __name__ == "__main__":
    import sys

    # Prueba CLI directa: python -m app.workers.extractor [placa] [cedula]
    test_placa = sys.argv[1] if len(sys.argv) > 1 else "OUI42G"
    test_cedula = sys.argv[2] if len(sys.argv) > 2 else "1053860546"

    async def main():
        res = await execute_runt_extraction(test_placa, test_cedula)
        print("Resultado extracción CLI:", res)

    asyncio.run(main())
