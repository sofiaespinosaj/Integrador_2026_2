import argparse
import logging
import re
import sys
import time
import warnings

# Silenciar advertencias de EasyOCR y PyTorch
warnings.filterwarnings("ignore", category=UserWarning)

import easyocr
from playwright.sync_api import Playwright, sync_playwright

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("runt_ingreso")


def validar_placa(placa: str) -> str:
    """
    Valida y normaliza una placa vehicular colombiana (carro o moto).
    Ejemplos válidos: 'OUI42G', 'ABC123', 'abc-123', 'oui 42g'.
    """
    if not placa or not str(placa).strip():
        raise ValueError("Error de validación: La placa no puede estar vacía.")

    # Eliminar guiones, espacios y pasar a mayúsculas
    limpia = re.sub(r"[^A-Za-z0-9]", "", str(placa)).strip().upper()

    if len(limpia) < 5 or len(limpia) > 6:
        raise ValueError(
            f"Error de validación: La placa '{placa}' es inválida. "
            f"Debe contener entre 5 y 6 caracteres alfanuméricos (longitud actual: {len(limpia)})."
        )

    # Debe contener al menos una letra y al menos un número
    if not re.search(r"[A-Z]", limpia) or not re.search(r"[0-9]", limpia):
        raise ValueError(
            f"Error de validación: La placa '{placa}' debe combinar letras y números (ej: ABC123 u OUI42G)."
        )

    return limpia


def validar_cedula(cedula: str) -> str:
    """
    Valida y normaliza un número de documento / cédula colombiano.
    Permite limpiar puntos, comas, espacios y guiones. Rechaza letras.
    Ejemplos válidos: '1053860546', '1.053.860.546', '10-538-60546'.
    """
    if not cedula or not str(cedula).strip():
        raise ValueError("Error de validación: La cédula no puede estar vacía.")

    texto = str(cedula).strip()
    # Rechazar letras explícitamente
    if re.search(r"[a-zA-Z]", texto):
        raise ValueError(
            f"Error de validación: La cédula '{cedula}' es inválida. Debe contener exclusivamente dígitos numéricos (no se permiten letras)."
        )

    # Limpiar puntos, comas, guiones y espacios
    limpia = re.sub(r"[\.\s\-_,]", "", texto)

    if not re.fullmatch(r"\d{5,12}", limpia):
        raise ValueError(
            f"Error de validación: La cédula '{cedula}' es inválida. "
            f"Debe contener exclusivamente dígitos numéricos entre 5 y 12 dígitos."
        )

    return limpia


