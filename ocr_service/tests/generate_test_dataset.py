import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
import numpy as np

OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "dataset_images")
os.makedirs(OUTPUT_DIR, exist_ok=True)

def create_base_id_image(
    doc_type: str,
    number: str,
    last_names: str,
    names: str,
    width: int = 700,
    height: int = 440
) -> Image.Image:
    """Crea una imagen base con proporción de cédula colombiana (CR80)."""
    # Color de fondo: amarillo pálido para clásica, gris azulado para digital
    bg_color = (250, 240, 190) if doc_type == "YELLOW" else (225, 235, 245)
    img = Image.new("RGB", (width, height), color=bg_color)
    draw = ImageDraw.Draw(img)

    # Marco o bordes
    border_color = (200, 180, 120) if doc_type == "YELLOW" else (180, 200, 220)
    draw.rectangle([10, 10, width - 10, height - 10], outline=border_color, width=3)

    # Encabezado
    draw.text((width // 4, 30), "REPUBLICA DE COLOMBIA", fill=(20, 20, 20))
    if doc_type == "YELLOW":
        draw.text((width // 4, 55), "IDENTIFICACION PERSONAL", fill=(50, 50, 50))
        draw.text((width // 4, 75), "CEDULA DE CIUDADANIA", fill=(80, 40, 20))
        draw.text((width // 4, 110), f"NUMERO  {number}", fill=(0, 0, 0))
    else:
        draw.text((width // 4, 55), "REGISTRADURIA NACIONAL DEL ESTADO CIVIL", fill=(40, 40, 40))
        draw.text((width // 4, 75), "CEDULA DE CIUDADANIA DIGITAL", fill=(20, 60, 120))
        draw.text((width // 4, 110), f"NUIP  {number}", fill=(0, 0, 0))

    # Recuadro de foto simulada a la izquierda
    draw.rectangle([35, 90, 155, 250], fill=(210, 210, 210), outline=(120, 120, 120), width=2)
    draw.text((65, 160), "FOTO", fill=(100, 100, 100))

    # Campos de apellidos y nombres
    draw.text((width // 4, 150), "APELLIDOS", fill=(90, 90, 90))
    draw.text((width // 4, 175), last_names, fill=(0, 0, 0))

    draw.text((width // 4, 215), "NOMBRES", fill=(90, 90, 90))
    draw.text((width // 4, 240), names, fill=(0, 0, 0))

    # Información secundaria (fechas, lugar) para simular contenido real
    draw.text((width // 4, 280), "FECHA DE NACIMIENTO: 15-MAR-1992", fill=(70, 70, 70))
    draw.text((width // 4, 305), "LUGAR: BOGOTA D.C.", fill=(70, 70, 70))
    draw.text((width // 4, 330), "ESTATURA: 1.75   SEXO: M   G.S. RH: O+", fill=(70, 70, 70))

    # Huella simulada a la derecha
    draw.rectangle([width - 150, 200, width - 40, 340], fill=(230, 230, 230), outline=(160, 160, 160), width=1)
    draw.text((width - 120, 260), "HUELLA", fill=(130, 130, 130))

    return img

def apply_low_light(img: Image.Image) -> Image.Image:
    """Simula toma con baja iluminación."""
    enhancer = ImageEnhance.Brightness(img)
    return enhancer.enhance(0.45)

def apply_overexposure(img: Image.Image) -> Image.Image:
    """Simula toma sobreexpuesta / exceso de luz."""
    enhancer = ImageEnhance.Brightness(img)
    return enhancer.enhance(1.6)

def apply_rotation(img: Image.Image, angle: float = 6.0) -> Image.Image:
    """Simula ángulo o rotación de celular."""
    return img.rotate(angle, expand=True, fillcolor=(240, 240, 240))

def apply_blur(img: Image.Image) -> Image.Image:
    """Simula foto ligeramente movida o fuera de foco."""
    return img.filter(ImageFilter.GaussianBlur(radius=1.8))

def apply_hologram_noise(img: Image.Image) -> Image.Image:
    """Simula reflejo de holograma en cédula amarilla."""
    arr = np.array(img).astype(np.float32)
    # Crear franja diagonal reflectiva
    h, w, _ = arr.shape
    for y in range(h):
        for x in range(w):
            if abs((x - y) - (w // 3)) < 60:
                arr[y, x] = np.clip(arr[y, x] + 50, 0, 255)
    return Image.fromarray(arr.astype(np.uint8))

def generate_all_15_cases():
    print("Generando set de 15 imágenes de prueba de cédulas colombianas...")
    
    # 1. Cédula Amarilla Óptima
    img1 = create_base_id_image("YELLOW", "1.032.456.789", "GOMEZ PEREZ", "JUAN CARLOS")
    img1.save(os.path.join(OUTPUT_DIR, "01_cedula_amarilla_optima.jpg"), quality=95)

    # 2. Cédula Amarilla con Baja Luz
    img2 = apply_low_light(create_base_id_image("YELLOW", "1.014.234.567", "RODRIGUEZ MARTINEZ", "ANDRES FELIPE"))
    img2.save(os.path.join(OUTPUT_DIR, "02_cedula_amarilla_baja_luz.jpg"), quality=85)

    # 3. Cédula Amarilla Sobreexpuesta / Brillo
    img3 = apply_overexposure(create_base_id_image("YELLOW", "52.345.678", "SANCHEZ TORRES", "MARIA CAMILA"))
    img3.save(os.path.join(OUTPUT_DIR, "03_cedula_amarilla_sobreexpuesta.jpg"), quality=85)

    # 4. Cédula Amarilla con Rotación (Foto inclinada)
    img4 = apply_rotation(create_base_id_image("YELLOW", "79.876.543", "HERNANDEZ LOPEZ", "CARLOS EDUARDO"), 7.5)
    img4.save(os.path.join(OUTPUT_DIR, "04_cedula_amarilla_rotada.jpg"), quality=90)

    # 5. Cédula Amarilla con Ruido de Holograma
    img5 = apply_hologram_noise(create_base_id_image("YELLOW", "1.020.345.678", "RAMIREZ CASTRO", "DIEGO FERNANDO"))
    img5.save(os.path.join(OUTPUT_DIR, "05_cedula_amarilla_holograma.jpg"), quality=90)

    # 6. Cédula Amarilla con Ligero Desenfoque
    img6 = apply_blur(create_base_id_image("YELLOW", "1.098.765.432", "VARGAS DIAZ", "LILIANA PATRICIA"))
    img6.save(os.path.join(OUTPUT_DIR, "06_cedula_amarilla_desenfocada.jpg"), quality=85)

    # 7. Cédula Digital (Policarbonato) Óptima
    img7 = create_base_id_image("DIGITAL", "1032456789", "MORENO RIOS", "SOFIA VALENTINA")
    img7.save(os.path.join(OUTPUT_DIR, "07_cedula_digital_optima.jpg"), quality=95)

    # 8. Cédula Digital con Baja Iluminación
    img8 = apply_low_light(create_base_id_image("DIGITAL", "1015678901", "GUTIERREZ ROJAS", "MATEO SEBASTIAN"))
    img8.save(os.path.join(OUTPUT_DIR, "08_cedula_digital_baja_luz.jpg"), quality=85)

    # 9. Cédula Digital Inclinada / Perspectiva Celular
    img9 = apply_rotation(create_base_id_image("DIGITAL", "1023456789", "JIMENEZ SUAREZ", "CAMILO ANDRES"), -5.0)
    img9.save(os.path.join(OUTPUT_DIR, "09_cedula_digital_inclinada.jpg"), quality=90)

    # 10. Cédula Amarilla con Apellidos Compuestos ("DE LA", "SAN")
    img10 = create_base_id_image("YELLOW", "1.045.678.901", "DE LA ROSA SAN MARTIN", "GABRIEL ENRIQUE")
    img10.save(os.path.join(OUTPUT_DIR, "10_cedula_apellidos_compuestos.jpg"), quality=95)

    # 11. Cédula Tradicional Antigua (8 Dígitos)
    img11 = create_base_id_image("YELLOW", "80.123.456", "ORTEGA CASTILLO", "RICARDO ALBERTO")
    img11.save(os.path.join(OUTPUT_DIR, "11_cedula_antigua_8digitos.jpg"), quality=95)

    # 12. Cédula con Espaciado en Dígitos (1 032 456 789)
    img12 = create_base_id_image("YELLOW", "1 032 456 789", "ACOSTA BENITEZ", "VALERIA")
    img12.save(os.path.join(OUTPUT_DIR, "12_cedula_con_espacios.jpg"), quality=90)

    # 13. Cédula Femenina Tradicional (7 Dígitos)
    img13 = create_base_id_image("YELLOW", "51.654.321", "MENDOZA NAVARRO", "ESPERANZA")
    img13.save(os.path.join(OUTPUT_DIR, "13_cedula_femenina_7digitos.jpg"), quality=90)

    # 14. Cédula Digital con Formato NUIP
    img14 = create_base_id_image("DIGITAL", "1198765432", "DEL CASTILLO PARRA", "JUAN SEBASTIAN")
    img14.save(os.path.join(OUTPUT_DIR, "14_cedula_digital_nuip.jpg"), quality=95)

    # 15. Imagen Negativa (No es cédula - un fondo plano con un objeto)
    img15 = Image.new("RGB", (700, 440), color=(180, 200, 220))
    d15 = ImageDraw.Draw(img15)
    d15.ellipse([250, 120, 450, 320], fill=(240, 100, 100), outline=(200, 50, 50), width=4)
    d15.text((320, 210), "OBJETO NO CEDULA", fill=(255, 255, 255))
    img15.save(os.path.join(OUTPUT_DIR, "15_imagen_negativa_no_cedula.jpg"), quality=90)

    print(f"Set de 15 imágenes generado exitosamente en: {OUTPUT_DIR}")

if __name__ == "__main__":
    generate_all_15_cases()
