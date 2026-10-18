import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · D13 · RH15-81 — Contrato de fuente: las notificaciones del reporte llegan en TIEMPO REAL (Supabase Realtime sobre la tabla de la migración E), se quedan en
// el apartado «Notificaciones» (al tocarlas se marcan leídas, no se borran) y cuentan en la campana solo las no leídas.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('NotificacionesReporteContext (tiempo real)', () => {
  const codigo = sinComentarios(leer('../application/NotificacionesReporteContext.tsx'));

  it('escucha los INSERT de «notificaciones» filtrados por el usuario, con su token, y lo renueva', () => {
    expect(codigo).toContain("'postgres_changes'");
    expect(codigo).toContain("table: 'notificaciones'");
    expect(codigo).toContain("event: 'INSERT'");
    expect(codigo).toContain('filter: `user_id=eq.${userId}`');
    expect(codigo).toContain('supabase.realtime.setAuth(');
    expect(codigo).toContain('alRenovarSesion(');
    expect(codigo).toContain('supabase.removeChannel(');
  });

  it('al llegar una: se agrega primero (sin duplicar) y se muestra un aviso arriba de la pantalla', () => {
    expect(codigo).toContain('leerNotificacion(payload.new)');
    expect(codigo).toContain('agregarNueva(');
    expect(codigo).toContain('<BannerNotificacionReporte');
  });

  it('la lista sale del backend y marcar leída va por el backend, sin quitarla de la lista', () => {
    expect(codigo).toContain('reporteApi.notificaciones()');
    expect(codigo).toContain('reporteApi.marcarNotificacionLeida(');
    expect(codigo).toContain('marcarLeidaEnLista(');
    expect(codigo).not.toMatch(/\.filter\(\(n\) => !n\.leida\)|\.delete\(|removerNotificacion/);
  });

  it('recarga al volver la app al frente, y sin sesión vacía todo; nada en la consola', () => {
    expect(codigo).toContain("AppState.addEventListener('change'");
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
  });
});

describe('BannerNotificacionReporte', () => {
  const codigo = sinComentarios(leer('./BannerNotificacionReporte.tsx'));

  it('es un botón accesible (≥ 44 dp) cuya etiqueta empieza por el título, se anuncia y usa el tema', () => {
    expect(codigo).toContain('accessibilityRole="button"');
    expect(codigo).toContain('accessibilityLabel={`${notificacion.titulo}. ${notificacion.texto}`}');
    expect(codigo).toContain('accessibilityLiveRegion="polite"');
    expect(codigo).toMatch(/aviso:\s*\{[^}]*minHeight:\s*(44|48|56)/);
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).toContain("from '@/core/ui/tema'");
  });
});

describe('pantalla de notificaciones', () => {
  const codigo = sinComentarios(leer('../../../app/notificaciones.tsx'));

  it('lista las del reporte desde el contexto (todas: leídas y no leídas)', () => {
    expect(codigo).toContain('useNotificacionesReporte()');
    expect(codigo).toContain('notificacionesReporte.map(');
    expect(codigo).not.toMatch(/notificacionesReporte\.filter/);
  });

  it('al tocar una: se marca leída y abre su pantalla; la leída se ve apagada', () => {
    expect(codigo).toContain('marcarLeida(item.id)');
    expect(codigo).toContain('router.push(item.ruta as Href)');
    expect(codigo).toContain('item.leida && styles.tarjetaLeida');
    expect(codigo).toContain('accessibilityLabel={`${item.titulo}. ${item.texto}${item.leida ? \' Leída.\' : \'\'}`}');
  });

  it('con notificaciones del reporte ya no dice «Aún no tienes notificaciones»', () => {
    expect(codigo).toMatch(/notificaciones\.length === 0 && notificacionesReporte\.length === 0/);
  });
});

describe('la campana cuenta las no leídas del reporte', () => {
  it('cliente: inicio suma las no leídas del reporte a los mensajes del chat', () => {
    expect(sinComentarios(leer('../../home/presentation/HomeCliente.tsx'))).toContain('pendientes={conteoNoLeidas + noLeidasReporte}');
  });

  it('conductor: el panel suma las no leídas del reporte a los mensajes del chat', () => {
    expect(sinComentarios(leer('../../conductor/presentation/PanelConductor.tsx'))).toContain('pendientes={conteoNoLeidas + noLeidasReporte}');
  });

  it('el proveedor está montado en la raíz, con la sesión disponible', () => {
    const layout = sinComentarios(leer('../../../app/_layout.tsx'));
    expect(layout).toContain('<NotificacionesReporteProvider>');
  });
});
