"""HU19 · Validación estática de los .sql (uso: py -3 -I specs/HU19-reporte-comparativo-entrega/sql/validar-sql-estatico.py . desde la raíz del repo). SOLO LEE archivos. NO sustituye a ejecutar las pruebas en la base.
Comprueba: encabezado de estado («NO EJECUTADA», «EJECUTADA por Sofía» o «CONTINGENCIA NO USADA»), LF (sin CR), comillas de dólar emparejadas, paréntesis balanceados fuera de
cadenas y comentarios, begin/commit (o rollback) emparejados, solo lectura donde corresponde, sentencias destructivas solo donde se esperan,
DROP solo de objetos propios, y la coherencia de las claves de la prueba ejecutable. Descubre los archivos por patrón (migraciones hu19_*,
sql/ y consultas/ de la spec), así que sirve para 19-A y 19-B."""
import hashlib
import pathlib
import re
import sys

RAIZ = pathlib.Path(sys.argv[1])
SPEC = RAIZ / 'specs/HU19-reporte-comparativo-entrega'
ARCHIVOS = sorted(
    [p for p in (RAIZ / 'supabase/migrations').glob('*_hu19_*.sql')]
    + [p for p in (SPEC / 'sql').glob('*.sql')]
    + [p for p in (SPEC / 'consultas').glob('*.sql')]
)
SOLO_LECTURA = lambda n: n.endswith('-verificar.sql') or n.startswith('00-previas') or n.startswith('01-telemetria')
EXENTOS_DESTRUCTIVO = lambda n: 'reversa' in n or n.startswith('limpiar-pruebas') or n == 'prueba-ejecutable.sql'
errores = []


def limpiar(texto):
    """Quita comentarios, cadenas y cuerpos entre comillas de dólar, devolviendo el esqueleto SQL de nivel superior."""
    s = re.sub(r'/\*.*?\*/', '', texto, flags=re.S)
    s = re.sub(r'--[^\n]*', '', s)
    s = re.sub(r"\$(\w*)\$.*?\$\1\$", ' $$ ', s, flags=re.S)
    s = re.sub(r"'(?:[^']|'')*'", "''", s)
    return s


def equilibrio(texto, nombre, etiqueta):
    s = limpiar(texto) if etiqueta == 'nivel superior' else texto
    pila = 0
    for ch in s:
        if ch == '(':
            pila += 1
        elif ch == ')':
            pila -= 1
            if pila < 0:
                errores.append(f'{nombre}: paréntesis de cierre de más ({etiqueta})')
                return
    if pila != 0:
        errores.append(f'{nombre}: paréntesis sin cerrar ({etiqueta}): {pila}')


if not ARCHIVOS:
    errores.append('no se encontró ningún archivo SQL de HU19')

for ruta in ARCHIVOS:
    rel = ruta.relative_to(RAIZ).as_posix()
    nombre = ruta.name
    crudo = ruta.read_bytes()
    texto = crudo.decode('utf-8')
    if b'\r' in crudo:
        errores.append(f'{nombre}: tiene CR (debe ser LF)')
    if not any(marca in texto[:900] for marca in ('NO EJECUTADA', 'EJECUTADA por Sofía', 'CONTINGENCIA NO USADA')):
        errores.append(f'{nombre}: falta el encabezado de estado (NO EJECUTADA, EJECUTADA por Sofía o CONTINGENCIA NO USADA)')

    sin_com = re.sub(r"--[^\n]*", '', texto)
    for etiqueta in set(re.findall(r'\$\w*\$', sin_com)):
        n = len(re.findall(re.escape(etiqueta), sin_com))
        if n % 2:
            errores.append(f'{nombre}: la comilla de dólar {etiqueta} aparece {n} veces (impar)')
    for m in re.finditer(r"\$(\w*)\$(.*?)\$\1\$", sin_com, flags=re.S):
        equilibrio(re.sub(r"'(?:[^']|'')*'", "''", m.group(2)), nombre, 'cuerpo $$')
    equilibrio(texto, nombre, 'nivel superior')

    top = limpiar(texto).lower()
    if SOLO_LECTURA(nombre):
        if re.search(r'\b(insert|update|delete|drop|truncate|alter|create|grant|revoke)\b', top):
            errores.append(f'{nombre}: contiene una sentencia que escribe (debe ser de solo lectura)')
    else:
        b = len(re.findall(r'^\s*begin\s*;', top, flags=re.M))
        c = len(re.findall(r'^\s*(commit|rollback)\s*;', top, flags=re.M))
        if b != c:
            errores.append(f'{nombre}: begin ({b}) y commit/rollback ({c}) no empatan')
    if not EXENTOS_DESTRUCTIVO(nombre):
        for patron in (r'\bdrop\s+table\b', r'(?<!before )\btruncate\s+(table\s+)?\w', r'\bdelete\s+from\b'):
            if re.search(patron, top):
                errores.append(f'{nombre}: sentencia destructiva fuera de una reversa ({patron})')
    if 'migrations' in rel:
        for m in re.finditer(r'\bdrop\s+(trigger|policy|function|index|constraint)\b[^;]*;', top):
            if 'hu19' not in m.group(0) and 'notificaciones_tipo_check' not in m.group(0):
                errores.append(f'{nombre}: DROP sobre un objeto que no es de HU19: {m.group(0)[:80]}')
        if re.search(r'hu19_[ab]_', rel) and re.search(r'create (or replace )?function public\.(cambiar_estado_servicio|anonimizar_cuenta)', top):
            errores.append(f'{nombre}: toca un objeto compartido (no debería en A ni B)')
        if 'hu19_c_' in rel and 'cambiar_estado_servicio' in top:
            errores.append(f'{nombre}: la migración C no debe tocar cambiar_estado_servicio')
        if 'hu19_d_' in rel and re.search(r'create (or replace )?function public\.(cambiar_estado_servicio|anonimizar_cuenta)', top):
            errores.append(f'{nombre}: la migración D no debe tocar cambiar_estado_servicio ni anonimizar_cuenta')

