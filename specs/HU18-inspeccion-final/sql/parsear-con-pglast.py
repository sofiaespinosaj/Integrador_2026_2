"""HU18 · T08 · Parseo de los .sql con pglast (el analizador de PostgreSQL). SOLO LEE archivos: no se conecta a ninguna base ni ejecuta nada.

Comando exacto usado (el entorno virtual vive FUERA del repo; no se toca package.json, package-lock.json ni node_modules):
    py -m venv "C:/Users/sofie/AppData/Local/Temp/hu18-pglast-venv"
    "C:/Users/sofie/AppData/Local/Temp/hu18-pglast-venv/Scripts/python.exe" -m pip install pglast      # pglast 8.7
    "C:/Users/sofie/AppData/Local/Temp/hu18-pglast-venv/Scripts/python.exe" -I specs/HU18-inspeccion-final/sql/parsear-con-pglast.py .
(desde la raíz del repo; con PYTHONUTF8=1 si la consola no muestra bien los acentos).

Qué hace por archivo: (1) parse_sql del archivo completo; (2) para cada CREATE FUNCTION en plpgsql, parse_plpgsql de la sentencia; (3) para cada
bloque DO, parse_plpgsql del cuerpo envuelto en una función. Informa OK o el error con línea y columna. No valida nombres de tablas ni de
columnas (eso solo lo hace la base al ejecutar)."""
import pathlib
import re
import sys

import pglast

RAIZ = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '.')
ARCHIVOS = sorted(
    [RAIZ / 'supabase/migrations/20261021000000_hu18_a_excepciones.sql', RAIZ / 'supabase/migrations/20261021000100_hu18_b_funciones.sql']
    + list((RAIZ / 'specs/HU18-inspeccion-final/sql').glob('*.sql'))
    + list((RAIZ / 'specs/HU18-inspeccion-final/consultas').glob('*.sql'))
    + [RAIZ / 'supabase/migrations/20261021000150_hu33_c_quitar_fk_lavaderos.sql', RAIZ / 'specs/HU33-eliminacion-cuenta/sql/verificar-lavaderos-solo-lectura.sql',
       RAIZ / 'specs/HU33-eliminacion-cuenta/sql/reversas/lavaderos-reversa.sql']
    + ([RAIZ / 'supabase/migrations/20261021000200_hu18_c_candado_es425.sql'] if (RAIZ / 'supabase/migrations/20261021000200_hu18_c_candado_es425.sql').exists() else [])
)


def linea_col(texto, posicion):
    """Posición (1-based, en caracteres) -> (línea, columna)."""
    posicion = max(1, min(posicion, len(texto) + 1))
    antes = texto[: posicion - 1]
    return antes.count('\n') + 1, len(antes) - (antes.rfind('\n') + 1) + 1


def error(texto, e, desplazamiento=0):
    loc = getattr(e, 'location', None)
    if isinstance(loc, int) and loc > 0:
        lin, col = linea_col(texto, loc + desplazamiento)
        return f'línea {lin}, columna {col}: {e}'
    return str(e)


def lenguaje(stmt):
    for opt in stmt.options or ():
        if opt.defname == 'language':
            return str(opt.arg.sval).lower()
    return ''


def cuerpo_do(stmt):
    for arg in stmt.args or ():
        if arg.defname == 'as':
            return arg.arg.sval
    return None


problemas = 0
for ruta in ARCHIVOS:
    texto = ruta.read_text(encoding='utf-8')
    rel = ruta.relative_to(RAIZ).as_posix()
    fallos = []
    try:
        raws = pglast.parse_sql(texto)
    except pglast.parser.ParseError as e:
        fallos.append('parse_sql: ' + error(texto, e))
        raws = ()
    n_funciones = n_do = 0
    for raw in raws:
        inicio = raw.stmt_location or 0
        largo = raw.stmt_len or (len(texto) - inicio)
        tipo = type(raw.stmt).__name__
        if tipo == 'CreateFunctionStmt' and lenguaje(raw.stmt) == 'plpgsql':
            n_funciones += 1
            trozo = texto[inicio: inicio + largo]
            try:
                pglast.parse_plpgsql(trozo)
            except pglast.parser.ParseError as e:
                # Limitación del analizador de PL/pgSQL de pglast: no resuelve los tipos enum (estado_servicio) y trata esas variables como
                # «record». Ya rechaza el cuerpo ORIGINAL de HU09/HU15-C (cambiar_estado_servicio). Para esa función se vuelve a analizar con el
                # enum sustituido por text: valida el resto del cuerpo, incluido el bloque ES425.
                if 'record variable cannot be part of multiple-item INTO list' in str(e) and 'estado_servicio' in trozo:
                    try:
                        pglast.parse_plpgsql(re.sub(r'\bestado_servicio\b', 'text', trozo))
                        continue
                    except pglast.parser.ParseError as e2:
                        e = e2
                fallos.append('plpgsql (función): ' + error(texto, e, inicio))
        elif tipo == 'DoStmt':
            cuerpo = cuerpo_do(raw.stmt)
            if cuerpo is not None:
                n_do += 1
                envuelto = 'create function pg_temp.hu18_do() returns void language plpgsql as $cuerpo$' + cuerpo + '$cuerpo$;'
                try:
                    pglast.parse_plpgsql(envuelto)
                except pglast.parser.ParseError as e:
                    fallos.append(f'plpgsql (bloque DO que empieza en la línea {linea_col(texto, inicio + 1)[0]}): {e}')
    if fallos:
        problemas += 1
        print(f'ERROR  {rel}')
        for f in fallos:
            print('       -', f)
    else:
        print(f'OK     {rel}  ({len(raws)} sentencias, {n_funciones} funciones plpgsql, {n_do} bloques DO)')

print()
print('pglast', pglast.__version__, '-', 'TODO OK' if not problemas else f'{problemas} archivo(s) con errores')
sys.exit(1 if problemas else 0)
