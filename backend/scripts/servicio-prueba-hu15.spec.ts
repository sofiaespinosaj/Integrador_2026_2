import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ErrorServicioPrueba,
  LADO_LARGO_MAX,
  MAX_BYTES_FOTO,
  PREFIJO_MARCA,
  correoCoincide,
  leerEntorno,
  marcaDeServicio,
  nombreDeToma,
  planearFotos,
} from './servicio-prueba-hu15.mjs';

// HU15 — Servicio de PRUEBA con fotos reales (crear-servicio-prueba-hu15.mjs). Aquí solo los ayudantes puros y el contrato de fuente: sin red, sin base, sin fotos reales.
const PLANTILLA = [
  ['frontal', true], ['trasera', true], ['lateral_izquierdo', true], ['lateral_derecho', true], ['capo', true],
  ['rueda_delantera_izquierda', true], ['rueda_delantera_derecha', true], ['rueda_trasera_izquierda', true], ['rueda_trasera_derecha', true], ['tablero', true],
  ['asientos', false], ['baul', false], ['habitaculo', false],
].map(([id, obligatorio], i) => ({ id: id as string, obligatorio: obligatorio as boolean, orden: i + 1 }));

describe('leerEntorno', () => {
  const base = { HU15_CLIENTE_CORREO: ' Cliente.Prueba@Example.com ', HU15_CONDUCTOR_CORREO: 'juan.conductor@example.com', HU15_PLACA: 'abc123' };

  it('normaliza correos (minúsculas, sin espacios) y la placa (mayúsculas) y usa el puerto 3000 por defecto', () => {
    expect(leerEntorno(base)).toEqual({ clienteCorreo: 'cliente.prueba@example.com', conductorCorreo: 'juan.conductor@example.com', placa: 'ABC123', api: 'http://localhost:3000' });
  });

  it('acepta HU15_API_URL local (localhost o 127.0.0.1, con puerto) y le quita la barra final', () => {
    expect(leerEntorno({ ...base, HU15_API_URL: 'http://localhost:3100/' }).api).toBe('http://localhost:3100');
    expect(leerEntorno({ ...base, HU15_API_URL: 'http://127.0.0.1:3100' }).api).toBe('http://127.0.0.1:3100');
  });

  it('rechaza un backend que no sea local: el script crea una sesión de un conductor y no la manda a ningún otro sitio', () => {
    for (const malo of ['https://api.ejemplo.test', 'http://localhost.evil.test:3000', 'http://user:clave@localhost:3000', 'http://192.168.1.25:3000', 'ftp://localhost', 'localhost:3000']) {
      expect(() => leerEntorno({ ...base, HU15_API_URL: malo }), malo).toThrow(ErrorServicioPrueba);
    }
  });

  it('lo que falta se nombra (solo nombres de variables, nunca valores)', () => {
    try {
      leerEntorno({ HU15_PLACA: 'ABC123' });
      throw new Error('debió fallar');
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorServicioPrueba);
      expect((e as Error).message).toMatch(/HU15_CLIENTE_CORREO/);
      expect((e as Error).message).toMatch(/HU15_CONDUCTOR_CORREO/);
      expect((e as Error).message).not.toMatch(/ABC123/);
    }
  });

  it('rechaza correos o placa mal formados y que el cliente y el conductor sean la misma cuenta', () => {
    for (const cambio of [{ HU15_CLIENTE_CORREO: 'no es un correo' }, { HU15_CONDUCTOR_CORREO: 'a@b' }, { HU15_PLACA: 'ABC-123' }, { HU15_PLACA: 'AB1234' }, { HU15_CONDUCTOR_CORREO: 'CLIENTE.prueba@example.com' }]) {
      expect(() => leerEntorno({ ...base, ...cambio }), JSON.stringify(cambio)).toThrow(ErrorServicioPrueba);
    }
  });

  it('el error no repite los valores recibidos', () => {
    try {
      leerEntorno({ ...base, HU15_CLIENTE_CORREO: 'esto-no-es-un-correo-secreto' });
    } catch (e) {
      expect((e as Error).message).not.toContain('secreto');
    }
  });
});