# Claves de las pruebas ejecutables (19-A: E; 19-B: F): las asignadas y las declaradas coinciden.
declaradas = set()
for archivo, letra in (('prueba-ejecutable.sql', 'E'), ('prueba-ejecutable-19b.sql', 'F')):
    prueba = SPEC / 'sql' / archivo
    if not prueba.exists():
        continue
    p = prueba.read_text(encoding='utf-8')
    if 'with e as (' not in p:
        errores.append(f'{archivo}: falta la lista «with e as (»')
        continue
    cuerpo_p, lista = p.split('with e as (', 1)
    # Las claves se asignan con jsonb_build_object('Xnn_…', …) o como pares 'Xnn_…', 'omitida: …' dentro de un mismo jsonb_build_object.
    asignadas = set(re.findall(rf"(?:jsonb_build_object\(|,\s*)'({letra}\d+\w*)'\s*,", cuerpo_p))
    declaradas_aqui = set(re.findall(rf"'({letra}\d+\w*)',?\s*$", lista, flags=re.M))
    declaradas |= declaradas_aqui
    for k in sorted(declaradas_aqui - asignadas):
        errores.append(f'{archivo}: la clave {k} está en la lista pero no se asigna')
    for k in sorted(asignadas - declaradas_aqui):
        errores.append(f'{archivo}: la clave {k} se asigna pero no está en la lista')

# Migraciones con guard de md5 (C y E): el md5 del cuerpo nuevo aparece en su verificar y en su reversa se restaura el anterior.
md5 = lambda x: hashlib.md5(x.replace(chr(13), '').encode('utf-8')).hexdigest()


def cuerpo_funcion(texto):
    m = re.search(r"as \$function\$(.*?)\$function\$;", texto, flags=re.S)
    if not m:
        # anonimizar_cuenta (HU33) usa $$ como delimitador: se busca desde su create.
        i = texto.find('create or replace function public.anonimizar_cuenta')
        m = re.search(r"as \$\$(.*?)\$\$;", texto[i:], flags=re.S) if i >= 0 else None
    return m.group(1) if m else None


for letra, funcion in (('c', 'anonimizar_cuenta'), ('e', 'cambiar_estado_servicio')):
    mig = next(iter((RAIZ / 'supabase/migrations').glob(f'*_hu19_{letra}_*.sql')), None)
    if not mig:
        continue
    t = mig.read_text(encoding='utf-8')
    c = cuerpo_funcion(t)
    if c is None:
        errores.append(f'{mig.name}: no se encontró el cuerpo de {funcion}')
        continue
    nuevo = md5(c)
    ver = SPEC / f'sql/{letra.upper()}-verificar.sql'
    rev = SPEC / f'sql/{letra.upper()}-reversa.sql'
    for etiqueta, arch in (('migración', mig), (f'{letra.upper()}-verificar.sql', ver)):
        if not arch.exists() or nuevo not in arch.read_text(encoding='utf-8'):
            errores.append(f'{etiqueta}: no declara el md5 del cuerpo nuevo {nuevo}')
    if not rev.exists():
        errores.append(f'{letra.upper()}-reversa.sql: no existe')
    if letra == 'e':
        if c.count("errcode = 'ES426'") != 1:
            errores.append('migración E: ES426 debe aparecer una vez')
        if rev.exists() and 'ES426' in re.sub(r'--[^\n]*', '', rev.read_text(encoding='utf-8')):
            errores.append('E-reversa.sql: no debe contener ES426')

if errores:
    print('HAY PROBLEMAS:')
    for e in errores:
        print(' -', e)
    sys.exit(1)
print('Validación estática correcta:', len(ARCHIVOS), 'archivos;', len(declaradas), 'claves de prueba.')
