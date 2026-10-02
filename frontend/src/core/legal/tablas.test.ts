import { describe, expect, it } from 'vitest';
import { columnasDeTabla, type NodoMarkdown } from './tablas';

const texto = (content: string): NodoMarkdown => ({ type: 'text', content });
const celda = (tipo: 'th' | 'td', content: string): NodoMarkdown => ({ type: tipo, children: [{ type: 'textgroup', children: [texto(content)] }] });
const fila = (tipo: 'th' | 'td', ...celdas: string[]): NodoMarkdown => ({ type: 'tr', children: celdas.map((c) => celda(tipo, c)) });
const tabla = (...filas: NodoMarkdown[]): NodoMarkdown => ({
  type: 'table',
  children: [
    { type: 'thead', children: [filas[0]] },
    { type: 'tbody', children: filas.slice(1) },
  ],
});

describe('columnasDeTabla', () => {
  const datos = tabla(
    fila('th', 'Tipo de dato', 'Clientes', 'Conductores'),
    fila('td', 'Cuenta: correo, contraseña (guardada cifrada), rol, fecha y versión de las políticas aceptadas', '✔', '✔'),
  );

  it('la columna con texto largo recibe más espacio sobrante que las que solo tienen una marca', () => {
    const [dato, clientes] = columnasDeTabla(datos);
    expect(dato.peso).toBeGreaterThan(clientes.peso);
  });

  it('cada columna mide al menos lo que ocupa su palabra más larga («Conductores» no se parte)', () => {
    const [dato, clientes, conductores] = columnasDeTabla(datos);
    expect(conductores.minimo).toBeGreaterThan(clientes.minimo);
    expect(conductores.minimo).toBeGreaterThanOrEqual(11 * 7.6);
    expect(dato.minimo).toBeGreaterThanOrEqual('contraseña'.length * 7.6);
  });

  it('un texto larguísimo no se come toda la tabla (tope del peso)', () => {
    const [corta, larga, enorme] = columnasDeTabla(tabla(fila('th', 'a', 'b', 'c'), fila('td', 'x '.repeat(10).trim(), 'x '.repeat(60).trim(), 'x '.repeat(200).trim())));
    expect(larga.peso).toBe(enorme.peso);
    expect(larga.peso / corta.peso).toBeLessThan(3);
  });

  it('usa la fila más larga de cada columna', () => {
    const [col] = columnasDeTabla(tabla(fila('th', 'x'), fila('td', 'x'.repeat(64)), fila('td', 'x'.repeat(4))));
    expect(col.peso).toBe(8);
  });

  it('una tabla sin filas no da columnas', () => {
    expect(columnasDeTabla({ type: 'table', children: [] })).toEqual([]);
  });
});