describe('marcaDeServicio', () => {
  it('empieza por el prefijo que reconoce limpiar-reportes-de-prueba.sql', () => {
    expect(PREFIJO_MARCA).toBe('Servicio de prueba HU15');
    expect(marcaDeServicio('app-02')).toBe('Servicio de prueba HU15 · fotos de app-02');
    expect(marcaDeServicio('app-02').startsWith(PREFIJO_MARCA)).toBe(true);
  });

  it('el nombre de la carpeta es seguro (letras, números, punto, guion y guion bajo)', () => {
    for (const malo of ['', 'a/b', '..', 'a b', "a'; drop", 'x'.repeat(61)]) expect(() => marcaDeServicio(malo), malo).toThrow(ErrorServicioPrueba);
  });
});

describe('nombreDeToma', () => {
  it('el nombre del archivo es la toma de HU13', () => {
    expect(nombreDeToma('frontal.jpg')).toBe('frontal');
    expect(nombreDeToma('Rueda_Trasera_Derecha.JPEG')).toBe('rueda_trasera_derecha');
  });

  it('rechaza rutas, otras extensiones y nombres raros', () => {
    for (const malo of ['a/frontal.jpg', '..\\frontal.jpg', 'frontal.png', 'frontal', '.jpg', 'fron tal.jpg', 'frontal.jpg.exe']) expect(() => nombreDeToma(malo), malo).toThrow(ErrorServicioPrueba);
  });
});

