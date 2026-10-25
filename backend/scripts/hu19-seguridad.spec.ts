import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BASE_ESPERADA,
  ErrorSeguridad,
  MARCA,
  PREFIJO,
  adminsDesechablesRestantes,
  contrasenaAleatoria,
  correoDe,
  crearGuardia,
  crearRegistro,
  cuentasDesechablesRestantes,
  esMarcadaPropia,
  evaluarArgumentos,
  evaluarBase,
  evaluarCuentaDePrueba,
  evaluarEntornoIa,
  evaluarHuerfano,
  lineaId,
  lineaIntencion,
  lineaLimpia,
  subDelToken,
} from './hu19-seguridad.mjs';

// HU19 · T36 (versión reducida) · reglas de seguridad de test:hu19, escritas ANTES del script. El script solo conoce las cuentas que él crea,
// se niega a correr sin --confirmo, contra una base distinta de la esperada o con cuentas que no sean desechables.
const CORRIDA = 'ab12cd34';
const ID = '11111111-1111-4111-8111-111111111111';
const usuario = (cambios: Record<string, unknown> = {}) => ({
  id: ID,
  email: correoDe(CORRIDA, 1),
  app_metadata: { role: 'conductor', [MARCA]: CORRIDA },
  ...cambios,
});
const evaluar = (u: unknown, creadas = new Set([ID]), corrida: unknown = CORRIDA, id: unknown = ID) =>
  evaluarCuentaDePrueba({ id, usuario: u as never, creadas, corrida });

describe('nombres propios de HU19', () => {
  it('prefijo hu19-, marca hu19_prueba y correo de dominio de prueba', () => {
    expect(PREFIJO).toBe('hu19-');
    expect(MARCA).toBe('hu19_prueba');
    expect(correoDe(CORRIDA, 2)).toBe(`hu19-${CORRIDA}-2@example.com`);
  });
});

describe('evaluarBase: se niega contra una base distinta de la esperada', () => {
  it('la base esperada pasa', () => {
    expect(evaluarBase(`https://${BASE_ESPERADA}`)).toBe(true);
    expect(evaluarBase(`https://${BASE_ESPERADA}/`)).toBe(true);
  });

  it.each([
    ['otra base de Supabase', 'https://otraotraotraotra.supabase.co'],
    ['un parecido', `https://x${BASE_ESPERADA}`],
    ['la base esperada como subdominio de otra', `https://${BASE_ESPERADA}.evil.com`],
    ['http en vez de https', `http://${BASE_ESPERADA}`],
    ['una URL rota', 'esto-no-es-una-url'],
    ['vacía', ''],
    ['sin definir', undefined],
  ])('%s se rechaza', (_n, url) => {
    expect(() => evaluarBase(url as never)).toThrow(ErrorSeguridad);
  });
});

describe('evaluarArgumentos: sin --confirmo no se corre nada que escriba', () => {
  it('en seco no pide confirmar y no escribe', () => {
    expect(evaluarArgumentos(['--prueba-en-seco'])).toEqual({ modo: '--prueba-en-seco', confirmado: false, conEliminacion: false, seco: true });
    expect(evaluarArgumentos(['--prueba-en-seco', '--con-eliminacion'])).toMatchObject({ seco: true, conEliminacion: true, confirmado: false });
  });

  it('el flujo completo y --limpiar SE NIEGAN sin --confirmo (no hay confirmación interactiva)', () => {
    expect(() => evaluarArgumentos([])).toThrow(/se niega sin --confirmo/);
    expect(() => evaluarArgumentos(['--limpiar'])).toThrow(/se niega sin --confirmo/);
    expect(() => evaluarArgumentos(['--con-eliminacion'])).toThrow(/se niega sin --confirmo/);
  });

  it('con --confirmo corre el flujo completo, con o sin eliminación, o la limpieza', () => {
    expect(evaluarArgumentos(['--confirmo'])).toEqual({ modo: '--completo', confirmado: true, conEliminacion: false, seco: false });
    expect(evaluarArgumentos(['--confirmo', '--con-eliminacion'])).toMatchObject({ conEliminacion: true });
    expect(evaluarArgumentos(['--limpiar', '--confirmo'])).toMatchObject({ modo: '--limpiar', confirmado: true });
  });

  it.each([
    ['un correo', ['persona.real@gmail.com']],
    ['un id', ['--id=1111']],
    ['un token', ['--token', 'abc']],
    ['la bandera de otra HU', ['--despues-de-c']],
  ])('%s se rechaza: el script no recibe correos, ids ni tokens', (_n, argv) => {
    expect(() => evaluarArgumentos(argv)).toThrow(/argumento no permitido/);
  });

  it('dos modos, o --limpiar con --con-eliminacion, se rechazan', () => {
    expect(() => evaluarArgumentos(['--limpiar', '--prueba-en-seco', '--confirmo'])).toThrow(/UN modo/);
    expect(() => evaluarArgumentos(['--limpiar', '--con-eliminacion', '--confirmo'])).toThrow(/no se combina/);
  });
});

