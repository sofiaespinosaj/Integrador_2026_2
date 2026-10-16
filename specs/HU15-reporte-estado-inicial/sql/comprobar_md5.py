"""Compara el cuerpo de una función en dos archivos (diff literal) y recalcula su md5 con hashlib (sin \\r).

Uso (desde la raíz del repo):
  python comprobar_md5.py
Qué hace: para C (cambiar_estado_servicio, delimitador $function$) y D (anonimizar_cuenta, delimitador $$):
  1. extrae el cuerpo EXACTO entre las comillas de dólar del archivo original (HU09 / HU33) y del archivo nuevo;
  2. imprime el diff unificado (solo deben aparecer líneas añadidas);
  3. calcula md5 de cada cuerpo (quitando \\r) y lo compara con los md5 escritos en la guardia, en la verificación y en la reversa.
"""
import difflib
import hashlib
import os
import re
import sys


def leer(ruta):
    with open(ruta, encoding='utf-8', newline='') as f:
        return f.read().replace('\r', '')


def cuerpo(texto, nombre_funcion, delim):
    """Texto exacto entre `as <delim>` y el <delim> que cierra, de la definición de la función."""
    ini = texto.index('create or replace function public.%s(' % nombre_funcion)
    a = texto.index('as ' + delim, ini) + len('as ' + delim)
    b = texto.index(delim, a)
    return texto[a:b]


def md5(s):
    return hashlib.md5(s.encode('utf-8')).hexdigest()


def md5_en(texto, patron):
    return re.findall(patron, texto)


def caso(titulo, original, nuevo, funcion, delim, guardia, verificar, reversa):
    print('=' * 100)
    print(titulo)
    o = cuerpo(leer(original), funcion, delim)
    n = cuerpo(leer(nuevo), funcion, delim)
    r = cuerpo(leer(reversa), funcion, delim)
    diff = list(difflib.unified_diff(o.splitlines(), n.splitlines(), 'original (%s)' % original, 'nuevo (%s)' % nuevo, lineterm='', n=2))
    print('\n'.join(diff))
    quitadas = [l for l in diff if l.startswith('-') and not l.startswith('---')]
    anadidas = [l for l in diff if l.startswith('+') and not l.startswith('+++')]
    print('\nlíneas quitadas: %d · líneas añadidas: %d' % (len(quitadas), len(anadidas)))
    mo, mn, mr = md5(o), md5(n), md5(r)
    print('md5 cuerpo original        :', mo)
    print('md5 cuerpo nuevo           :', mn)
    print('md5 cuerpo de la reversa   :', mr, '(debe ser igual al original)')
    g = leer(guardia)
    en_guardia = md5_en(g, r"'([0-9a-f]{32})'")
    print('md5 en la guardia          :', sorted(set(en_guardia)))
    v = leer(verificar)
    print('md5 en la verificación     :', sorted(set(md5_en(v, r"'([0-9a-f]{32})'"))))
    ok = (not quitadas) and mr == mo and set(en_guardia) == {mo, mn} and mn in md5_en(v, r"'([0-9a-f]{32})'")
    print('RESULTADO:', 'OK (solo líneas añadidas, md5 coinciden)' if ok else 'FALLA')
    return ok


def argumentos_de_llamada(texto, abre):
    """Dado el índice del '(' de una llamada, devuelve el número de argumentos de primer nivel (respeta comillas, E'..' y paréntesis anidados)."""
    nivel, comas, i, n = 0, 0, abre, len(texto)
    vacio = True
    while i < n:
        c = texto[i]
        if c == "'":  # cadena SQL: '' es una comilla escapada; en E'..' la barra invertida también escapa
            escapa = i > 0 and texto[i - 1] in 'eE'
            i += 1
            while i < n:
                if escapa and texto[i] == chr(92):
                    i += 2
                    continue
                if texto[i] == "'":
                    if i + 1 < n and texto[i + 1] == "'":
                        i += 2
                        continue
                    break
                i += 1
            vacio = False
        elif c == '(':
            nivel += 1
            if nivel > 1:
                vacio = False
        elif c == ')':
            nivel -= 1
            if nivel == 0:
                return 0 if vacio else comas + 1
        elif c == ',' and nivel == 1:
            comas += 1
        elif not c.isspace() and nivel >= 1:
            vacio = False
        i += 1
    return -1


def revisar_replace(carpetas):
    """Busca llamadas a replace( con un número de argumentos distinto de 3 (PostgreSQL: replace(texto, desde, hacia)).
    pglast solo valida sintaxis, no que la función exista con esa firma: replace(x, E'\\r') pasó la validación y falló al ejecutar."""
    malas = []
    for carpeta in carpetas:
        for raiz, _, archivos in os.walk(carpeta):
            for nombre in archivos:
                if not nombre.endswith('.sql'):
                    continue
                ruta = os.path.join(raiz, nombre)
                texto = leer(ruta)
                for m in re.finditer(r'(?<![A-Za-z0-9_])replace\s*\(', texto):
                    n = argumentos_de_llamada(texto, m.end() - 1)
                    if n != 3:
                        linea = texto.count('\n', 0, m.start()) + 1
                        malas.append((ruta, linea, n))
    return malas


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    print('=' * 100)
    print('replace( con un número de argumentos distinto de 3 en .sql (migraciones y SQL de HU15)')
    malas = revisar_replace(['supabase/migrations', 'specs/HU15-reporte-estado-inicial'])
    for ruta, linea, n in malas:
        print('  ', ruta, 'línea', linea, '->', n, 'argumentos')
    print('RESULTADO:', 'OK (todas las llamadas a replace tienen 3 argumentos)' if not malas else 'FALLA (%d llamadas)' % len(malas))
    base = 'specs/HU15-reporte-estado-inicial/sql/'
    ok1 = caso('C · cambiar_estado_servicio (HU09 → HU15)',
               'supabase/migrations/20261007130100_hu09_b_transicion.sql',
               'supabase/migrations/20261016000200_hu15_c_candado_estado.sql',
               'cambiar_estado_servicio', '$function$',
               'supabase/migrations/20261016000200_hu15_c_candado_estado.sql', base + 'C-verificar.sql', base + 'C-reversa.sql')
    ok2 = caso('D · anonimizar_cuenta (HU33 → HU15)',
               'supabase/migrations/20261006000000_hu33_a_cuenta.sql',
               'supabase/migrations/20261016000300_hu15_d_anonimizar.sql',
               'anonimizar_cuenta', '$$',
               'supabase/migrations/20261016000300_hu15_d_anonimizar.sql', base + 'D-verificar.sql', base + 'D-reversa.sql')
    sys.exit(0 if ok1 and ok2 and not malas else 1)
