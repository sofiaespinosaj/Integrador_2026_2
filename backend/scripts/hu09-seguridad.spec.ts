import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MATRIZ, formaCanonicaMatriz } from '../src/servicios/domain/matriz-transiciones.js';
import {
  ErrorSeguridad,
  MARCA,
  adminsDesechablesRestantes,
  contrasenaAleatoria,
  correoDe,
  cuentasDesechablesRestantes,
  crearGuardia,
  crearRegistro,
  esMarcadaPropia,
  evaluarCuentaDePrueba,
  evaluarHuerfano,
  lineaId,
  lineaIntencion,
  lineaLimpia,
  subDelToken,
} from './hu09-seguridad.mjs';

const CORRIDA = 'ab12cd34';
const ID = '11111111-1111-4111-8111-111111111111';
const usuario = (cambios: Record<string, unknown> = {}) => ({
  id: ID,
  email: correoDe(CORRIDA, 1),
  app_metadata: { role: 'admin', [MARCA]: CORRIDA },
  ...cambios,
});
const evaluar = (u: unknown, creadas = new Set([ID]), corrida: unknown = CORRIDA, id: unknown = ID) =>
  evaluarCuentaDePrueba({ id, usuario: u as never, creadas, corrida });

describe('evaluarCuentaDePrueba: solo una cuenta creada por ESTA corrida pasa', () => {
  it('una cuenta de la corrida, con prefijo y marca → pasa', () => {
    expect(evaluar(usuario())).toBe(true);
  });

  it('un id que la corrida NO creó se rechaza, aunque tenga correo y marca perfectos', () => {
    expect(() => evaluar(usuario(), new Set())).toThrow(/no está entre las cuentas que creó/);
  });

  it.each([
    ['una cuenta real', 'sofia@gmail.com'],
    ['otra corrida', 'hu09-otra0000-1@example.com'],
    ['otro dominio', `hu09-${CORRIDA}-1@gmail.com`],
    ['el prefijo de la HU33', `hu33-${CORRIDA}-1@example.com`],
  ])('un correo de %s se rechaza', (_n, email) => {
    expect(() => evaluar(usuario({ email }))).toThrow(/prefijo/);
  });

  it('sin la marca hu09_prueba, o con la de OTRA corrida, se rechaza', () => {
    expect(() => evaluar(usuario({ app_metadata: { role: 'admin' } }))).toThrow(/marca/);
    expect(() => evaluar(usuario({ app_metadata: { [MARCA]: 'otra0000' } }))).toThrow(/marca/);
    expect(() => evaluar(usuario({ app_metadata: { hu33_prueba: CORRIDA } }))).toThrow(/marca/);
  });

  it('un usuario que no corresponde al id, o nulo, y ids/corridas vacíos se rechazan', () => {
    expect(() => evaluar(usuario({ id: 'otro' }))).toThrow(/no corresponde/);
    expect(() => evaluar(null)).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set([ID]), CORRIDA, '')).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set([ID]), '')).toThrow(ErrorSeguridad);
  });
});

