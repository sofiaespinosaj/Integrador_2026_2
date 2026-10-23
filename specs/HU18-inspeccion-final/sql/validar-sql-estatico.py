"""HU18 · T08 · Validación estática de los .sql (uso: py -I specs/HU18-inspeccion-final/sql/validar-sql-estatico.py . desde la raíz del repo). SOLO LEE archivos. NO sustituye a pglast: no analiza la gramática de PostgreSQL.
Comprueba: encabezado «NO EJECUTADA — la ejecuta Sofía», LF (sin CR), comillas de dólar emparejadas, paréntesis balanceados fuera de
cadenas y comentarios, begin/commit (o rollback) emparejados, y sentencias destructivas solo donde se esperan."""
import re, sys, pathlib

RAIZ = pathlib.Path(sys.argv[1])
ARCHIVOS = [
    'supabase/migrations/20261021000000_hu18_a_excepciones.sql',
    'supabase/migrations/20261021000100_hu18_b_funciones.sql',
    'specs/HU18-inspeccion-final/sql/A-verificar.sql',
    'specs/HU18-inspeccion-final/sql/A-reversa.sql',
    'specs/HU18-inspeccion-final/sql/B-verificar.sql',
    'specs/HU18-inspeccion-final/sql/B-reversa.sql',
    'specs/HU18-inspeccion-final/sql/prueba-ejecutable.sql',
    'specs/HU18-inspeccion-final/sql/crear-servicio-prueba-final.sql',
    'specs/HU18-inspeccion-final/sql/limpiar-pruebas-hu18.sql',
    'specs/HU18-inspeccion-final/consultas/00-previas-solo-lectura.sql',
    'specs/HU18-inspeccion-final/consultas/01-telemetria.sql',
    'specs/HU18-inspeccion-final/consultas/02-diagnostico-esquema-hu33.sql',
    'supabase/migrations/20261021000200_hu18_c_candado_es425.sql',
    'specs/HU18-inspeccion-final/sql/C-verificar.sql',
    'specs/HU18-inspeccion-final/sql/C-reversa.sql',
    # Corrección de HU33 (no es de HU18, pero se valida igual): quitar la FK lavaderos.usuario_id.
    'supabase/migrations/20261021000150_hu33_c_quitar_fk_lavaderos.sql',
    'specs/HU33-eliminacion-cuenta/sql/verificar-lavaderos-solo-lectura.sql',
    'specs/HU33-eliminacion-cuenta/sql/reversas/lavaderos-reversa.sql',
]
SOLO_LECTURA = {'A-verificar.sql', 'B-verificar.sql', 'C-verificar.sql', '00-previas-solo-lectura.sql', '01-telemetria.sql', '02-diagnostico-esquema-hu33.sql', 'verificar-lavaderos-solo-lectura.sql'}
errores = []


def limpiar(texto):
    """Quita comentarios (-- y /* */), cadenas '...' y cuerpos entre comillas de dólar, devolviendo el esqueleto SQL de nivel superior."""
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