describe('evaluarCuentaDePrueba: solo una cuenta creada por ESTA corrida pasa', () => {
  it('una cuenta de la corrida, con prefijo y marca → pasa', () => {
    expect(evaluar(usuario())).toBe(true);
  });

  it('un id que la corrida NO creó se rechaza, aunque se vea perfecto', () => {
    expect(() => evaluar(usuario(), new Set())).toThrow(/no está entre las cuentas que creó/);
  });

  it.each([
    ['una cuenta real', 'persona.real@gmail.com'],
    ['otra corrida', 'hu19-otra0000-1@example.com'],
    ['otro dominio', `hu19-${CORRIDA}-1@gmail.com`],
    ['el prefijo de HU15', `hu15-${CORRIDA}-1@example.com`],
  ])('un correo de %s se rechaza (cuenta NO desechable)', (_n, email) => {
    expect(() => evaluar(usuario({ email }))).toThrow(/prefijo/);
  });

  it('sin la marca hu19_prueba, o con la de otra corrida u otra HU, se rechaza', () => {
    expect(() => evaluar(usuario({ app_metadata: { role: 'admin' } }))).toThrow(/marca/);
    expect(() => evaluar(usuario({ app_metadata: { [MARCA]: 'otra0000' } }))).toThrow(/marca/);
    expect(() => evaluar(usuario({ app_metadata: { hu15_prueba: CORRIDA } }))).toThrow(/marca/);
  });

  it('un usuario que no corresponde al id, o nulo, y ids/corridas vacíos se rechazan', () => {
    expect(() => evaluar(usuario({ id: 'otro' }))).toThrow(/no corresponde/);
    expect(() => evaluar(null)).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set([ID]), CORRIDA, '')).toThrow(ErrorSeguridad);
    expect(() => evaluar(usuario(), new Set([ID]), '')).toThrow(ErrorSeguridad);
  });
});