def consultar_runt(placa: str, cedula: str, headless: bool = False, pause: bool = False) -> dict:
    """
    Realiza la automatización de ingreso al RUNT con Playwright y EasyOCR.
    Los valores de placa y cédula son dinámicos y validados previamente.

    Args:
        placa (str): Placa del vehículo (ej: 'OUI42G').
        cedula (str): Cédula del propietario (ej: '1053860546').
        headless (bool): False para ver la ventana del navegador, True para modo silencioso.
        pause (bool): True para pausar la página antes de cerrar (útil para inspeccionar el DOM).

    Returns:
        dict: Resumen de la consulta enviada.
    """
    # 1. Validaciones previas
    placa_valida = validar_placa(placa)
    cedula_valida = validar_cedula(cedula)

    logger.info(f"Iniciando consulta RUNT: Placa='{placa_valida}', Cédula='{cedula_valida}'...")

    reader = easyocr.Reader(["en"], gpu=False)

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=headless,
            args=["--no-sandbox", "--disable-dev-shm-usage"] if headless else [],
        )
        context = browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1280, "height": 800},
        )
        page = context.new_page()

        try:
            logger.info("Navegando al portal del RUNT...")
            page.goto(
                "https://portalpublico.runt.gov.co/#/consulta-vehiculo/consulta/consulta-ciudadana",
                timeout=60000,
            )

            try:
                page.wait_for_load_state("networkidle", timeout=15000)
            except Exception:
                page.wait_for_load_state("domcontentloaded", timeout=15000)

            # 1. Procedencia: Seleccionar 'NACIONAL'
            logger.info("Seleccionando Procedencia: NACIONAL...")
            procedencia_selector = page.locator("#mat-select-value-1")
            procedencia_selector.wait_for(state="visible", timeout=20000)
            procedencia_selector.click()
            page.get_by_role("option", name="NACIONAL").click()

            # 2. Consultar Por: Seleccionar 'Placa y Propietario'
            logger.info("Seleccionando Consultar Por: Placa y Propietario...")
            consultar_por_selector = page.locator("#mat-select-value-3")
            consultar_por_selector.wait_for(state="visible", timeout=15000)
            consultar_por_selector.click()
            page.get_by_role("option", name="Placa y Propietario").click()

            # 3. Placa (Dinámica)
            logger.info(f"Ingresando Placa: '{placa_valida}'...")
            xpath_placa = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/"
                "div[1]/div/div/mat-form-field/div/div[1]/div[3]/input"
            )
            input_placa = page.locator(xpath_placa)
            input_placa.wait_for(state="visible", timeout=10000)
            input_placa.fill(placa_valida)

            # 4. Documento / Cédula (Dinámica)
            logger.info(f"Ingresando Documento: '{cedula_valida}'...")
            xpath_documento = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/"
                "div[6]/div[2]/div/mat-form-field/div/div[1]/div[3]/input"
            )
            input_doc = page.locator(xpath_documento)
            input_doc.wait_for(state="visible", timeout=10000)
            input_doc.fill(cedula_valida)

            # XPaths y Selectores clave especificados por el RUNT
            xpath_captcha_img = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[7]//img"
            )
            xpath_captcha_input = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/"
                "div[7]/div[4]/div/mat-form-field/div/div[1]/div[3]/input"
            )
            xpath_modal_alerta = "xpath=/html/body/div[3]/div/div[2]"
            xpath_placa_resultado = (
                "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/"
                "mat-sidenav-container/mat-sidenav-content/div/ng-component/"
                "div/div/div[2]/div[2]/cyrconsultavehiculo-info-vehiculo-detallada/"
                "div/div[1]/div[2]/div/div/div[1]/div[2]"
            )

            # 5. Bucle de resolución de Captcha y Envío (con reintento si el captcha no es válido)
            max_intentos_captcha = 4

            for intento in range(1, max_intentos_captcha + 1):
                logger.info(
                    f"--- Intento de validación y consulta #{intento} de {max_intentos_captcha} ---"
                )

                # 5a. Capturar imagen de captcha
                img_element = page.locator(xpath_captcha_img)
                img_element.wait_for(state="visible", timeout=15000)
                page.wait_for_timeout(500)

                img_buffer = img_element.screenshot()

                # 5b. Resolver con EasyOCR
                detected_chars = reader.readtext(
                    img_buffer,
                    detail=0,
                    allowlist="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
                )
                final_captcha = "".join(detected_chars).replace(" ", "").strip()
                logger.info(f"[Intento #{intento}] Captcha detectado por EasyOCR: '{final_captcha}'")

                # 5c. Ingresar código captcha
                input_captcha = page.locator(xpath_captcha_input)
                input_captcha.wait_for(state="visible", timeout=10000)
                input_captcha.fill(final_captcha)

                # 5d. Clic en botón 'Consultar Información'
                logger.info("Enviando formulario (Consultar Información)...")
                page.get_by_role("button", name="Consultar Información").click()

                # 6. Espera activa de respuesta: Éxito (Placa) vs Alerta Modal (Inconsistencia / Captcha inválido)
                tiempo_inicio = time.time()
                timeout_espera = 20.0  # 20 segundos máximo por intento
                captcha_invalido_detectado = False

                while (time.time() - tiempo_inicio) < timeout_espera:
                    # Caso A: Ingreso exitoso -> Aparece la sección detallada con la placa
                    elem_placa = page.locator(xpath_placa_resultado)
                    if elem_placa.is_visible():
                        placa_extraida = elem_placa.inner_text().strip()
                        logger.info(
                            f"✅ [Éxito] Consulta RUNT completada. Placa encontrada: '{placa_extraida}'"
                        )
                        if pause:
                            logger.info("Pausando navegador para inspección visual (--pause)...")
                            page.pause()

                        return {
                            "exito": True,
                            "inconsistencia": False,
                            "placa": placa_valida,
                            "cedula": cedula_valida,
                            "placa_runt": placa_extraida,
                            "captcha_utilizado": final_captcha,
                            "mensaje": f"Consulta exitosa en el RUNT. Vehículo localizado con placa '{placa_extraida}'.",
                            "url": page.url,
                        }

                    # Caso B: Aparece modal de alerta en /html/body/div[3]/div/div[2] (o overlays asociados)
                    modal_elem = page.locator(xpath_modal_alerta)
                    modal_visible = False
                    mensaje_modal = ""

                    if modal_elem.is_visible():
                        modal_visible = True
                        mensaje_modal = modal_elem.inner_text().strip()
                    elif page.locator(".swal2-html-container").first.is_visible():
                        modal_visible = True
                        mensaje_modal = page.locator(".swal2-html-container").first.inner_text().strip()
                    elif page.locator("mat-dialog-container").first.is_visible():
                        modal_visible = True
                        mensaje_modal = page.locator("mat-dialog-container").first.inner_text().strip()

                    if modal_visible and mensaje_modal:
                        mensaje_lower = mensaje_modal.lower()
                        logger.info(f"Modal de notificación detectado en RUNT: '{mensaje_modal}'")

                        # B.1. Inconsistencia de Propietario
                        if "no corresponden con los propietarios activos" in mensaje_lower:
                            logger.warning(
                                "⚠️ [Inconsistencia RUNT] Los datos no corresponden con propietarios activos."
                            )
                            # Cerrar diálogo si hay botón de aceptar
                            btn_cerrar = page.locator(
                                "xpath=/html/body/div[3]//button | //button[contains(., 'Aceptar')] | //button[contains(., 'OK')]"
                            ).first
                            if btn_cerrar.is_visible():
                                btn_cerrar.click()

                            if pause:
                                page.pause()

                            return {
                                "exito": False,
                                "inconsistencia": True,
                                "placa": placa_valida,
                                "cedula": cedula_valida,
                                "error": (
                                    "Los datos registrados no corresponden con los propietarios "
                                    "activos para el vehículo consultado."
                                ),
                                "mensaje": mensaje_modal,
                                "captcha_utilizado": final_captcha,
                            }

                        # B.2. Captcha inválido ("no es valido" / "no es válido")
                        if "no es valido" in mensaje_lower or "no es válido" in mensaje_lower:
                            logger.warning(
                                f"⚠️ Captcha no válido detectado ('{mensaje_modal}'). Cerrando alerta para reintentar..."
                            )
                            btn_cerrar = page.locator(
                                "xpath=/html/body/div[3]//button | //button[contains(., 'Aceptar')] | //button[contains(., 'OK')]"
                            ).first
                            if btn_cerrar.is_visible():
                                btn_cerrar.click()
                                page.wait_for_timeout(1000)

                            captcha_invalido_detectado = True
                            break

                    page.wait_for_timeout(400)

                if captcha_invalido_detectado:
                    page.wait_for_timeout(1500)
                    continue

                logger.warning(
                    f"Intento #{intento}: No se detectó cambio en {timeout_espera}s. Reintentando..."
                )
                page.wait_for_timeout(1000)

            raise RuntimeError(
                f"No fue posible validar el captcha tras {max_intentos_captcha} intentos en el portal RUNT (código no válido)."
            )

        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Automatización de ingreso al RUNT")
    parser.add_argument(
        "--placa",
        type=str,
        default="OUI42G",
        help="Placa del vehículo (ej: OUI42G, ABC123)",
    )
    parser.add_argument(
        "--cedula",
        type=str,
        default="1053860546",
        help="Cédula del propietario (ej: 1053860546)",
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Ejecutar sin abrir ventana gráfica del navegador",
    )
    parser.add_argument(
        "--pause",
        action="store_true",
        help="Pausar navegador tras la consulta (playwright pause)",
    )

    args = parser.parse_args()

    try:
        resultado = consultar_runt(
            placa=args.placa,
            cedula=args.cedula,
            headless=args.headless,
            pause=args.pause,
        )
        print("\n=== CONSULTA RUNT ENVIADA CON ÉXITO ===")
        print(f"Placa: {resultado['placa']}")
        print(f"Cédula: {resultado['cedula']}")
        print(f"Captcha resuelto: {resultado['captcha_detectado']}")
        print(f"URL resultante: {resultado['url']}")
    except ValueError as e:
        print(f"\n❌ Error de validación: {e}", file=sys.stderr)
        sys.exit(1)
    except Exception as e:
        print(f"\n❌ Error durante la consulta al RUNT: {e}", file=sys.stderr)
        sys.exit(1)
