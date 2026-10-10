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
} from './hu29-seguridad.mjs';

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
    ['otra corrida', 'hu29-otra0000-1@example.com'],
    ['otro dominio', `hu29-${CORRIDA}-1@gmail.com`],
    ['el prefijo de la HU33', `hu33-${CORRIDA}-1@example.com`],
  ])('un correo de %s se rechaza', (_n, email) => {
    expect(() => evaluar(usuario({ email }))).toThrow(/prefijo/);
  });

  it('sin la marca hu29_prueba, o con la de OTRA corrida, se rechaza', () => {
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
  it('prefijo hu29-, dominio de prueba y marca de CUALQUIER corrida', () => {
    expect(esMarcadaPropia({ email: 'hu29-zz99-3@example.com', app_metadata: { [MARCA]: 'zz99' } })).toBe(true);
  });
  it.each([
    ['correo real', { email: 'sofia@gmail.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['prefijo sin marca', { email: 'hu29-zz99-3@example.com', app_metadata: {} }],
    ['marca sin prefijo', { email: 'prueba@example.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['otro dominio', { email: 'hu29-zz99-3@empresa.co', app_metadata: { [MARCA]: 'zz99' } }],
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
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu29.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const funcion = (nombre: string) => new RegExp(`async function ${nombre}[\\s\\S]*?\\n}\\n`).exec(sinComentarios);

  it('solo admite los argumentos conocidos y no recibe correos, ids ni tokens', () => {
    expect(sinComentarios).toContain('Argumento no permitido');
    expect(sinComentarios).toMatch(/const MODOS = \['--e1', '--despues-de-m3', '--conductor', '--manual', '--limpiar', '--prueba-en-seco'\]/);
    expect(sinComentarios).not.toMatch(/process\.argv\[\d\]\s*\.\s*(split|includes)\(['"]@/);
    // La única variable de entorno propia es la URL del backend: ningún correo, id ni token.
    expect(sinComentarios).not.toMatch(/process\.env\.HU29_(?!API_URL)/);
  });

  it('usa el prefijo hu29- y la marca hu29_prueba de hu29-seguridad.mjs (no los de otra HU)', () => {
    expect(sinComentarios).toContain("from './hu29-seguridad.mjs'");
    expect(sinComentarios).not.toMatch(/hu09|hu33/i);
    expect(sinComentarios).toContain('flashwash-hu29-registro.jsonl');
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

  describe('credenciales (--manual)', () => {
    const imprimeClave = (l: string) => /console\.log|nota\(/.test(l) && /\bpassword\b/.test(l);

    it('solo imprime credenciales dentro de escenarioManual y SOLO las del cliente desechable', () => {
      const manual = funcion('escenarioManual');
      expect(manual).not.toBeNull();
      const fueraDeManual = sinComentarios.replace(manual![0], '');
      expect(fueraDeManual.split('\n').filter(imprimeClave)).toEqual([]);
      const dentro = manual![0].split('\n').filter(imprimeClave);
      expect(dentro.length).toBeGreaterThan(0);
      for (const linea of dentro) expect(linea).toContain('C.password');
    });

    it('las del conductor y las del admin no se imprimen nunca, en ninguna forma', () => {
      for (const linea of sinComentarios.split('\n')) {
        if (/console\.log|nota\(/.test(linea)) {
          expect(linea).not.toMatch(/\b(D|A|conductor|admin|cuenta)\.(password|token)\b/);
          expect(linea).not.toMatch(/\.(token|cliente)\b.*\.password|JSON\.stringify\([^)]*(cuenta|D|A)\b[^)]*\)/);
        }
      }
    });

    it('no escribe contraseñas ni tokens en archivos: el registro solo lleva correo e id', () => {
      expect(sinComentarios).not.toMatch(/writeFileSync|createWriteStream|appendFile\(/);
      for (const linea of sinComentarios.split('\n').filter((l) => /\banotar\(/.test(l))) {
        expect(linea).not.toMatch(/password|token/i);
      }
      expect(sinComentarios).toContain('const anotar = (linea) => appendFileSync(RUTA_REGISTRO, linea);');
    });

    it('las contraseñas viven solo en memoria y no se pasan a ningún log de errores', () => {
      expect(sinComentarios).not.toMatch(/console\.(error|warn)\([^)]*password/);
      expect(sinComentarios).not.toMatch(/localStorage|process\.env\.[A-Z_]*PASSWORD/);
    });
  });

  describe('--limpiar', () => {
    it('borra lo sembrado por corridas anteriores: barre huérfanos (prefijo + dominio + marca + registro) y cuenta lo que queda', () => {
      const m = funcion('modoLimpiar');
      expect(m).not.toBeNull();
      expect(m![0]).toContain('barrerHuerfanos(');
      expect(m![0]).toContain('cuentasDesechablesRestantes(');
      expect(m![0]).not.toContain('createUser');
      expect(m![0]).not.toContain('.insert(');
    });

    it('pide la misma confirmación que una corrida real y se ejecuta después de ella', () => {
      expect(sinComentarios).toMatch(/if \(MODO === '--limpiar'\)/);
      const iConfirmar = sinComentarios.indexOf('await confirmar()');
      const iLimpiar = sinComentarios.indexOf('await modoLimpiar()');
      expect(iLimpiar).toBeGreaterThan(iConfirmar);
    });
  });

  describe('parametros_cancelacion (service_role solo tiene SELECT y no se amplía)', () => {
    it('el script NUNCA escribe en parametros_cancelacion: solo la lee', () => {
      let encontradas = 0;
      for (const m of sinComentarios.matchAll(/parametros_cancelacion/g)) {
        encontradas++;
        const alrededor = sinComentarios.slice(Math.max(0, m.index! - 120), m.index! + 220);
        expect(alrededor).not.toMatch(/\.(insert|update|upsert|delete)\(|\.rpc\(|\b(insert into|update|delete from)\b/i);
      }
      expect(encontradas).toBeGreaterThan(0); // la lee en --prueba-en-seco y en las comprobaciones previas
    });

    it('ninguna escritura del script apunta a una tabla de configuración', () => {
      for (const m of sinComentarios.matchAll(/\b(?:admin|rastro)\b[^;\n]*\.from\('([a-z_]+)'\)\s*\.(?:insert|update|upsert|delete)\(/g)) {
        expect(m[1]).not.toMatch(/parametros|configuracion|tarifa/);
      }
      expect(sinComentarios).not.toMatch(/tarifa_desplazamiento\s*[:=]\s*[\d'"]/);
    });
  });

  it('--prueba-en-seco no escribe nada: ni inserta, ni actualiza, ni borra, ni crea cuentas ni toca el registro', () => {
    const seco = funcion('pruebaEnSeco');
    expect(seco).not.toBeNull();
    for (const prohibido of ['.insert(', '.update(', '.delete(', '.upsert(', 'createUser', 'deleteUser', 'anotar(', 'appendFileSync', 'crearCuenta(', 'barrerHuerfanos(']) {
      expect(seco![0]).not.toContain(prohibido);
    }
    // Lee con select(..., limit(0)) y valida variables y las funciones con argumentos que rechazan antes de tocar nada.
    expect(seco![0]).toContain('.limit(0)');
    expect(seco![0]).toContain("rpc('cotizar_cancelacion_servicio'");
    expect(seco![0]).toContain("rpc('cancelar_servicio_cliente'");
    expect(seco![0]).toContain('p_servicio_id: null');
    // Y se ejecuta ANTES de la confirmación y de cualquier escritura.
    expect(sinComentarios.indexOf('if (SECO)')).toBeLessThan(sinComentarios.indexOf('await confirmar()'));
  });

  it('las secciones que se escribirán en T14 y --manual existen como funciones', () => {
    for (const nombre of ['escenarioE1', 'escenarioDespuesDeM3', 'escenarioManual']) expect(funcion(nombre)).not.toBeNull();
  });

  it('la sección por defecto es --e1 y --despues-de-m3 y --manual son modos aparte', () => {
    expect(sinComentarios).toContain("const MODO = modos[0] ?? '--e1';");
  });
});

// T14 · Las secciones del script. Contrato de fuente: lo que cada una DEBE comprobar (el script no se ejecuta en las pruebas).
describe('las secciones de test:hu29 comprueban lo que la HU29 promete (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu29.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const funcion = (nombre: string) => new RegExp(`async function ${nombre}[\\s\\S]*?\\n}\\n`).exec(sinComentarios)?.[0] ?? '';
  const e1 = funcion('escenarioE1');

  it('--e1 prueba el 409 por cambio de ventana con una espera real (el reloj de la base, no el del script)', () => {
    expect(e1).toContain('CANCELACION_CAMBIO');
    expect(e1).toMatch(/pausa\(\s*\d{2}_?\d{3}\s*\)/); // ≥ 10 s
    expect(sinComentarios).toContain('async function calibrarReloj');
    expect(sinComentarios).toMatch(/DESFASE_MS/);
  });

  it('--e1 prueba «ya avanzó», idempotencia, ajeno, rol conductor y la carrera cancelar contra avanzar', () => {
    for (const trozo of ['SERVICIO_YA_AVANZO', 'idempotente', 'ajeno', 'Promise.all']) expect(e1.toLowerCase()).toContain(trozo.toLowerCase());
    expect(e1).toMatch(/403/);
    expect(e1).toMatch(/404/);
  });

  it('--e1 comprueba el registro: cancelado_por, cobro, monto y la fila de historial con rol cliente, actor y motivo con código', () => {
    for (const trozo of ['cancelado_por', 'cobro_desplazamiento', 'monto_cobro_desplazamiento', "rol === 'cliente'", 'cobro:bajo_umbral', 'sin_cobro:sin_conductor', 'sin_cobro:sobre_umbral']) {
      expect(e1).toContain(trozo);
    }
  });

  it('--e1 comprueba que el admin cancela por el motor SIN cobro y que el conductor no cancela', () => {
    expect(e1).toContain("estadoDestino: 'cancelado'");
    expect(e1).toMatch(/rol === 'admin'/);
  });

  it('--e1 comprueba que no se crean filas en pagos y que ni el conductor ni el admin escriben el monto por la API', () => {
    expect(e1).toContain("from('pagos')");
    expect(e1).toContain('el cobro lo fija el sistema');
    expect(e1).toMatch(/\.update\(\{ monto_cobro_desplazamiento/);
  });

  it('--e1 comprueba que las funciones nuevas NO se pueden llamar con un token de usuario', () => {
    expect(e1).toContain("rpc('cancelar_servicio_cliente'");
    expect(e1).toContain("rpc('cotizar_cancelacion_servicio'");
    expect(e1).toContain('42501');
  });

  it('--despues-de-m3 comprueba que la RPC vieja ya no se puede llamar con el token del cliente', () => {
    const m3 = funcion('escenarioDespuesDeM3');
    expect(m3).toContain("rpc('cancelar_servicio'");
    expect(m3).toContain('42501');
    expect(m3).toContain("estadoDestino: 'cancelado'"); // el admin sigue cancelando por el motor
  });

  it('la RPC vieja cancelar_servicio solo se menciona en --despues-de-m3', () => {
    const fuera = sinComentarios.replace(funcion('escenarioDespuesDeM3'), '');
    expect(fuera).not.toMatch(/rpc\('cancelar_servicio'/);
  });

  it('la hora del sembrado usa el reloj de la base (calibrado), no el del script a secas', () => {
    expect(funcion('sembrarServicio')).toContain('DESFASE_MS');
  });

  it('--manual siembra servicios con y sin conductor, a más y a menos del umbral, uno cerca del borde y uno vencido; se limpia solo', () => {
    const manual = funcion('escenarioManual');
    for (const trozo of ['borde', 'vencid', 'sin conductor', 'con conductor']) expect(manual.toLowerCase()).toContain(trozo);
    expect(manual).toContain('rl.question');
    expect(manual).not.toMatch(/D\.password|A\.password/);
  });

  it('ninguna sección escribe en parametros_cancelacion ni cambia tarifa o umbral', () => {
    expect(sinComentarios).not.toMatch(/\.(update|insert|upsert)\([^)]*(tarifa|umbral)/);
    expect(sinComentarios).not.toMatch(/(tarifa|umbral)\w*\s*:\s*[\d.]+\b/);
  });
});

// --conductor: la señal en tiempo real del panel del conductor y el GPS (T22), probadas con tokens reales.
describe('--conductor prueba el panel del conductor con tokens reales (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu29.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const funcion = (nombre: string) => new RegExp(`async function ${nombre}[\\s\\S]*?\\n}\\n`).exec(sinComentarios)?.[0] ?? '';
  const conductor = funcion('escenarioConductor');

  it('es un modo aparte con su función', () => {
    expect(conductor).not.toBe('');
    expect(sinComentarios).toContain("MODO === '--conductor'");
  });

  it('se suscribe como la app: tabla servicios, filtro por conductor_id y el token del conductor', () => {
    expect(sinComentarios).toContain("table: 'servicios'");
    expect(sinComentarios).toContain('conductor_id=eq.');
    expect(conductor).toContain('suscribirServicios(D');
  });

  it('comprueba que llega el evento, que el servicio activo queda en null y que el conductor sigue disponible', () => {
    expect(conductor).toContain('propio.vistos.includes(S)');
    expect(sinComentarios).toContain('/didit/licencia/servicio-activo');
    expect(conductor).toContain('servicioActivoDe(D.token)');
    expect(conductor).toMatch(/servicio === null|servicio == null/);
    expect(conductor).toContain('estado_disponibilidad');
  });

  it('comprueba que un conductor ajeno NO recibe el evento (la RLS aplica en Realtime)', () => {
    expect(conductor).toContain('ajeno.vistos');
  });

  it('comprueba que la posición posterior a la cancelación se guarda SIN servicio y sin error', () => {
    expect(sinComentarios).toContain('/didit/licencia/ubicacion');
    expect(sinComentarios).toContain("from('ubicaciones_conductor')");
    expect(conductor).toContain('registrarPosicion(D.token, S)');
    expect(conductor).toMatch(/servicio_id === null/);
  });

  it('solo anota ids de los eventos: no lee ni imprime su contenido (trae la dirección)', () => {
    const suscribir = funcion('suscribirServicios');
    expect(suscribir).toContain('carga?.new?.id');
    expect(suscribir).not.toMatch(/console\.|direccion/);
  });

  it('cierra sus canales y limpia ubicaciones_conductor solo de los ids de prueba', () => {
    expect(conductor).toContain('removeChannel');
    expect(sinComentarios).toMatch(/borrar\('ubicaciones_conductor', 'conductor_id', c\.conductores/);
    expect(sinComentarios).toMatch(/borrar\('ubicaciones_conductor', 'servicio_id', \[\.\.\.servicios\]/);
  });
});