describe('esMarcadaPropia', () => {
  it('prefijo hu19-, dominio de prueba y marca de CUALQUIER corrida', () => {
    expect(esMarcadaPropia({ email: 'hu19-zz99-3@example.com', app_metadata: { [MARCA]: 'zz99' } })).toBe(true);
  });
  it.each([
    ['correo real', { email: 'persona.real@gmail.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['prefijo sin marca', { email: 'hu19-zz99-3@example.com', app_metadata: {} }],
    ['marca sin prefijo', { email: 'prueba@example.com', app_metadata: { [MARCA]: 'zz99' } }],
    ['otro dominio', { email: 'hu19-zz99-3@empresa.co', app_metadata: { [MARCA]: 'zz99' } }],
    ['sin datos', null],
  ])('%s → NO', (_n, u) => {
    expect(esMarcadaPropia(u as never)).toBe(false);
  });
});

describe('registro persistente y huérfanos de una corrida que murió', () => {
  const EMAIL = correoDe('zz99', 2);
  const texto = (...lineas: string[]) => lineas.join('');
  const huerfano = (cambios: Record<string, unknown> = {}) => ({ id: ID, email: EMAIL, app_metadata: { [MARCA]: 'zz99' }, ...cambios });
  const registro = (...l: string[]) => crearRegistro(texto(...l));

  it('lee la intención, el id y la limpieza, e ignora líneas rotas', () => {
    const r = crearRegistro(texto(lineaIntencion('zz99', EMAIL), 'esto no es json\n', lineaId(EMAIL, ID), '{"t":"id"}\n'));
    expect(r.idDe(EMAIL)).toBe(ID);
    expect(r.pendientes()).toHaveLength(1);
    expect(crearRegistro(texto(lineaIntencion('zz99', EMAIL), lineaLimpia(EMAIL))).pendientes()).toEqual([]);
  });

  it('un id sin intención previa no crea una entrada', () => {
    expect(crearRegistro(lineaId(EMAIL, ID)).contiene(EMAIL)).toBe(false);
  });

  it('marcado + en el registro → se puede borrar', () => {
    expect(evaluarHuerfano({ usuario: huerfano(), registro: registro(lineaIntencion('zz99', EMAIL)) })).toBe(true);
  });

  it('marcado pero fuera del registro, sin marca, con correo real, con otro id o marca de otra corrida → NO se toca', () => {
    expect(() => evaluarHuerfano({ usuario: huerfano(), registro: registro() })).toThrow(/no figura en el registro/);
    const r = registro(lineaIntencion('zz99', EMAIL));
    expect(() => evaluarHuerfano({ usuario: huerfano({ app_metadata: {} }), registro: r })).toThrow(ErrorSeguridad);
    expect(() => evaluarHuerfano({ usuario: huerfano({ email: 'persona.real@gmail.com' }), registro: r })).toThrow(ErrorSeguridad);
    expect(() => evaluarHuerfano({ usuario: huerfano(), registro: registro(lineaIntencion('zz99', EMAIL), lineaId(EMAIL, 'otro-id')) })).toThrow(/no coincide/);
    expect(() => evaluarHuerfano({ usuario: huerfano({ app_metadata: { [MARCA]: 'otra' } }), registro: r })).toThrow(/marca no es la de la corrida/);
  });
});

describe('subDelToken y contraseñas', () => {
  const token = (sub: unknown) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
  it('lee el sub y devuelve null con tokens rotos', () => {
    expect(subDelToken(token(ID))).toBe(ID);
    expect(subDelToken('basura')).toBeNull();
    expect(subDelToken(token(123))).toBeNull();
  });
  it('las contraseñas son aleatorias y largas', () => {
    const a = contrasenaAleatoria();
    expect(a).not.toBe(contrasenaAleatoria());
    expect(a.length).toBeGreaterThanOrEqual(20);
    expect(a.startsWith('Hu18-')).toBe(true);
  });
});

describe('crearGuardia', () => {
  const adminCon = (user: unknown) => ({ auth: { admin: { getUserById: vi.fn(async () => ({ data: { user }, error: null })) } } }) as never;
  const token = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;

  it('relee el usuario en Auth y solo da el visto bueno a lo que la corrida registró', async () => {
    const guardia = crearGuardia({ admin: adminCon(usuario()), corrida: CORRIDA });
    await expect(guardia.cuentaDePrueba(ID)).rejects.toBeInstanceOf(ErrorSeguridad);
    guardia.registrar(ID);
    await expect(guardia.cuentaDePrueba(ID)).resolves.toMatchObject({ id: ID });
  });

  it('el token debe ser el de la cuenta de prueba', async () => {
    const guardia = crearGuardia({ admin: adminCon(usuario()), corrida: CORRIDA });
    guardia.registrar(ID);
    await expect(guardia.tokenDeCuentaDePrueba(ID, token(ID))).resolves.toBe(true);
    await expect(guardia.tokenDeCuentaDePrueba(ID, token('otro'))).rejects.toThrow(/token no pertenece/);
  });
});

describe('conteos finales (directos en Auth y en administradores)', () => {
  const marcada = (n: number) => ({ id: `id-${n}`, email: correoDe('zz99', n), app_metadata: { [MARCA]: 'zz99' } });
  const real = { id: 'real', email: 'jefe@empresa.co', app_metadata: { role: 'admin' } };

  it('cuentasDesechablesRestantes cuenta solo prefijo + dominio + marca, recorre páginas y falla si no puede listar', async () => {
    const listar = (paginas: unknown[][], error: unknown = null) =>
      ({ auth: { admin: { listUsers: async ({ page }: { page: number }) => ({ data: { users: paginas[page - 1] ?? [] }, error }) } } }) as never;
    expect((await cuentasDesechablesRestantes({ admin: listar([[marcada(1), real, marcada(2)]]) })).map((c: { id: string }) => c.id)).toEqual(['id-1', 'id-2']);
    const llena = Array.from({ length: 200 }, (_, i) => (i === 0 ? marcada(1) : real));
    expect(await cuentasDesechablesRestantes({ admin: listar([llena, [marcada(2)]]) })).toHaveLength(2);
    await expect(cuentasDesechablesRestantes({ admin: listar([[]], { code: 'x' }) })).rejects.toThrow(ErrorSeguridad);
  });

  it('adminsDesechablesRestantes cuenta solo administradores con la marca; un administrador real NO cuenta', async () => {
    const usuarios: Record<string, unknown> = { a: marcada(4), b: real };
    const admin = (filas: { user_id: string }[], error: unknown = null) =>
      ({
        from: () => ({ select: async () => ({ data: filas, error }) }),
        auth: { admin: { getUserById: async (id: string) => ({ data: { user: usuarios[id] ?? null } }) } },
      }) as never;
    expect(await adminsDesechablesRestantes({ admin: admin([{ user_id: 'a' }, { user_id: 'b' }]) })).toEqual(['a']);
    await expect(adminsDesechablesRestantes({ admin: admin([], { code: '42501' }) })).rejects.toThrow(ErrorSeguridad);
  });
});

describe('evaluarEntornoIa: test:hu19 se niega con la IA abierta a todos', () => {
  it.each([['*'], [' * '], ['11111111-1111-4111-8111-111111111111,*']])('«%s» se rechaza', (valor) => {
    expect(() => evaluarEntornoIa({ COMPARATIVO_IA_CLIENTES_PERMITIDOS: valor })).toThrow(ErrorSeguridad);
  });

  it.each([[undefined], [''], ['11111111-1111-4111-8111-111111111111']])('«%s» se acepta', (valor) => {
    expect(evaluarEntornoIa({ COMPARATIVO_IA_CLIENTES_PERMITIDOS: valor })).toBe(true);
  });

  it('sin entorno tampoco falla', () => {
    expect(evaluarEntornoIa(undefined)).toBe(true);
  });
});

describe('el script principal respeta las reglas de seguridad (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu19.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const posicion = (texto: string) => sinComentarios.indexOf(texto);

  it('usa SOLO hu19-seguridad.mjs (no los nombres ni las marcas de otra HU)', () => {
    expect(sinComentarios).toContain("from './hu19-seguridad.mjs'");
    expect(sinComentarios).not.toMatch(/hu1[3-8]-seguridad|hu33-seguridad/);
    expect(sinComentarios).not.toMatch(/HU18_|hu18-|hu18_prueba/);
  });

  it('valida los argumentos, la base y el entorno de la IA ANTES de crear el cliente de Supabase', () => {
    expect(sinComentarios).toContain('evaluarArgumentos(process.argv.slice(2))');
    expect(sinComentarios).toContain('evaluarBase(process.env.SUPABASE_URL)');
    expect(sinComentarios).toContain('evaluarEntornoIa(process.env)');
    const crear = posicion('createClient(process.env.SUPABASE_URL');
    for (const regla of ['evaluarArgumentos(process.argv.slice(2))', 'evaluarBase(process.env.SUPABASE_URL)', 'evaluarEntornoIa(process.env)']) expect(posicion(regla)).toBeLessThan(crear);
  });

  it('no tiene confirmación interactiva: sin --confirmo no se escribe (lo decide evaluarArgumentos)', () => {
    expect(sinComentarios).not.toMatch(/readline|isTTY|question\(/);
  });

  it('las únicas variables de entorno propias son la URL del backend; ningún correo, id ni token', () => {
    expect(sinComentarios).not.toMatch(/process\.env\.HU19_(?!API_URL)/);
    expect(sinComentarios).not.toMatch(/process\.argv\[\d\]/);
  });

  it('antes de cada borrado de Auth pasa por la guardia, y el conteo final es directo en Auth', () => {
    expect(sinComentarios).toMatch(/guardia\.cuentaDePrueba\(id\)/);
    expect(sinComentarios).toContain('cuentasDesechablesRestantes({ admin })');
    expect(sinComentarios).toContain('adminsDesechablesRestantes({ admin })');
  });

  it('las fotos son sintéticas generadas por código y no se llama a ningún proveedor de IA', () => {
    expect(sinComentarios).toContain('jpeg.encode');
    expect(sinComentarios).not.toMatch(/openai|anthropic|rekognition|vision\.googleapis|VISION_/i);
  });

  it('si el reporte nace «generando» (IA activa) la corrida se aborta', () => {
    expect(sinComentarios).toMatch(/estado === 'generando'[\s\S]{0,80}throw new Abortar/);
  });

  it('cubre lo pedido: acceso 401/403/404, la lectura que no crea, modo manual, auditoría, 409, confirmación, cliente sin IA, URL firmada, admin y eliminación', () => {
    for (const tramo of ['401', '403', '404', 'REPORTE_NO_ENCONTRADO', 'borrador_manual', 'ia_apagada', 'QUEDAN_SIN_AUDITAR', 'SIN_COMPARACION', 'ESTADO_SERVICIO_INVALIDO', 'CLAVES_PROHIBIDAS_AL_CLIENTE', 'porcentajeEsperado', 'conAdmin(', "'DELETE', '/cuenta'"]) {
      expect(sinComentarios).toContain(tramo);
    }
  });

  it('la eliminación deja el servicio en servicio_finalizado ANTES de llamar a DELETE /cuenta y solo corre con --con-eliminacion', () => {
    const paso = sinComentarios.slice(sinComentarios.indexOf('async function escenarioEliminacion'));
    expect(paso.indexOf("llevarA(S, 'servicio_finalizado')")).toBeGreaterThan(-1);
    expect(paso.indexOf("llevarA(S, 'servicio_finalizado')")).toBeLessThan(paso.indexOf("'DELETE', '/cuenta'"));
    expect(paso).toContain("estado === 'completada'");
    expect(paso).toContain('429');
    expect(sinComentarios).toMatch(/if \(CON_ELIMINACION\) await escenarioEliminacion\(\)/);
  });

  it('DELETE /cuenta se llama como el contrato real: solo el token, sin cuerpo', () => {
    for (const llamada of sinComentarios.matchAll(/http_\('DELETE', '\/cuenta', ([^)]*)\)/g)) expect(llamada[1]).toMatch(/^\{ token: \w+\.token \}$/);
  });

  it('el 404 del conductor ajeno se compara por estado, código y mensaje, no por el cuerpo completo', () => {
    expect(sinComentarios).not.toContain('JSON.stringify(ajeno.body)');
    expect(sinComentarios).toContain('estable(ajeno)');
    expect(sinComentarios).toContain('estable(inexistente)');
  });

  it('las escrituras del conductor pasan por el ritmo (límite de 20 por minuto del backend)', () => {
    expect(sinComentarios).toContain('await ritmo(token)');
    expect(sinComentarios).toMatch(/marcas\.length >= 17/);
  });

  it('las dependencias externas se cargan con un mensaje claro y la prueba en seco no escribe', () => {
    expect(sinComentarios).toMatch(/try \{\s*process\.loadEnvFile\('\.env'\)/);
    expect(sinComentarios).toMatch(/try \{\s*\(\{ createClient \} = await import\('@supabase\/supabase-js'\)\)/);
    const seco = sinComentarios.slice(sinComentarios.indexOf('async function pruebaEnSeco'), sinComentarios.indexOf('if (SECO)'));
    expect(seco).not.toMatch(/\.insert\(|\.update\(|\.delete\(|\.upsert\(|createUser|deleteUser|appendFileSync|crearCuenta\(/);
  });

  it('la limpieza cuenta los reportes comparativos que quedan', () => {
    expect(sinComentarios).toContain("cuenta('reportes_comparativos', 'servicio_id'");
  });
});

describe('19-B: el script cubre la validación, el desacuerdo, la resolución, la señal de cobro y el candado (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'probar-flujo-hu19.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('ejecuta los escenarios de 19-B después del de 19-A y antes de la eliminación', () => {
    const principal = sinComentarios.slice(sinComentarios.indexOf('await escenarioComparativo()'));
    const orden = ['await escenarioComparativo()', 'await escenarioEstados()', 'await escenarioValidacion()', 'await escenarioDesacuerdo()', 'await escenarioCandado()', 'await escenarioEliminacion()'];
    for (let i = 1; i < orden.length; i++) expect(principal.indexOf(orden[i]!), orden[i]).toBeGreaterThan(principal.indexOf(orden[i - 1]!));
  });

  it('cubre lo pedido: validar, desacuerdo, resolver, una sola respuesta, señal de cobro, bypass, candado capa 1 y ES426', () => {
    for (const tramo of [
      "'/responder'", "'/resolver'", 'DECISION_YA_REGISTRADA', 'DESACUERDO_SIN_COMENTARIO', 'MOTIVO_CORTO', 'comparativo_confirmado', 'comparativo_validado', 'comparativo_desacuerdo', 'comparativo_resuelto',
      'cobroHabilitado', 'entregadoPorBypass', 'validadoAt', "'ES426'", 'cambiar_estado_servicio', 'MENSAJE_CANDADO', 'segundosHastaRespuesta', 'marcadasPorCliente',
    ]) {
      expect(sinComentarios).toContain(tramo);
    }
  });

  it('ES426 sale OMITIDA (no aprobada) mientras la migración E no esté ejecutada, y el estado del servicio de prueba se restaura', () => {
    const paso = sinComentarios.slice(sinComentarios.indexOf('async function escenarioCandado'));
    expect(paso).toMatch(/else if \(!eBase\) \{[\s\S]{0,260}llevarA\(S, 'en_camino_regreso'\)[\s\S]{0,160}saltada\('ES426/);
  });

  it('el administrador se crea justo antes de cada sección que lo usa (conAdmin) y NO se llama a resolver ni a las métricas sin él', () => {
    expect(sinComentarios).toMatch(/await conAdmin\('resolucion'/);
    expect(sinComentarios).toMatch(/await conAdmin\('metricas'/);
    expect(sinComentarios).toMatch(/await conAdmin\('bypass'[\s\S]{0,40}async \(A\) => \{[\s\S]{0,200}transicion\(A\.token/);
  });

  it('el cliente y el conductor nunca reciben las métricas, y el cliente nunca ve la IA (se comprueba en la respuesta)', () => {
    expect(sinComentarios).toContain("!('metricas' in");
    expect(sinComentarios).toContain('CLAVES_PROHIBIDAS_AL_CLIENTE');
  });

  it('la eliminación de cuentas incluye la respuesta del cliente: sus comentarios quedan en NULL y el reporte permanece', () => {
    const paso = sinComentarios.slice(sinComentarios.indexOf('async function escenarioEliminacion'));
    expect(paso).toContain('COMENTARIO-CLIENTE-HU19');
    expect(paso).toContain('comentario_cliente');
    expect(paso).toContain("estado === 'validado_cliente'");
  });

  it('las comprobaciones previas exigen la migración D y la limpieza cuenta las notificaciones', () => {
    expect(sinComentarios).toContain("rpc('hu19_senal_cobro'");
    expect(sinComentarios).toContain("cuenta('notificaciones', 'servicio_id'");
  });
});
