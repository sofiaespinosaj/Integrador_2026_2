import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// No hay librería de pruebas de componentes: estas pruebas leen el código de Inicio (HU36) y fijan reglas que no deben
// romperse por descuido: nada del diseño de ejemplo, ningún dato inventado, tokens del tema, sin rol ni correo, sin el
// reloj del teléfono, y los espacios opcionales solo dentro de condicionales sobre datos reales.
const RAIZ = new URL('../', import.meta.url);
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// Todo el código de `features/home` (sin pruebas).
const ARCHIVOS = (readdirSync(RAIZ, { recursive: true }) as string[])
  .map((ruta) => ruta.replaceAll('\\', '/'))
  .filter((ruta) => /\.(ts|tsx)$/.test(ruta) && !/\.test\.ts$/.test(ruta));
const codigoDe = (ruta: string) => sinComentarios(readFileSync(new URL(ruta, RAIZ), 'utf8'));
const PRESENTACION = ARCHIVOS.filter((r) => r.startsWith('presentation/') && r.endsWith('.tsx'));

describe('features/home: archivos', () => {
  it('encuentra el código a revisar', () => {
    expect(ARCHIVOS.length).toBeGreaterThan(15);
    expect(PRESENTACION).toEqual(expect.arrayContaining(['presentation/HomeCliente.tsx', 'presentation/TarjetaServicioActiva.tsx']));
  });
});

describe.each(ARCHIVOS)('%s', (ruta) => {
  const codigo = codigoDe(ruta);

  it('sin colores hexadecimales sueltos ni fuentes propias ni tamaños escritos a mano', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).not.toMatch(/fontFamily/);
    expect(codigo).not.toMatch(/fontSize\s*:/);
  });

  it('sin textos ni datos del diseño de ejemplo', () => {
    const prohibidos = [
      /Alejandro/,
      /ABC-?123/,
      /XYZ-?789/,
      /Carlos/,
      /ETA:/,
      /Garant[ií]a/,
      /M[aá]s popular/i,
      /20\s?%\s?OFF/i,
      /Aprovechar oferta/i,
      /menos de 2 minutos/i,
      /Valets/i,
      /R[aá]pido\s?·/,
      /\b\d+ min\b/,
      /Medell[ií]n/,
      /Mazda/,
      /Toyota/,
      /COP\b/,
    ];
    for (const patron of prohibidos) expect(codigo, String(patron)).not.toMatch(patron);
  });

  it('sin estrellas ni calificaciones', () => {
    expect(codigo).not.toMatch(/\bstar\b/);
    expect(codigo).not.toMatch(/\bstar-(outline|half|half-full)\b/);
    expect(codigo).not.toMatch(/calificaci|estrella|★|⭐/i);
  });

  it('sin rol ni correo en pantalla, sin el reloj del teléfono, sin consola y sin pre-comprobaciones del máximo de activos', () => {
    expect(codigo).not.toMatch(/Tu rol/);
    expect(codigo).not.toMatch(/\.role\b/);
    expect(codigo).not.toMatch(/\bemail\b/i);
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
    expect(codigo).not.toMatch(/console\./);
    expect(codigo).not.toMatch(/getReglas|maxActivas/);
  });
});

describe.each(PRESENTACION)('%s (presentación)', (ruta) => {
  const codigo = codigoDe(ruta);

  it('usa los tokens del tema y la tipografía compartida', () => {
    if (codigo.includes('StyleSheet.create')) expect(codigo).toContain("from '@/core/ui/tema'");
  });

  it('todo Pressable tiene rol de accesibilidad', () => {
    const pressables = (codigo.match(/<Pressable/g) ?? []).length;
    const roles = (codigo.match(/accessibilityRole=/g) ?? []).length;
    expect(roles).toBeGreaterThanOrEqual(pressables);
  });
});

describe('precio', () => {
  it('la tarjeta del tipo de lavado usa formatearCop y no escribe cifras ni usa toLocaleString', () => {
    const codigo = codigoDe('presentation/TarjetaTipoLavado.tsx');
    expect(codigo).toContain('formatearCop(tipo.precioBase)');
    expect(codigo).not.toMatch(/toLocaleString|Intl\./);
    expect(codigo).not.toMatch(/\$\s?\d/);
  });
});

