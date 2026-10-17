import jpeg from 'jpeg-js';
import { BUCKET, OBLIGATORIOS, borrarObjetosDeInspecciones, contarObjetos, dejarReporteAceptado, fotoDeRelleno } from './hu15-reporte-aceptado.mjs';

// Consulta de PostgREST falsa: una promesa que entrega `resultado` al esperarla, con los métodos encadenables (cada uno devuelve la misma consulta) y maybeSingle.
function consulta(resultado: unknown) {
  const q = Object.assign(Promise.resolve({ data: resultado }), {} as Record<string, unknown>);
  for (const m of ['select', 'eq', 'neq', 'in']) q[m] = () => q;
  q.maybeSingle = async () => ({ data: resultado });
  return q;
}

describe('fotoDeRelleno: JPEG sintético generado por código', () => {
  it('devuelve un JPEG que decodifica (640×360) y es determinista por semilla', () => {
    const a = fotoDeRelleno(jpeg, 7);
    expect(a[0]).toBe(0xff);
    expect(a[1]).toBe(0xd8);
    expect(jpeg.decode(a, { useTArray: true }).width).toBe(640);
    expect(fotoDeRelleno(jpeg, 7).equals(a)).toBe(true);
    expect(fotoDeRelleno(jpeg, 8).equals(a)).toBe(false);
  });
});

describe('borrarObjetosDeInspecciones y contarObjetos: solo carpetas de inspecciones de PRUEBA', () => {
  function adminConStorage() {
    const listados: string[] = [];
    const removidos: string[][] = [];
    const objetos: Record<string, Array<{ id: string | null; name: string }>> = {
      'insp-anotada': [{ id: 'o1', name: 'a.jpg' }, { id: null, name: 'subcarpeta' }],
      'insp-del-servicio': [{ id: 'o2', name: 'b.jpg' }],
    };
    const admin = {
      from: (tabla: string) => {
        expect(tabla).toBe('inspecciones');
        return consulta([{ id: 'insp-del-servicio' }]);
      },
      storage: {
        from: (bucket: string) => {
          expect(bucket).toBe(BUCKET);
          return {
            list: async (carpeta: string) => {
              listados.push(carpeta);
              return { data: objetos[carpeta] ?? [] };
            },
            remove: async (rutas: string[]) => {
              removidos.push(rutas);
              return { error: null };
            },
          };
        },
      },
    };
    return { admin: admin as never, listados, removidos };
  }

  it('borra los objetos (no las subcarpetas) de las inspecciones anotadas y de las de los servicios, y nada más', async () => {
    const { admin, listados, removidos } = adminConStorage();
    await borrarObjetosDeInspecciones({ admin, servicios: new Set(['s1']), inspecciones: ['insp-anotada'], nota: () => {} });
    expect(new Set(listados)).toEqual(new Set(['insp-anotada', 'insp-del-servicio']));
    expect(listados).not.toContain('');
    expect(removidos.flat().sort()).toEqual(['insp-anotada/a.jpg', 'insp-del-servicio/b.jpg']);
  });

  it('sin servicios ni inspecciones no lista ni borra nada (nunca la raíz del bucket)', async () => {
    const { admin, listados, removidos } = adminConStorage();
    await borrarObjetosDeInspecciones({ admin, servicios: new Set(), inspecciones: [], nota: () => {} });
    expect(listados).toEqual([]);
    expect(removidos).toEqual([]);
  });

  it('contarObjetos cuenta solo objetos con id de las carpetas dadas', async () => {
    const { admin } = adminConStorage();
    expect(await contarObjetos({ admin, inspecciones: ['insp-anotada', 'insp-del-servicio', 'vacia'] })).toBe(2);
  });
});

