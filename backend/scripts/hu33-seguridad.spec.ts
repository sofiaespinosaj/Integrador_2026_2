import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ErrorSeguridad,
  correoDe,
  crearGuardia,
  esRestoPropio,
  evaluarCuentaDePrueba,
  subDelToken,
} from './hu33-seguridad.mjs';

const CORRIDA = 'ab12cd34';
const ID = '11111111-1111-4111-8111-111111111111';
const usuario = (cambios: Record<string, unknown> = {}) => ({
  id: ID,
  email: correoDe(CORRIDA, 1),
  app_metadata: { role: 'cliente', hu33_prueba: CORRIDA },
  ...cambios,
});
const evaluar = (u: unknown, creadas = new Set([ID]), corrida: unknown = CORRIDA, id: unknown = ID) =>
  evaluarCuentaDePrueba({ id, usuario: u as never, creadas, corrida });

describe('evaluarCuentaDePrueba (RNF-04): solo una cuenta creada por ESTA corrida pasa', () => {
  it('una cuenta creada por la corrida, con prefijo y marca → pasa', () => {
    expect(evaluar(usuario())).toBe(true);
  });

  it('un id que la corrida NO creó se rechaza, aunque tenga correo y marca perfectos', () => {
    expect(() => evaluar(usuario(), new Set())).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set(['otro-id']))).toThrow(/no está entre las cuentas que creó/);
  });

  it('un correo sin el prefijo de la corrida se rechaza (una cuenta real)', () => {
    expect(() => evaluar(usuario({ email: 'sofia@gmail.com' }))).toThrow(/prefijo/);
    expect(() => evaluar(usuario({ email: 'hu33-otra000-1@example.com' }))).toThrow(/prefijo/);
    expect(() => evaluar(usuario({ email: `hu33-${CORRIDA}-1@gmail.com` }))).toThrow(/prefijo/);
    expect(() => evaluar(usuario({ email: undefined }))).toThrow(ErrorSeguridad);
  });

  it('sin la marca hu33_prueba, o con la marca de OTRA corrida, se rechaza', () => {
    expect(() => evaluar(usuario({ app_metadata: { role: 'cliente' } }))).toThrow(/marca/);
    expect(() => evaluar(usuario({ app_metadata: { hu33_prueba: 'otra0000' } }))).toThrow(/marca/);
    expect(() => evaluar(usuario({ app_metadata: undefined }))).toThrow(ErrorSeguridad);
  });

  it('un usuario leído que no corresponde al id, o nulo, se rechaza', () => {
    expect(() => evaluar(usuario({ id: 'otro' }))).toThrow(/no corresponde/);
    expect(() => evaluar(null)).toThrow(ErrorSeguridad);
    expect(() => evaluar(undefined)).toThrow(ErrorSeguridad);
  });

  it('id o corrida vacíos o de otro tipo se rechazan', () => {
    expect(() => evaluar(usuario(), new Set([ID]), CORRIDA, '')).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set([ID]), CORRIDA, 42)).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set([ID]), '')).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set([ID]), null)).toThrow(ErrorSeguridad);
  });
});

describe('esRestoPropio (barrido de corridas anteriores)', () => {
  it('prefijo hu33-, dominio de prueba y marca de CUALQUIER corrida', () => {
    expect(esRestoPropio({ email: 'hu33-zz99-3@example.com', app_metadata: { hu33_prueba: 'zz99' } })).toBe(true);
  });

  it.each([
    ['correo real', { email: 'sofia@gmail.com', app_metadata: { hu33_prueba: 'zz99' } }],
    ['prefijo pero sin marca', { email: 'hu33-zz99-3@example.com', app_metadata: {} }],
    ['marca pero sin prefijo', { email: 'prueba@example.com', app_metadata: { hu33_prueba: 'zz99' } }],
    ['prefijo y marca pero otro dominio', { email: 'hu33-zz99-3@empresa.co', app_metadata: { hu33_prueba: 'zz99' } }],
    ['sin datos', null],
  ])('%s → NO es un resto propio', (_n, u) => {
    expect(esRestoPropio(u as never)).toBe(false);
  });
});