describe('accesibilidad y objetivos táctiles', () => {
  it('la campana y el avatar tienen etiqueta y al menos 44 de lado', () => {
    const codigo = codigoDe('presentation/EncabezadoHome.tsx');
    expect(codigo).toContain("'Notificaciones'");
    expect(codigo).toContain('accessibilityLabel="Ir a mi perfil"');
    expect(codigo).toMatch(/boton:\s*\{\s*width:\s*44,\s*height:\s*44/);
  });

  it('«Cambiar» tiene etiqueta y al menos 44 de alto; la lista marca el seleccionado', () => {
    const selector = codigoDe('presentation/SelectorVehiculo.tsx');
    expect(selector).toContain('accessibilityLabel={`Cambiar vehículo.');
    expect(selector).toContain('minHeight: 44');
    const lista = codigoDe('presentation/ListaVehiculos.tsx');
    expect(lista).toContain('accessibilityState={{ selected: elegido }}');
    expect(lista).toMatch(/cerrar:\s*\{\s*width:\s*44,\s*height:\s*44/);
  });

  it('la barra de progreso se comunica con texto «Paso N de 10» y no solo con color', () => {
    const codigo = codigoDe('presentation/TarjetaServicioActiva.tsx');
    expect(codigo).toContain('{modelo.progreso.texto}');
    expect(codigo).toContain('accessibilityLabel={modelo.progreso.texto}');
    expect(codigo).toContain('accessibilityRole="progressbar"');
  });

  it('«Ver todos», «Ver los N servicios activos» y «Rastrear en vivo» tienen al menos 44 de alto', () => {
    expect(codigoDe('presentation/CarruselServicios.tsx')).toContain('minHeight: 44');
    const tarjeta = codigoDe('presentation/TarjetaServicioActiva.tsx');
    expect(tarjeta.match(/minHeight:\s*44/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('espacios opcionales: solo con datos reales', () => {
  const tarjeta = codigoDe('presentation/TarjetaServicioActiva.tsx');

  it('el conductor, el ETA y «Rastrear en vivo» solo se pintan dentro de un condicional sobre el modelo', () => {
    expect(tarjeta).toMatch(/\{modelo\.conductor \? \(/);
    expect(tarjeta).toMatch(/\{modelo\.etaTexto \? \(/);
    expect(tarjeta).toMatch(/\{modelo\.rastreo \? \(/);
    expect(tarjeta.indexOf('Rastrear en vivo')).toBeGreaterThan(tarjeta.indexOf('{modelo.rastreo ? ('));
    expect(tarjeta.indexOf('Conductor:')).toBeGreaterThan(tarjeta.indexOf('{modelo.conductor ? ('));
  });

  it('el texto de los espacios opcionales no existe en ningún otro archivo', () => {
    for (const ruta of ARCHIVOS.filter((r) => r !== 'presentation/TarjetaServicioActiva.tsx')) {
      expect(codigoDe(ruta), ruta).not.toMatch(/Rastrear en vivo|Conductor:/);
    }
  });

  it('Inicio no pasa conductor, ETA ni rastreo (no hay fuente todavía)', () => {
    const home = codigoDe('presentation/HomeCliente.tsx');
    expect(home).not.toMatch(/extras=|conductor=|eta=|rastreo=/);
  });

  it('el indicador de la campana solo se pinta si indicadorNotificaciones devuelve algo, e Inicio solo le pasa fuentes reales (chat y reportes de la HU15)', () => {
    const encabezado = codigoDe('presentation/EncabezadoHome.tsx');
    expect(encabezado).toContain('indicadorNotificaciones(pendientes)');
    expect(encabezado).toMatch(/\{indicador \? \(/);
    expect(codigoDe('presentation/HomeCliente.tsx').match(/pendientes={[^}]*}/g)).toEqual(['pendientes={conteoNoLeidas + notificacionesCliente(pendientes).length}']);
  });

  it('el banner solo muestra la bienvenida sin servicios activos', () => {
    const banner = codigoDe('presentation/BannerSuperior.tsx');
    expect(banner).toContain('elegirServicioActivo(lista)');
    expect(banner).toMatch(/if \(!elegido\) return <BannerBienvenida/);
  });
});

describe('Home solo cambia para el cliente', () => {
  const index = readFileSync(new URL('../../../app/(app)/index.tsx', import.meta.url), 'utf8');
  const codigo = sinComentarios(index);

  it('el cliente va a HomeCliente y conductor y administrador conservan su contenido', () => {
    expect(codigo).toContain("if (user.role === 'cliente') return <HomeCliente />;");
    expect(codigo).toContain('conductor: {');
    expect(codigo).toContain('admin: {');
    expect(codigo).toContain('texto="Cerrar sesión"');
    expect(codigo).toContain('texto="Probar acceso admin"');
    expect(codigo).toContain("router.replace('/completar-registro')");
  });
});

describe('tarjeta del carrusel: botón accesible y sin recortes', () => {
  const codigo = codigoDe('presentation/TarjetaTipoLavado.tsx');

  it('cada botón nombra su servicio, tiene al menos 54 de alto y deja bajar el texto de línea', () => {
    expect(codigo).toContain('accessibilityLabel={`Solicitar servicio ${tipo.nombre}`}');
    expect(codigo).toContain('minHeight: 54');
    expect(codigo).not.toMatch(/botonTexto[^\n]*numberOfLines|<Text[^>]*numberOfLines=\{1\}[^>]*>Solicitar/);
  });

  it('el botón apagado (sin precio válido o sin vehículos cargados) no se puede pulsar', () => {
    expect(codigo).toContain('disabled={inactivo}');
    expect(codigo).toContain('!tipoSeleccionable(tipo) || deshabilitado === true');
  });
});