describe('planearFotos: las reglas de HU13 antes de subir nada', () => {
  const bytes = (n = 10) => Buffer.alloc(n, 1);
  const archivos = (tomas: string[]) => tomas.map((t) => ({ nombre: `${t}.jpg`, bytes: bytes() }));
  const analizar = (_b: Buffer) => ({ ok: true as const, ancho: 1600, alto: 1118, limpio: Buffer.from('limpio') });
  const TODAS_MENOS_BAUL = PLANTILLA.filter((p) => p.id !== 'baul' && p.id !== 'habitaculo').map((p) => p.id);

  it('con las 10 obligatorias y una opcional: devuelve las fotos en el orden de la plantilla y avisa qué opcionales no están', () => {
    const r = planearFotos({ archivos: archivos([...TODAS_MENOS_BAUL].reverse()), plantilla: PLANTILLA, analizar });
    expect(r.fotos.map((f) => f.angulo)).toEqual(TODAS_MENOS_BAUL);
    expect(r.opcionalesFaltantes).toEqual(['baul', 'habitaculo']);
  });

  it('manda a subir los bytes LIMPIOS (sin EXIF) que devuelve el analizador, no los del archivo', () => {
    const r = planearFotos({ archivos: archivos(TODAS_MENOS_BAUL), plantilla: PLANTILLA, analizar });
    expect(r.fotos[0]!.limpio.toString()).toBe('limpio');
  });

  it('falta una obligatoria → se detiene y la nombra (no se crea un servicio a medias)', () => {
    const sin = TODAS_MENOS_BAUL.filter((t) => t !== 'capo');
    expect(() => planearFotos({ archivos: archivos(sin), plantilla: PLANTILLA, analizar })).toThrow(/capo/);
  });

  it('un nombre que no es una toma de la plantilla, o repetido, se rechaza', () => {
    expect(() => planearFotos({ archivos: [...archivos(TODAS_MENOS_BAUL), { nombre: 'techo.jpg', bytes: bytes() }], plantilla: PLANTILLA, analizar })).toThrow(/techo/);
    expect(() => planearFotos({ archivos: [...archivos(TODAS_MENOS_BAUL), { nombre: 'frontal.jpeg', bytes: bytes() }], plantilla: PLANTILLA, analizar })).toThrow(/frontal/);
  });

  it('lo que no es un JPEG válido para el analizador se rechaza con el código del analizador y la toma', () => {
    const malo = (b: Buffer) => (b.length === 99 ? { ok: false as const, codigo: 'NO_JPEG' } : analizar(b));
    const lista = archivos(TODAS_MENOS_BAUL);
    lista[3] = { nombre: lista[3]!.nombre, bytes: bytes(99) };
    expect(() => planearFotos({ archivos: lista, plantilla: PLANTILLA, analizar: malo })).toThrow(/NO_JPEG/);
  });

  it(`pesa a lo sumo ${MAX_BYTES_FOTO} bytes (el límite del bucket) y su lado largo es ≤ ${LADO_LARGO_MAX} px (la regla de HU13)`, () => {
    expect(MAX_BYTES_FOTO).toBe(5 * 1024 * 1024);
    expect(LADO_LARGO_MAX).toBe(1600);
    const pesada = archivos(TODAS_MENOS_BAUL);
    pesada[0] = { nombre: pesada[0]!.nombre, bytes: Buffer.alloc(MAX_BYTES_FOTO + 1) };
    expect(() => planearFotos({ archivos: pesada, plantilla: PLANTILLA, analizar })).toThrow(/tamaño|pesa/i);
    const ancha = (_b: Buffer) => ({ ok: true as const, ancho: 1601, alto: 900, limpio: Buffer.from('x') });
    expect(() => planearFotos({ archivos: archivos(TODAS_MENOS_BAUL), plantilla: PLANTILLA, analizar: ancha })).toThrow(/1600/);
    const alta = (_b: Buffer) => ({ ok: true as const, ancho: 700, alto: 1601, limpio: Buffer.from('x') });
    expect(() => planearFotos({ archivos: archivos(TODAS_MENOS_BAUL), plantilla: PLANTILLA, analizar: alta })).toThrow(/1600/);
    const justa = (_b: Buffer) => ({ ok: true as const, ancho: 1600, alto: 739, limpio: Buffer.from('x') });
    expect(planearFotos({ archivos: archivos(TODAS_MENOS_BAUL), plantilla: PLANTILLA, analizar: justa }).fotos).toHaveLength(11);
  });

  it('una foto girada por EXIF (orientación distinta de «normal») se rechaza, como hace el servidor de HU13 (FOTO_GIRADA)', () => {
    const girada = (_b: Buffer) => ({ ok: true as const, ancho: 1600, alto: 1118, orientacionExif: 6, limpio: Buffer.from('x') });
    expect(() => planearFotos({ archivos: archivos(TODAS_MENOS_BAUL), plantilla: PLANTILLA, analizar: girada })).toThrow(/orientaci/i);
    const normal = (_b: Buffer) => ({ ok: true as const, ancho: 1600, alto: 1118, orientacionExif: 1, limpio: Buffer.from('x') });
    expect(planearFotos({ archivos: archivos(TODAS_MENOS_BAUL), plantilla: PLANTILLA, analizar: normal }).fotos).toHaveLength(11);
  });

  it('el error nunca incluye bytes ni rutas completas', () => {
    try {
      planearFotos({ archivos: [{ nombre: 'techo.jpg', bytes: bytes() }], plantilla: PLANTILLA, analizar });
    } catch (e) {
      expect((e as Error).message).not.toMatch(/[A-Za-z]:\\|\/c\//);
    }
  });
});

describe('correoCoincide: la sesión que se obtiene tiene que ser de la cuenta que se pidió', () => {
  it('compara sin distinguir mayúsculas ni espacios', () => {
    expect(correoCoincide('juan@example.com', ' Juan@Example.com ')).toBe(true);
  });

  it('un correo distinto, vacío o que no es texto no coincide', () => {
    for (const otro of ['otro@example.com', '', null, undefined, 5, 'juan@example.com.evil']) expect(correoCoincide('juan@example.com', otro as never), String(otro)).toBe(false);
    expect(correoCoincide('', '')).toBe(false);
  });
});

describe('crear-servicio-prueba-hu15.mjs respeta las reglas (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'crear-servicio-prueba-hu15.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('por defecto es una corrida en seco: nada se escribe ni se pide un enlace mágico antes de comprobar --confirmo', () => {
    const iSeco = sinComentarios.indexOf('if (!args.confirmo)');
    expect(iSeco).toBeGreaterThan(-1);
    for (const escritura of ['generateLink(', '.insert(', '.update(', '.upload(', '.rpc(', 'await llamarApi(']) {
      expect(sinComentarios.indexOf(escritura), escritura).toBeGreaterThan(iSeco);
    }
  });

  it('los únicos argumentos son la carpeta y --confirmo; las cuentas, la placa y el backend salen SOLO del entorno', () => {
    expect(sinComentarios).toContain("'--confirmo'");
    expect(sinComentarios).not.toMatch(/--(correo|email|cliente|conductor|placa|token|url|llave|password|clave)/i);
    expect(sinComentarios).toContain('leerEntorno(process.env)');
  });

  it('se niega a leer una carpeta dentro del repositorio ANTES de leer nada de ella', () => {
    const iRechazo = sinComentarios.indexOf('rechazarCarpetaDelRepo(');
    const iLectura = sinComentarios.indexOf('readdirSync(');
    expect(iRechazo).toBeGreaterThan(-1);
    expect(iRechazo).toBeLessThan(iLectura);
  });

  it('nunca imprime ni guarda el enlace mágico, los tokens ni las llaves', () => {
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*(token|hashed|action_link|access_token|refresh|SERVICE_ROLE|PUBLISHABLE|password|session)/i);
    expect(sinComentarios).not.toMatch(/writeFile|appendFile|createWriteStream|mkdirSync|copyFile|renameSync/);
    expect(sinComentarios).not.toMatch(/JSON\.stringify\([^)]*(token|session|link)/i);
  });

  it('solo pide UN enlace mágico (el del conductor) y comprueba que la sesión sea de ESE correo antes de usar el token', () => {
    expect(sinComentarios.match(/generateLink\(/g)).toHaveLength(1);
    const iComprobar = sinComentarios.indexOf('correoCoincide(');
    expect(iComprobar).toBeGreaterThan(-1);
    expect(iComprobar).toBeLessThan(sinComentarios.indexOf('const tokenConductor'));
    expect(sinComentarios).toContain('conductorCorreo');
    expect(sinComentarios).not.toMatch(/generateLink\(\{[^}]*clienteCorreo/);
  });

  it('antes de pedir el enlace comprueba que la cuenta EXISTE (un enlace mágico podría crear una cuenta nueva)', () => {
    const iBuscar = sinComentarios.indexOf('await buscarUsuarioPorCorreo(');
    expect(iBuscar).toBeGreaterThan(-1);
    expect(iBuscar).toBeLessThan(sinComentarios.indexOf('generateLink('));
  });

  it('no crea ni modifica cuentas ni vehículos, y no usa contraseñas', () => {
    expect(sinComentarios).not.toMatch(/createUser|updateUserById|deleteUser|signInWithPassword|signUp\(|inviteUserByEmail/);
    expect(sinComentarios).not.toMatch(/from\('vehiculos'\)\s*\.\s*(insert|upsert|update|delete)/);
    expect(sinComentarios).not.toMatch(/from\('(clientes|conductores)'\)\s*\.\s*(insert|upsert|update|delete)/);
  });

  it('no genera el reporte ni llama a la IA: no toca /reporte-inicial ni el detector', () => {
    expect(sinComentarios).not.toMatch(/reporte-inicial|reportes_estado_inicial|reporte_hallazgos|DANOS_|detectar|VISION_|chat\/completions/i);
  });

  it('marca el servicio como de prueba con el prefijo que limpia el SQL, y no crea uno duplicado', () => {
    expect(sinComentarios).toContain('marcaDeServicio(');
    expect(sinComentarios).toContain('PREFIJO_MARCA');
  });

  it('si algo falla después de crear algo, borra SOLO lo que esta corrida creó (archivos y servicio)', () => {
    expect(sinComentarios).toContain('limpiarLoCreado(');
    expect(sinComentarios).toMatch(/catch\s*\([^)]*\)\s*\{[\s\S]*limpiarLoCreado\(/);
  });

  it('el rechazo de una carpeta dentro del repo (ErrorComparativa) sale con su mensaje claro, no como «error inesperado»', () => {
    expect(sinComentarios).toContain("e?.name === 'ErrorComparativa'");
  });

  it('lee backend/.env como los demás scripts y el error inesperado no lleva detalles', () => {
    expect(sinComentarios).toContain("process.loadEnvFile('.env')");
    expect(sinComentarios).toContain('sin detalles para no filtrar datos');
  });
});