describe('esMarcadaPropia', () => {
  it('prefijo hu09-, dominio de prueba y marca de CUALQUIER corrida', () => {
    expect(esMarcadaPropia({ email: 'hu09-zz99-3@example.com', app_metadata: { [MARCA]: 'zz99' } })).toBe(true);
  });
  it.each([
    ['correo real', { email: 'sofia@gmail.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['prefijo sin marca', { email: 'hu09-zz99-3@example.com', app_metadata: {} }],
    ['marca sin prefijo', { email: 'prueba@example.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['otro dominio', { email: 'hu09-zz99-3@empresa.co', app_metadata: { [MARCA]: 'zz99' } }],
    ['sin datos', null],
  ])('%s → NO', (_n, u) => {
    expect(esMarcadaPropia(u as never)).toBe(false);
  });
});

describe('registro persistente y huérfanos de una corrida que murió sin pasar por el finally', () => {
  const EMAIL = correoDe('zz99', 2);
  const texto = (...lineas: string[]) => lineas.join('');

  it('lee la intención, el id y la limpieza, e ignora líneas rotas', () => {
    const r = crearRegistro(texto(lineaIntencion('zz99', EMAIL), 'esto no es json\n', lineaId(EMAIL, ID), '{"t":"id"}\n'));
    expect(r.contiene(EMAIL)).toBe(true);
    expect(r.idDe(EMAIL)).toBe(ID);
    expect(r.corridaDe(EMAIL)).toBe('zz99');
    expect(r.pendientes()).toHaveLength(1);
    const limpia = crearRegistro(texto(lineaIntencion('zz99', EMAIL), lineaLimpia(EMAIL)));
    expect(limpia.pendientes()).toEqual([]);
    expect(limpia.total()).toBe(1);
  });

  it('un id sin intención previa no crea una entrada (no se puede "inventar" una cuenta en el registro)', () => {
    expect(crearRegistro(lineaId(EMAIL, ID)).contiene(EMAIL)).toBe(false);
  });

  const huerfano = (cambios: Record<string, unknown> = {}) => ({
    id: ID,
    email: EMAIL,
    app_metadata: { role: 'admin', [MARCA]: 'zz99' },
    ...cambios,
  });
  const registro = (...l: string[]) => crearRegistro(texto(...l));

  it('marcado + en el registro (con o sin id anotado) → se puede borrar', () => {
    expect(evaluarHuerfano({ usuario: huerfano(), registro: registro(lineaIntencion('zz99', EMAIL)) })).toBe(true);
    expect(evaluarHuerfano({ usuario: huerfano(), registro: registro(lineaIntencion('zz99', EMAIL), lineaId(EMAIL, ID)) })).toBe(true);
  });

  it('marcado pero que NO figura en el registro → NO se toca (podría ser de otra persona)', () => {
    expect(() => evaluarHuerfano({ usuario: huerfano(), registro: registro() })).toThrow(/no figura en el registro/);
  });

  it('en el registro pero sin la marca, o con un correo real, → NO se toca', () => {
    const r = registro(lineaIntencion('zz99', 'sofia@gmail.com'), lineaIntencion('zz99', EMAIL));
    expect(() => evaluarHuerfano({ usuario: huerfano({ app_metadata: { role: 'admin' } }), registro: r })).toThrow(ErrorSeguridad);
    expect(() => evaluarHuerfano({ usuario: huerfano({ email: 'sofia@gmail.com' }), registro: r })).toThrow(ErrorSeguridad);
  });

  it('si el registro conoce un id distinto, o la marca es de otra corrida, → NO se toca', () => {
    const r = registro(lineaIntencion('zz99', EMAIL), lineaId(EMAIL, '99999999-9999-4999-8999-999999999999'));
    expect(() => evaluarHuerfano({ usuario: huerfano(), registro: r })).toThrow(/no coincide/);
    expect(() =>
      evaluarHuerfano({ usuario: huerfano({ app_metadata: { [MARCA]: 'otra' } }), registro: registro(lineaIntencion('zz99', EMAIL)) }),
    ).toThrow(/marca no es la de la corrida/);
  });

  it('usuario nulo o sin id → NO se toca', () => {
    expect(() => evaluarHuerfano({ usuario: null, registro: registro(lineaIntencion('zz99', EMAIL)) })).toThrow(ErrorSeguridad);
    expect(() => evaluarHuerfano({ usuario: huerfano({ id: '' }), registro: registro(lineaIntencion('zz99', EMAIL)) })).toThrow(ErrorSeguridad);
  });
});

describe('subDelToken y contraseñas', () => {
  const token = (sub: unknown) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
  it('lee el sub y devuelve null con tokens rotos', () => {
    expect(subDelToken(token(ID))).toBe(ID);
    expect(subDelToken('basura')).toBeNull();
    expect(subDelToken(token(123))).toBeNull();
  });
  it('las contraseñas son aleatorias, largas y distintas cada vez', () => {
    const a = contrasenaAleatoria();
    const b = contrasenaAleatoria();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(20);
    expect(a).not.toMatch(/Lavado2026/);
  });
});

describe('crearGuardia', () => {
  const adminCon = (user: unknown, error: unknown = null) =>
    ({ auth: { admin: { getUserById: vi.fn(async () => ({ data: { user }, error })) } } }) as never;

  it('relee el usuario en Auth antes de dar el visto bueno', async () => {
    const guardia = crearGuardia({ admin: adminCon(usuario()), corrida: CORRIDA });
    guardia.registrar(ID);
    await expect(guardia.cuentaDePrueba(ID)).resolves.toMatchObject({ id: ID });
  });

  it('una cuenta que no registró la corrida se rechaza aunque se vea perfecta', async () => {
    const guardia = crearGuardia({ admin: adminCon(usuario()), corrida: CORRIDA });
    await expect(guardia.cuentaDePrueba(ID)).rejects.toBeInstanceOf(ErrorSeguridad);
  });

  it('el token debe ser el de la cuenta de prueba', async () => {
    const guardia = crearGuardia({ admin: adminCon(usuario()), corrida: CORRIDA });
    guardia.registrar(ID);
    const token = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
    await expect(guardia.tokenDeCuentaDePrueba(ID, token(ID))).resolves.toBe(true);
    await expect(guardia.tokenDeCuentaDePrueba(ID, token('otro'))).rejects.toThrow(/token no pertenece/);
  });
});

describe('adminsDesechablesRestantes: cuenta los administradores con la marca', () => {
  const ADMIN_PRUEBA = '22222222-2222-4222-8222-222222222222';
  const ADMIN_REAL = '33333333-3333-4333-8333-333333333333';
  const usuarios: Record<string, unknown> = {
    [ADMIN_PRUEBA]: { id: ADMIN_PRUEBA, email: correoDe('zz99', 4), app_metadata: { [MARCA]: 'zz99' } },
    [ADMIN_REAL]: { id: ADMIN_REAL, email: 'jefe@empresa.co', app_metadata: { role: 'admin' } },
  };
  const adminCon = (filas: Array<{ user_id: string }>, error: unknown = null) =>
    ({
      from: () => ({ select: async () => ({ data: filas, error }) }),
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: usuarios[id] ?? null } }) } },
    }) as never;

  it('cuenta solo los que llevan la marca; un administrador real NO cuenta', async () => {
    const vivos = await adminsDesechablesRestantes({ admin: adminCon([{ user_id: ADMIN_PRUEBA }, { user_id: ADMIN_REAL }]) });
    expect(vivos).toEqual([ADMIN_PRUEBA]);
  });

  it('sin filas o con filas solo reales → vacío', async () => {
    expect(await adminsDesechablesRestantes({ admin: adminCon([]) })).toEqual([]);
    expect(await adminsDesechablesRestantes({ admin: adminCon([{ user_id: ADMIN_REAL }]) })).toEqual([]);
  });

  it('si no puede leer administradores, falla en vez de decir «cero»', async () => {
    await expect(adminsDesechablesRestantes({ admin: adminCon([], { code: '42501' }) })).rejects.toThrow(ErrorSeguridad);
  });
});

