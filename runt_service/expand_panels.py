import logging
import time
import warnings
warnings.filterwarnings("ignore", category=UserWarning)

import easyocr
from playwright.sync_api import sync_playwright

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("expand_panels_reliable")

reader = easyocr.Reader(["en"], gpu=False)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        headless=True,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
    )
    context = browser.new_context(
        user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36",
        viewport={"width": 1280, "height": 800},
    )
    page = context.new_page()

    page.goto("https://portalpublico.runt.gov.co/#/consulta-vehiculo/consulta/consulta-ciudadana", timeout=60000)
    page.wait_for_load_state("domcontentloaded", timeout=15000)

    # Procedencia
    page.locator("#mat-select-value-1").wait_for(state="visible", timeout=20000)
    page.locator("#mat-select-value-1").click()
    page.get_by_role("option", name="NACIONAL").click()

    # Consultar Por
    page.locator("#mat-select-value-3").wait_for(state="visible", timeout=15000)
    page.locator("#mat-select-value-3").click()
    page.get_by_role("option", name="Placa y Propietario").click()

    # Placa y Documento
    xpath_placa = "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[1]/div/div/mat-form-field/div/div[1]/div[3]/input"
    xpath_doc = "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[6]/div[2]/div/mat-form-field/div/div[1]/div[3]/input"
    xpath_img = "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[7]//img"
    xpath_input_captcha = "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[7]/div[4]/div/mat-form-field/div/div[1]/div[3]/input"
    xpath_placa_res = "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div/div[2]/div[2]/cyrconsultavehiculo-info-vehiculo-detallada/div/div[1]/div[2]/div/div/div[1]/div[2]"

    page.locator(xpath_placa).fill("OUI42G")
    page.locator(xpath_doc).fill("1053860546")

    # Retry loop
    success = False
    for attempt in range(1, 5):
        logger.info(f"Attempt #{attempt}...")
        img_elem = page.locator(xpath_img)
        img_elem.wait_for(state="visible", timeout=15000)
        page.wait_for_timeout(500)
        chars = reader.readtext(img_elem.screenshot(), detail=0, allowlist="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
        captcha = "".join(chars).replace(" ", "").strip()
        logger.info(f"Captcha #{attempt}: {captcha}")

        page.locator(xpath_input_captcha).fill(captcha)
        page.get_by_role("button", name="Consultar Información").click()

        # Wait for either success or modal
        t0 = time.time()
        retry_needed = False
        while time.time() - t0 < 15:
            if page.locator(xpath_placa_res).is_visible():
                success = True
                break
            modal = page.locator("xpath=/html/body/div[3]/div/div[2]")
            if modal.is_visible():
                txt = modal.inner_text().strip().lower()
                if txt:
                    logger.info(f"Modal text: {txt}")
                    btn_cerrar = page.locator("xpath=/html/body/div[3]//button | //button[contains(., 'Aceptar')] | //button[contains(., 'OK')]").first
                    if btn_cerrar.is_visible():
                        btn_cerrar.click()
                    page.wait_for_timeout(1000)
                    retry_needed = True
                    break
            page.wait_for_timeout(400)

        if success:
            break
        if retry_needed:
            page.wait_for_timeout(1000)

    if not success:
        logger.error("Failed to query vehicle")
        browser.close()
        exit(1)

    logger.info("Consulta exitosa. Esperando estabilización del DOM...")
    page.wait_for_timeout(2000)

    # 1. Expandir 'Datos Técnicos del Vehículo'
    logger.info("Expandiendo Datos Técnicos del Vehículo...")
    panel_tecnicos = page.locator("mat-expansion-panel").filter(has_text="Datos Técnicos del Vehículo")
    panel_tecnicos.locator("mat-expansion-panel-header").click()
    page.wait_for_timeout(2000)
    print("\n--- CONTENIDO DATOS TÉCNICOS ---")
    print(panel_tecnicos.inner_text())

    # 2. Expandir 'Póliza SOAT'
    logger.info("Expandiendo Póliza SOAT...")
    panel_soat = page.locator("mat-expansion-panel").filter(has_text="Póliza SOAT")
    panel_soat.locator("mat-expansion-panel-header").click()
    page.wait_for_timeout(2500)
    print("\n--- CONTENIDO PÓLIZA SOAT ---")
    print(panel_soat.inner_text())

    # 3. Expandir 'Certificado de revisión técnico mecánica...'
    logger.info("Expandiendo RTM...")
    panel_rtm = page.locator("mat-expansion-panel").filter(has_text="revisión técnico mecánica")
    panel_rtm.locator("mat-expansion-panel-header").click()
    page.wait_for_timeout(2500)
    print("\n--- CONTENIDO RTM ---")
    print(panel_rtm.inner_text())

    # Guardar HTML completo de toda la página después de expandir
    with open("/tmp/runt_all_expanded.html", "w", encoding="utf-8") as f:
        f.write(page.content())
    logger.info("HTML guardado en /tmp/runt_all_expanded.html")

    browser.close()