describe('subDelToken', () => {
  const token = (sub: unknown) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
  it('lee el sub y devuelve null con tokens rotos', () => {
    expect(subDelToken(token(ID))).toBe(ID);
    expect(subDelToken('basura')).toBeNull();
    expect(subDelToken(token(123))).toBeNull();
    expect(subDelToken(undefined)).toBeNull();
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

  it('una cuenta que no registró la corrida se rechaza aunque exista y se vea perfecta', async () => {
    const guardia = crearGuardia({ admin: adminCon(usuario()), corrida: CORRIDA });
    await expect(guardia.cuentaDePrueba(ID)).rejects.toBeInstanceOf(ErrorSeguridad);
  });

  it('si no puede leer el usuario, no da el visto bueno (falla cerrado)', async () => {
    const guardia = crearGuardia({ admin: adminCon(null, { message: 'x' }), corrida: CORRIDA });
    guardia.registrar(ID);
    await expect(guardia.cuentaDePrueba(ID)).rejects.toBeInstanceOf(ErrorSeguridad);
  });

  it('el token debe ser el de esa cuenta', async () => {
    const guardia = crearGuardia({ admin: adminCon(usuario()), corrida: CORRIDA });
    guardia.registrar(ID);
    const t = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
    await expect(guardia.tokenDeCuentaDePrueba(ID, t(ID))).resolves.toBe(true);
    await expect(guardia.tokenDeCuentaDePrueba(ID, t('otra-cuenta'))).rejects.toBeInstanceOf(ErrorSeguridad);
  });
});

// El script principal no puede tener un camino que borre algo sin pasar por la guardia: se fija leyendo su código.
describe('probar-flujo-hu33.mjs (contrato de fuente de la regla RNF-04)', () => {
  const codigo = readFileSync(join(__dirname, 'probar-flujo-hu33.mjs'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/.*$/gm, '');

  it('hay UN solo lugar que borra usuarios de Auth con la cuenta de la corrida y UNO para los restos propios', () => {
    expect(codigo.split('auth.admin.deleteUser(').length - 1).toBe(2);
    expect(codigo).toContain('await guardia.cuentaDePrueba(');
    expect(codigo).toContain('esRestoPropio(');
  });

  it('hay UN solo lugar que hace una petición DELETE (http_(DELETE…)); se llama con el token de la cuenta (tras la guardia) o sin sesión (comprobación previa)', () => {
    expect((codigo.match(/http_\('DELETE'/g) ?? []).length).toBe(1);
    expect(codigo.split('llamarEliminar(').length - 1).toBe(2); // la comprobación previa (sin sesión) y la función con guardia
    expect(codigo).toContain('llamarEliminar(undefined)');
    expect(codigo).toContain('llamarEliminar(cuenta.token)');
    expect(codigo).toContain('guardia.tokenDeCuentaDePrueba(cuenta.id, cuenta.token)');
  });

  it('no recibe correos, ids ni tokens de fuera: solo el argumento --didit-simulado y variables conocidas', () => {
    const argumentos = codigo.match(/process\.argv/g) ?? [];
    expect(argumentos.length).toBe(3);
    expect(codigo).toContain("a !== '--didit-simulado' && a !== '--confirmo'");
    const variables = new Set([...codigo.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map((m) => m[1]));
    expect([...variables].sort()).toEqual(['HU33_API_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL']);
  });

  it('nunca busca usuarios por un correo escrito a mano', () => {
    expect(codigo).not.toMatch(/\.eq\(\s*['"]email['"]/);
    expect(codigo).not.toMatch(/getUserByEmail|ilike\(\s*['"]email/);
  });

  it('pide confirmación explícita antes de escribir', () => {
    expect(codigo).toContain("respuesta.trim() !== 'SI'");
    // Sin terminal interactiva solo se escribe con --confirmo (confirmación dada por escrito); sin eso, no hace nada.
    expect(codigo).toContain('!process.stdin.isTTY && !CONFIRMADO');
  });
});
