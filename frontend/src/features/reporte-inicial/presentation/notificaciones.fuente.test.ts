import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 — Contrato de fuente: las notificaciones del reporte aparecen en el apartado «Notificaciones» y cuentan en la campana, para el cliente y para el conductor.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('pantalla de notificaciones', () => {
  const codigo = sinComentarios(leer('../../../app/notificaciones.tsx'));

  it('muestra las notificaciones del reporte según el rol (cliente: reporte enviado; conductor: el cliente no aceptó)', () => {
    expect(codigo).toContain("user?.role === 'conductor'");
    expect(codigo).toContain('useNotificacionesReporte(esConductor)');
    expect(codigo).toContain('notificacionesReporte.map(');
  });

  it('cada una abre su pantalla del reporte y es un botón accesible cuya etiqueta empieza por el título visible', () => {
    expect(codigo).toContain('router.push(item.ruta as Href)');
    expect(codigo).toContain('accessibilityLabel={`${item.titulo}. ${item.texto}`}');
  });

  it('con notificaciones del reporte la pantalla ya no dice «Aún no tienes notificaciones»', () => {
    expect(codigo).toMatch(/notificaciones\.length === 0 && notificacionesReporte\.length === 0/);
  });

  it('se recargan al volver a la pantalla', () => {
    expect(codigo).toContain('recargarReporte()');
  });
});

describe('la campana cuenta también las del reporte', () => {
  it('cliente: inicio suma los reportes pendientes a los mensajes del chat', () => {
    const home = sinComentarios(leer('../../home/presentation/HomeCliente.tsx'));
    expect(home).toContain('pendientes={conteoNoLeidas + notificacionesCliente(pendientes).length}');
  });

  it('conductor: el panel suma los rechazos del cliente a los mensajes del chat', () => {
    const panel = sinComentarios(leer('../../conductor/presentation/PanelConductor.tsx'));
    expect(panel).toContain('pendientes={conteoNoLeidas + notificacionesConductor(avisosReporte).length}');
  });
});

describe('useNotificacionesReporte', () => {
  const hook = sinComentarios(leer('../application/useNotificacionesReporte.ts'));

  it('usa lo que ya calcula el servidor (pendientes del cliente y avisos del conductor), solo lectura', () => {
    expect(hook).toContain('reporteApi.pendientes()');
    expect(hook).toContain('reporteApi.avisos()');
    expect(hook).toContain('notificacionesCliente(');
    expect(hook).toContain('notificacionesConductor(');
    expect(hook).not.toMatch(/marcarVisto|responder|\.post\(|Date\.now/);
  });

  it('un fallo deja la lista vacía (no molesta con un error)', () => {
    expect(hook).toMatch(/catch\s*\{[\s\S]*setNotificaciones\(\[\]\)/);
  });
});