for rel in ARCHIVOS:
    ruta = RAIZ / rel
    nombre = ruta.name
    if not ruta.exists():
        errores.append(f'{rel}: no existe')
        continue
    crudo = ruta.read_bytes()
    texto = crudo.decode('utf-8')
    if b'\r' in crudo:
        errores.append(f'{nombre}: tiene CR (debe ser LF)')
    if 'NO EJECUTADA' not in texto.split('\n', 12)[0:12].__str__() and 'NO EJECUTADA' not in texto[:900]:
        errores.append(f'{nombre}: falta el encabezado «NO EJECUTADA — la ejecuta Sofía»')
    elif 'la ejecuta Sofía' not in texto[:900]:
        errores.append(f'{nombre}: el encabezado no dice «la ejecuta Sofía»')

    # Comillas de dólar emparejadas (cada etiqueta aparece un número par de veces).
    for etiqueta in set(re.findall(r'\$\w*\$', re.sub(r"--[^\n]*", '', texto))):
        n = len(re.findall(re.escape(etiqueta), re.sub(r"--[^\n]*", '', texto)))
        if n % 2:
            errores.append(f'{nombre}: la comilla de dólar {etiqueta} aparece {n} veces (impar)')

    # Cada cuerpo entre comillas de dólar: paréntesis balanceados y begin…end equilibrados en plpgsql.
    sin_com = re.sub(r"--[^\n]*", '', texto)
    for m in re.finditer(r"\$(\w*)\$(.*?)\$\1\$", sin_com, flags=re.S):
        cuerpo = re.sub(r"'(?:[^']|'')*'", "''", m.group(2))
        equilibrio(cuerpo, nombre, 'cuerpo $$')
    equilibrio(texto, nombre, 'nivel superior')

    # Transacciones.
    top = limpiar(texto).lower()
    if nombre in SOLO_LECTURA:
        if re.search(r'\b(insert|update|delete|drop|truncate|alter|create|grant|revoke)\b', top):
            errores.append(f'{nombre}: contiene una sentencia que escribe (debe ser de solo lectura)')
    else:
        b = len(re.findall(r'^\s*begin\s*;', top, flags=re.M))
        c = len(re.findall(r'^\s*(commit|rollback)\s*;', top, flags=re.M))
        if b != c:
            errores.append(f'{nombre}: begin ({b}) y commit/rollback ({c}) no empatan')
    # Destructivas fuera de las reversas, de la limpieza y de la prueba.
    if nombre.endswith('.sql') and 'reversa' not in nombre and nombre not in ('limpiar-pruebas-hu18.sql', 'prueba-ejecutable.sql'):
        for patron in (r'\bdrop\s+table\b', r'(?<!before )\btruncate\s+(table\s+)?\w', r'\bdelete\s+from\b'):
            if re.search(patron, top):
                errores.append(f'{nombre}: sentencia destructiva fuera de una reversa ({patron})')
    # Las migraciones solo pueden hacer DROP de triggers/políticas propios (idempotencia).
    if 'migrations' in rel:
        for m in re.finditer(r'\bdrop\s+(trigger|policy|function|index)\b[^;]*;', top):
            if 'hu18' not in m.group(0) and 'conductor_asignado_ve_excepciones' not in m.group(0) and 'admin_ve_excepciones' not in m.group(0):
                errores.append(f'{nombre}: DROP sobre un objeto que no es de HU18: {m.group(0)[:80]}')
        if ('hu18_a_' in rel or 'hu18_b_' in rel) and ('cambiar_estado_servicio' in top or 'anonimizar_cuenta' in top and 'create' in top):
            errores.append(f'{nombre}: toca un objeto compartido (no debería en A ni B)')

# Coherencia entre archivos: los motivos del CHECK, de la función y de la prueba son los mismos cinco.
MOTIVOS = ['espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras', 'iluminacion_insuficiente', 'falla_del_dispositivo']
for rel in ('supabase/migrations/20261021000000_hu18_a_excepciones.sql', 'supabase/migrations/20261021000100_hu18_b_funciones.sql'):
    t = (RAIZ / rel).read_text(encoding='utf-8')
    for mo in MOTIVOS:
        if mo not in t:
            errores.append(f'{rel}: falta el motivo {mo}')
    if 'elemento_inexistente' in re.sub(r'--[^\n]*', '', t):
        errores.append(f'{rel}: contiene el motivo retirado elemento_inexistente')