describe('dejarReporteAceptado: el camino real, en orden', () => {
  const INSP = 'insp-1';
  const cliente = { token: 'tok-cliente' };
  const conductor = { token: 'tok-conductor' };

  function armar({ estadoReporte = 'borrador_manual', respuestas = {} as Record<string, { status: number; body?: unknown }> } = {}) {
    const llamadas: string[] = [];
    const tokens: Record<string, string | undefined> = {};
    const http_ = async (metodo: string, ruta: string, o?: { token?: string }) => {
      const clave = `${metodo} ${ruta.replace(/\/servicios\/[^/]+/, '').replace(/\/fotos\/[^/]+/, '/fotos/:id')}`;
      llamadas.push(clave);
      tokens[clave] = o?.token;
      return respuestas[clave] ?? { status: clave.endsWith('/reporte-inicial') ? 201 : 200, body: clave.endsWith('/responder') ? { resultado: 'aceptado' } : {} };
    };
    let n = 0;
    const subidos: string[] = [];
    const admin = {
      from: (tabla: string) => consulta(tabla === 'inspecciones' ? { id: INSP } : { id: 'rep-1', estado: estadoReporte }),
      storage: { from: () => ({ upload: async (ruta: string) => { subidos.push(ruta); return { error: null }; } }) },
      rpc: async (nombre: string) => {
        expect(nombre).toBe('hu13_registrar_toma');
        return { data: { foto: { id: `foto-${++n}` } }, error: null };
      },
    };
    const rastro = { inspecciones: [] as string[] };
    const ejecutar = () => dejarReporteAceptado({ admin: admin as never, http_, jpeg, rastro, cliente, conductor, servicioId: 'srv-1' });
    return { ejecutar, llamadas, tokens, rastro, subidos };
  }

  it('abre, sube y confirma las 10 fotos, cierra, crea, envía y el CLIENTE acepta; anota la inspección para limpiarla', async () => {
    const { ejecutar, llamadas, tokens, rastro, subidos } = armar();
    const r = await ejecutar();
    expect(r).toEqual({ inspeccionId: INSP, reporteId: 'rep-1' });
    expect(rastro.inspecciones).toEqual([INSP]);
    expect(subidos).toHaveLength(OBLIGATORIOS.length);
    expect(subidos.every((s) => s.startsWith(`${INSP}/`) && s.endsWith('.jpg'))).toBe(true);
    expect(llamadas[0]).toBe('POST /inspeccion');
    expect(llamadas.filter((l) => l === 'POST /inspeccion/fotos/:id/confirmar')).toHaveLength(OBLIGATORIOS.length);
    expect(llamadas.slice(-4)).toEqual(['POST /inspeccion/cerrar', 'POST /reporte-inicial', 'POST /reporte-inicial/enviar', 'POST /reporte-inicial/responder']);
    // Quién hace qué: el conductor todo, salvo aceptar, que es del cliente.
    expect(tokens['POST /reporte-inicial/enviar']).toBe('tok-conductor');
    expect(tokens['POST /reporte-inicial/responder']).toBe('tok-cliente');
  });

  it('si la IA está encendida (el reporte no nace manual) se detiene con un mensaje claro y no envía', async () => {
    const { ejecutar, llamadas } = armar({ estadoReporte: 'generando' });
    await expect(ejecutar()).rejects.toThrow(/IA apagada/);
    expect(llamadas).not.toContain('POST /reporte-inicial/enviar');
  });

  it.each([
    ['abrir', 'POST /inspeccion', 409],
    ['cerrar', 'POST /inspeccion/cerrar', 409],
    ['enviar', 'POST /reporte-inicial/enviar', 409],
  ])('si falla %s lanza el error con el paso y el HTTP', async (_n, clave, status) => {
    const { ejecutar } = armar({ respuestas: { [clave]: { status, body: { code: 'X' } } } });
    await expect(ejecutar()).rejects.toThrow(new RegExp(`HTTP ${status}`));
  });

  it('si el cliente no queda «aceptado» lanza el error', async () => {
    const { ejecutar } = armar({ respuestas: { 'POST /reporte-inicial/responder': { status: 200, body: { resultado: 'con_discrepancia' } } } });
    await expect(ejecutar()).rejects.toThrow(/No se pudo aceptar el reporte/);
  });
});
