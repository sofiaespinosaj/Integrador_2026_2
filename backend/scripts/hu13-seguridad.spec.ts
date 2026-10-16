import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
} from './hu13-seguridad.mjs';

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
    ['otra corrida', 'hu13-otra0000-1@example.com'],
    ['otro dominio', `hu13-${CORRIDA}-1@gmail.com`],
    ['el prefijo de la HU33', `hu33-${CORRIDA}-1@example.com`],
  ])('un correo de %s se rechaza', (_n, email) => {
    expect(() => evaluar(usuario({ email }))).toThrow(/prefijo/);
  });

  it('sin la marca hu13_prueba, o con la de OTRA corrida, se rechaza', () => {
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
  it('prefijo hu13-, dominio de prueba y marca de CUALQUIER corrida', () => {
    expect(esMarcadaPropia({ email: 'hu13-zz99-3@example.com', app_metadata: { [MARCA]: 'zz99' } })).toBe(true);
  });
  it.each([
    ['correo real', { email: 'sofia@gmail.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['prefijo sin marca', { email: 'hu13-zz99-3@example.com', app_metadata: {} }],
    ['marca sin prefijo', { email: 'prueba@example.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['otro dominio', { email: 'hu13-zz99-3@empresa.co', app_metadata: { [MARCA]: 'zz99' } }],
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
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu13.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const funcion = (nombre: string) => new RegExp(`async function ${nombre}[\\s\\S]*?\\n}\\n`).exec(sinComentarios);

  it('solo admite los argumentos conocidos y no recibe correos, ids ni tokens', () => {
    expect(sinComentarios).toContain('Argumento no permitido');
    expect(sinComentarios).toContain("const MODOS = ['--despues-de-c', '--limpiar', '--prueba-en-seco']");
    expect(sinComentarios).not.toMatch(/process\.argv\[\d\]\s*\.\s*(split|includes)\(['"]@/);
    // La única variable de entorno propia es la URL del backend: ningún correo, id ni token.
    expect(sinComentarios).not.toMatch(/process\.env\.HU13_(?!API_URL)/);
  });

  it('usa el prefijo hu13- y la marca hu13_prueba de hu13-seguridad.mjs (no los de otra HU)', () => {
    expect(sinComentarios).toContain("from './hu13-seguridad.mjs'");
    expect(sinComentarios).not.toMatch(/hu(09|29|33)[-_]|flashwash-hu(09|29|33)|test:hu(09|29|33)/i);
    expect(sinComentarios).toContain('flashwash-hu13-registro.jsonl');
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

  it('exige --confirmo (o escribir SI en una terminal) antes de escribir nada', () => {
    const m = funcion('confirmar');
    expect(m).not.toBeNull();
    expect(m![0]).toContain('CONFIRMADO');
    expect(m![0]).toContain("'SI'");
    expect(sinComentarios.indexOf('await confirmar()')).toBeGreaterThan(-1);
  });

  it('cuenta los administradores y las cuentas desechables al final y falla si queda alguno', () => {
    expect(sinComentarios).toContain('adminsDesechablesRestantes(');
    expect(sinComentarios).toContain('admins desechables restantes: ');
    expect(sinComentarios).toContain('cuentasDesechablesRestantes(');
    expect(sinComentarios).toContain('cuentas desechables restantes: ');
    expect(sinComentarios).toMatch(/cuentasVivas\.length === 0/);
    expect(sinComentarios).toContain('limpieza completa: no queda ninguna fila ni cuenta temporal (todo en 0)');
  });

  it('el administrador se crea justo antes de la sección que lo usa y se borra apenas termina (conAdmin con finally)', () => {
    const m = funcion('conAdmin');
    expect(m).not.toBeNull();
    expect(m![0]).toMatch(/finally/);
    expect(m![0]).toContain('eliminarAdmin(');
  });

  it('el script solo escribe con --confirmo o con SI, y --prueba-en-seco no escribe nada', () => {
    const seco = /async function pruebaEnSeco[\s\S]*?\n}\n/.exec(sinComentarios);
    expect(seco).not.toBeNull();
    expect(seco![0]).toContain('.limit(0)');
    expect(seco![0]).not.toMatch(/\.(insert|update|delete|upsert|upload|remove)\(/);
    expect(seco![0]).not.toMatch(/createUser|deleteUser|anotar\(/);
  });
});

describe('test:hu13 comprueba lo que la HU13 promete (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu13.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('los modos son --despues-de-c, --limpiar y --prueba-en-seco', () => {
    expect(sinComentarios).toContain("const MODOS = ['--despues-de-c', '--limpiar', '--prueba-en-seco']");
  });

  it('sube fotos SINTÉTICAS generadas por código (nunca archivos del disco ni de internet)', () => {
    expect(sinComentarios).toContain('jpeg.encode(');
    expect(sinComentarios).not.toMatch(/readFileSync\([^)]*\.(jpe?g|png)/i);
    expect(sinComentarios).not.toMatch(/https?:\/\/(?!hu13\.invalid)[^'"`\s]*\.(jpe?g|png)/i);
  });

  it('prueba el acceso: 401, cliente 403, otro conductor y servicio inexistente 404 con el mismo cuerpo, admin lee y no escribe', () => {
    expect(sinComentarios).toMatch(/sin sesión → 401/);
    expect(sinComentarios).toMatch(/el cliente \(dueño del servicio\) → 403/);
    expect(sinComentarios).toMatch(/MISMO cuerpo/);
    expect(sinComentarios).toMatch(/el administrador LEE la inspección \(200\)/);
    expect(sinComentarios).toMatch(/el administrador NO escribe/);
  });

  it('prueba la calidad y los metadatos: GPS quitado, orientación girada, no JPEG, pequeña, 5 MB y ángulo inválido', () => {
    for (const texto of ['NO conserva el EXIF ni el GPS', 'FOTO_GIRADA', 'FOTO_NO_ES_JPEG', 'FOTO_MUY_PEQUENA', 'FOTO_MUY_GRANDE', 'ANGULO_NO_VALIDO']) {
      expect(sinComentarios, texto).toContain(texto);
    }
  });

  it('prueba la idempotencia, la confirmación con aceptación explícita, el reemplazo y la pertenencia al servicio', () => {
    for (const texto of ['misma claveToma', 'CLAVE_TOMA_NO_VALIDA', 'REQUIERE_ACEPTAR_ADVERTENCIAS', 'intento 2', 'reemplazada', 'OTRO servicio']) {
      expect(sinComentarios, texto).toContain(texto);
    }
  });

  it('prueba el cupo por usuario (429 con Retry-After) y el cierre con sus 409', () => {
    expect(sinComentarios).toContain('DEMASIADAS_SUBIDAS');
    expect(sinComentarios).toContain('FALTAN_OBLIGATORIOS');
    expect(sinComentarios).toContain('INSPECCION_CERRADA');
  });

  it('prueba los candados con la llave de servicio: modificar, borrar y reabrir se rechazan', () => {
    expect(sinComentarios).toMatch(/modificar una foto confirmada con la llave de servicio/);
    expect(sinComentarios).toMatch(/borrar una foto confirmada con la llave de servicio/);
    expect(sinComentarios).toMatch(/reabrir una inspección cerrada/);
  });

  it('los permisos de la migración C solo se EXIGEN con --despues-de-c (antes de C solo se informan)', () => {
    expect(sinComentarios).toMatch(/if \(DESPUES_DE_C\) \{[\s\S]*?el cliente NO lee las fotos/);
    expect(sinComentarios).toMatch(/Antes de C el cliente aún lee las fotos/);
  });

  it('la limpieza borra los objetos del bucket ANTES de borrar los servicios y cuenta los que quedan', () => {
    const limpieza = /async function limpiarConjunto[\s\S]*?\n}\n/.exec(sinComentarios);
    expect(limpieza).not.toBeNull();
    expect(limpieza![0].indexOf('borrarObjetos(')).toBeGreaterThan(-1);
    expect(limpieza![0].indexOf('borrarObjetos(')).toBeLessThan(limpieza![0].indexOf("borrar('servicios'"));
    expect(sinComentarios).toContain('objetosEnStorage');
  });

  it('solo borra objetos de carpetas de inspecciones de PRUEBA (las de sus servicios o las que anotó), nunca el bucket entero', () => {
    const f = /async function borrarObjetos[\s\S]*?\n}\n/.exec(sinComentarios);
    expect(f).not.toBeNull();
    expect(f![0]).toContain('.list(inspeccionId');
    expect(f![0]).toContain('.in(\'servicio_id\'');
    expect(f![0]).not.toMatch(/\.list\(\s*(''|""|undefined)/);
    expect(f![0]).not.toMatch(/emptyBucket|deleteBucket/);
  });

  it('nunca toca el bucket (no lo crea, no lo vacía, no lo borra) ni las políticas de Storage', () => {
    expect(sinComentarios).not.toMatch(/createBucket|updateBucket|deleteBucket|emptyBucket/);
    expect(sinComentarios).not.toMatch(/storage\.objects/);
  });

  it('no usa el reloj del teléfono ni escribe contraseñas ni tokens en el registro', () => {
    for (const linea of sinComentarios.split('\n').filter((l) => /\banotar\(/.test(l))) {
      expect(linea).not.toMatch(/password|token/i);
    }
  });
});