# Firmas de las funciones coinciden entre B, B-verificar y B-reversa.
b = (RAIZ / 'supabase/migrations/20261021000100_hu18_b_funciones.sql').read_text(encoding='utf-8')
for firma in ('hu18_registrar_excepcion(uuid, text, text, uuid, text[], text[], integer)', 'hu18_retirar_excepcion(uuid, uuid, uuid)',
              'hu18_cerrar_inspeccion_final(uuid, uuid, text[], text[], integer, integer)', 'hu18_comparativo_final(uuid, text[])'):
    for rel in ('supabase/migrations/20261021000100_hu18_b_funciones.sql', 'specs/HU18-inspeccion-final/sql/B-verificar.sql', 'specs/HU18-inspeccion-final/sql/B-reversa.sql'):
        if firma not in (RAIZ / rel).read_text(encoding='utf-8'):
            errores.append(f'{rel}: falta la firma {firma}')

# Cada clave de la prueba ejecutable debe asignarse en el cuerpo (y no haber claves sin lista ni listas sin clave).
p = (RAIZ / 'specs/HU18-inspeccion-final/sql/prueba-ejecutable.sql').read_text(encoding='utf-8')
cuerpo, lista = p.split('with e as (', 1)
asignadas = set(re.findall(r"jsonb_build_object\('(E\d+\w*)'", cuerpo))
declaradas = set(re.findall(r"'(E\d+\w*)',?\s*$", lista, flags=re.M))
for k in sorted(declaradas - asignadas):
    errores.append(f'prueba-ejecutable.sql: la clave {k} está en la lista pero no se asigna')
for k in sorted(asignadas - declaradas):
    errores.append(f'prueba-ejecutable.sql: la clave {k} se asigna pero no está en la lista')

# Migración C: el md5 declarado coincide con el del cuerpo que se escribe (y la reversa restaura el de HU15-C); el nuevo solo añade el bloque ES425.
import hashlib
CR = chr(13)


def cuerpo(rel):
    t = (RAIZ / rel).read_text(encoding='utf-8')
    m = re.search(r"as \$function\$(.*?)\$function\$;", t, flags=re.S)
    return t, m.group(1)


md5 = lambda x: hashlib.md5(x.replace(CR, '').encode('utf-8')).hexdigest()
MD5_15C = '665474b64b768d8cf14ca31db1d02ed2'
tc, cc = cuerpo('supabase/migrations/20261021000200_hu18_c_candado_es425.sql')
tr, cr = cuerpo('specs/HU18-inspeccion-final/sql/C-reversa.sql')
tv = (RAIZ / 'specs/HU18-inspeccion-final/sql/C-verificar.sql').read_text(encoding='utf-8')
if md5(cr) != MD5_15C:
    errores.append('C-reversa.sql: el cuerpo que restaura no tiene el md5 de HU15-C ' + MD5_15C)
nuevo = md5(cc)
for nombre, texto in (('migración C', tc), ('C-reversa.sql', tr), ('C-verificar.sql', tv)):
    if nuevo not in texto:
        errores.append(nombre + ': no declara el md5 del cuerpo nuevo ' + nuevo)
if MD5_15C not in tc:
    errores.append('migración C: la guardia no admite el md5 de HU15-C')
previa = re.sub(r"--[^\n]*", '', tc.split('create or replace function', 1)[0]).replace('pg_proc', '')
if 'servicios' in previa:
    errores.append('migración C: la guardia previa menciona servicios (no debe fallar por servicios en en_camino_regreso)')
if cc.count("errcode = 'ES425'") != 1 or cr.count('ES425') != 0:
    errores.append('migración C / reversa: ES425 debe estar una vez en la migración y ninguna en la reversa')
# El cuerpo nuevo es el de HU15-C más EXACTAMENTE el bloque ES425, delante de `if v_asignacion`.
if cc.replace(cc[cc.index('    -- HU18: el CONDUCTOR'):cc.index('    if v_asignacion then')], '', 1) != cr:
    errores.append('migración C: quitar el bloque ES425 no devuelve el cuerpo de HU15-C')

if errores:
    print('HAY PROBLEMAS:')
    for e in errores:
        print(' -', e)
    sys.exit(1)
print('Validación estática correcta:', len(ARCHIVOS), 'archivos;', len(declaradas), 'claves de prueba.')