describe('cuentasDesechablesRestantes: busca en Auth por prefijo + marca, no por el registro', () => {
  const marcada = (n: number) => ({ id: `id-${n}`, email: correoDe('zz99', n), app_metadata: { [MARCA]: 'zz99' } });
  const real = { id: 'real', email: 'jefe@empresa.co', app_metadata: { role: 'admin' } };
  const soloMarca = { id: 'solo-marca', email: 'otra@example.com', app_metadata: { [MARCA]: 'zz99' } };
  const soloPrefijo = { id: 'solo-prefijo', email: correoDe('zz99', 8), app_metadata: {} };
  const adminCon = (paginas: unknown[][], error: unknown = null) =>
    ({ auth: { admin: { listUsers: vi.fn(async ({ page }: { page: number }) => ({ data: { users: paginas[page - 1] ?? [] }, error })) } } }) as never;

  it('cuenta solo las que tienen prefijo, dominio y marca a la vez', async () => {
    const vivas = await cuentasDesechablesRestantes({ admin: adminCon([[marcada(1), real, soloMarca, soloPrefijo, marcada(2)]]) });
    expect(vivas.map((v: { id: string }) => v.id)).toEqual(['id-1', 'id-2']);
  });

  it('recorre todas las páginas', async () => {
    const llena = Array.from({ length: 200 }, (_, i) => (i === 0 ? marcada(1) : real));
    const vivas = await cuentasDesechablesRestantes({ admin: adminCon([llena, [marcada(2)]]) });
    expect(vivas).toHaveLength(2);
  });

  it('sin cuentas devuelve vacío; si no puede listar, falla en vez de decir «cero»', async () => {
    expect(await cuentasDesechablesRestantes({ admin: adminCon([[]]) })).toEqual([]);
    await expect(cuentasDesechablesRestantes({ admin: adminCon([[]], { code: 'x' }) })).rejects.toThrow(ErrorSeguridad);
  });
});

