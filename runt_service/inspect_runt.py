import json
import logging
import warnings
warnings.filterwarnings("ignore", category=UserWarning)

import easyocr
from playwright.sync_api import sync_playwright

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("inspect_runt")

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

    logger.info("Navegando al RUNT...")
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
    page.locator("xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[1]/div/div/mat-form-field/div/div[1]/div[3]/input").fill("OUI42G")
    page.locator("xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[6]/div[2]/div/mat-form-field/div/div[1]/div[3]/input").fill("1053860546")

    # Captcha
    img = page.locator("xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[7]//img")
    img.wait_for(state="visible", timeout=15000)
    chars = reader.readtext(img.screenshot(), detail=0, allowlist="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
    captcha = "".join(chars).replace(" ", "").strip()
    logger.info(f"Captcha resuelto: {captcha}")

    page.locator("xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div[2]/div[1]/form/div[2]/div/mat-card/mat-card-content/div[7]/div[4]/div/mat-form-field/div/div[1]/div[3]/input").fill(captcha)
    page.get_by_role("button", name="Consultar Información").click()

    xpath_placa = "xpath=/html/body/host-runt-root/app-layout/app-theme-runt2/mat-sidenav-container/mat-sidenav-content/div/ng-component/div/div/div[2]/div[2]/cyrconsultavehiculo-info-vehiculo-detallada/div/div[1]/div[2]/div/div/div[1]/div[2]"
    page.locator(xpath_placa).wait_for(state="visible", timeout=20000)
    logger.info("¡Sección detallada cargada con éxito!")

    # Guardar HTML del contenedor de resultados para analizar su estructura exacta
    container = page.locator("cyrconsultavehiculo-info-vehiculo-detallada")
    html_content = container.inner_html()
    with open("/tmp/runt_detallado.html", "w", encoding="utf-8") as f:
        f.write(html_content)
    logger.info("HTML guardado en /tmp/runt_detallado.html")

    # Analizar paneles de expansión presentes
    panels = page.locator("mat-expansion-panel").all()
    logger.info(f"Total paneles de expansión encontrados: {len(panels)}")
    panel_titles = []
    for p in panels:
        title_elem = p.locator("mat-panel-title")
        if title_elem.count() > 0:
            panel_titles.append(title_elem.inner_text().strip())
    logger.info(f"Títulos de paneles: {panel_titles}")

    context.close()
    browser.close()