describe('el script principal respeta las reglas de seguridad (contrato de fuente)', () => {
  // Con core.autocrlf=true (Windows) el script llega con CRLF y las expresiones de abajo buscan «\n}\n».
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu09.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('solo admite los argumentos conocidos y no recibe correos, ids ni tokens', () => {
    expect(sinComentarios).toContain('Argumento no permitido');
    expect(sinComentarios).not.toMatch(/process\.argv\[\d\]\s*\.\s*(split|includes)\(['"]@/);
  });

  it('las contraseñas salen de contrasenaAleatoria() y no hay ninguna contraseña fija', () => {
    expect(sinComentarios).toContain('contrasenaAleatoria()');
    expect(sinComentarios).not.toMatch(/password:\s*['"][^'"]{3,}['"]/);
    expect(sinComentarios).not.toMatch(/PASSWORD\s*=\s*['"]/);
  });

  it('anota la intención en el registro ANTES de crear la cuenta y exige las tres condiciones para los huérfanos', () => {
    const iIntencion = sinComentarios.indexOf('lineaIntencion(');
    const iCrear = sinComentarios.indexOf('auth.admin.createUser(');
    expect(iIntencion).toBeGreaterThan(-1);
    expect(iCrear).toBeGreaterThan(iIntencion);
    expect(sinComentarios).toContain('evaluarHuerfano(');
  });

  it('cuenta los administradores desechables al final y falla si queda alguno', () => {
    expect(sinComentarios).toContain('adminsDesechablesRestantes(');
    expect(sinComentarios).toContain('admins desechables restantes: ');
  });

  it('el administrador se crea justo antes de la sección que lo usa y se borra apenas termina (conAdmin con finally)', () => {
    const m = /async function conAdmin[\s\S]*?\n}\n/.exec(sinComentarios);
    expect(m).not.toBeNull();
    expect(m![0]).toMatch(/finally/);
    expect(m![0]).toContain('eliminarAdmin(');
  });

  it('solo imprime credenciales en el modo --manual y solo las del cliente', () => {
    const manual = /async function escenarioManual[\s\S]*?\n}\n/.exec(sinComentarios);
    expect(manual).not.toBeNull();
    const imprimeClave = (l: string) => /console\.log|nota\(/.test(l) && /\bpassword\b/.test(l);
    const fueraDeManual = sinComentarios.replace(manual![0], '');
    expect(fueraDeManual.split('\n').filter(imprimeClave)).toEqual([]);
    for (const linea of manual![0].split('\n').filter(imprimeClave)) expect(linea).toContain('C.password');
  });

  it('el conteo final busca directamente en Auth y falla si queda alguna cuenta', () => {
    expect(sinComentarios).toContain('cuentasDesechablesRestantes(');
    expect(sinComentarios).toContain('cuentas desechables restantes: ');
    expect(sinComentarios).toMatch(/cuentasVivas\.length === 0/);
  });

  it('--prueba-en-seco no escribe nada: ni inserta, ni actualiza, ni borra, ni crea cuentas ni toca el registro', () => {
    const seco = /async function pruebaEnSeco[\s\S]*?\n}\n/.exec(sinComentarios);
    expect(seco).not.toBeNull();
    for (const prohibido of ['.insert(', '.update(', '.delete(', '.upsert(', 'createUser', 'deleteUser', 'anotar(', 'appendFileSync', 'crearCuenta(', 'barrerHuerfanos(']) {
      expect(seco![0]).not.toContain(prohibido);
    }
    // Lee con select(..., limit(0)) y valida variables y la función con un rol inválido.
    expect(seco![0]).toContain('.limit(0)');
    expect(seco![0]).toContain("p_rol: 'prueba-en-seco'");
    // Y se ejecuta ANTES de la confirmación y de cualquier escritura.
    expect(sinComentarios.indexOf('if (SECO)')).toBeLessThan(sinComentarios.indexOf('await confirmar()'));
  });

  it('el hash de la matriz que usa el script es el de la matriz del dominio', () => {
    const hash = createHash('md5').update(formaCanonicaMatriz()).digest('hex');
    expect(codigo).toContain(`const HASH_MATRIZ = '${hash}'`);
    expect(codigo).toContain(`const TOTAL_MATRIZ = ${MATRIZ.length}`);
  });
});

describe('test:hu09 con el candado de la HU15 hacia «en_camino_lavadero» (contrato de fuente)', () => {
  const leer = (nombre: string) => readFileSync(join(import.meta.dirname, nombre), 'utf8').replace(/\r\n/g, '\n');
  const quitarComentarios = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const sinComentarios = quitarComentarios(leer('probar-flujo-hu09.mjs'));
  const funcion = (nombre: string) => new RegExp(`async function ${nombre}[\\s\\S]*?\\n}\\n`).exec(sinComentarios);

  it('detecta el candado por su COMPORTAMIENTO, con un servicio inexistente (no cambia nada), y aborta si no lo entiende', () => {
    const f = funcion('detectarCandadoHu15');
    expect(f).not.toBeNull();
    expect(f![0]).toContain('randomUUID()');
    expect(f![0]).toContain("'ES424'");
    expect(f![0]).toContain("'ES404'");
    expect(f![0]).toContain('throw new Abortar(');
    expect(f![0]).not.toMatch(/\.(insert|update|delete|upsert)\(/);
    expect(sinComentarios).not.toMatch(/process\.env\.HU15/);
    expect(sinComentarios).toContain('await detectarCandadoHu15(equipo)');
  });

  it('el E1 comprueba las dos capas SIN reporte y deja el reporte aceptado ANTES de avanzar a «en_camino_lavadero»', () => {
    const iCandado = sinComentarios.indexOf("if (destino === 'en_camino_lavadero' && CANDADO.exigeReporte) await candadoDelReporte(");
    const iAvance = sinComentarios.indexOf('r = await transicion(D.token, S, { estadoEsperado: anterior, estadoDestino: destino })');
    expect(iCandado).toBeGreaterThan(-1);
    expect(iCandado).toBeLessThan(iAvance);
    const f = funcion('candadoDelReporte')![0];
    expect(f).toContain('capa 1: sin reporte aceptado el conductor NO pasa a «en_camino_lavadero»: 409 con el mensaje del candado y sin cambios');
    expect(f).toContain('capa 2: la base (migración C) responde ES424 con la pista «reporte_no_aceptado» y no cambia nada');
    expect(f).toContain('dejarReporteAceptado(');
    // Primero las comprobaciones negativas, después el reporte aceptado.
    expect(f.indexOf('capa 1')).toBeLessThan(f.indexOf('dejarReporteAceptado('));
    expect(f.indexOf('capa 2')).toBeLessThan(f.indexOf('dejarReporteAceptado('));
  });

  it('una capa que no está activa se OMITE (saltada), no falla', () => {
    const f = funcion('candadoDelReporte')![0];
    expect(f).toContain("saltada('E1 · HU15 · capa 1 (backend)'");
    expect(f).toContain("saltada('E1 · HU15 · capa 2 (migración C)'");
  });

  it('la limpieza borra los objetos del bucket ANTES de los servicios y termina en 0 (reportes, inspecciones y objetos)', () => {
    const limpieza = funcion('limpiarConjunto')![0];
    expect(limpieza.indexOf('borrarObjetosDeInspecciones(')).toBeGreaterThan(-1);
    expect(limpieza.indexOf('borrarObjetosDeInspecciones(')).toBeLessThan(limpieza.indexOf("borrar('servicios'"));
    expect(sinComentarios).toContain("reportes: await cuenta('reportes_estado_inicial', 'servicio_id'");
    expect(sinComentarios).toContain("inspecciones: await cuenta('inspecciones', 'servicio_id'");
    expect(sinComentarios).toContain('objetosEnStorage: await contarObjetos(');
    expect(sinComentarios).toContain('inspecciones: rastro.inspecciones');
  });

  it('el módulo compartido no crea ni borra cuentas, no toca el bucket (solo sus objetos de prueba) y no usa fotos reales', () => {
    const modulo = quitarComentarios(leer('hu15-reporte-aceptado.mjs'));
    expect(modulo).not.toMatch(/createUser|deleteUser|createBucket|updateBucket|deleteBucket|emptyBucket|storage\.objects/);
    expect(modulo).not.toMatch(/\.list\(\s*(''|""|undefined)/);
    expect(modulo).not.toMatch(/readFileSync|https?:\/\//);
    expect(modulo).toContain('jpeg.encode(');
  });
});
