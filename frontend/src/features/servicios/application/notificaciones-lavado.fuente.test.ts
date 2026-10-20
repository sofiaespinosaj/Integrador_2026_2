import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

describe('Notificaciones de Lavado In-App (HU17)', () => {
  const contextCodigo = leer('./NotificacionesLavadoContext.tsx');
  const bannerCodigo = leer('../presentation/BannerNotificacionLavado.tsx');
  const layoutCodigo = leer('../../../app/_layout.tsx');
  const notifScreenCodigo = leer('../../../app/notificaciones.tsx');
  const homeCodigo = leer('../../home/presentation/HomeCliente.tsx');

  it('el contexto NotificacionesLavadoProvider solo opera para el rol cliente', () => {
    expect(contextCodigo).toContain("user?.role === 'cliente'");
    expect(contextCodigo).toContain('export function NotificacionesLavadoProvider');
    expect(contextCodigo).toContain('export const useNotificacionesLavado');
  });

  it('detecta transiciones tanto a lavado_en_proceso como a lavado_terminado', () => {
    expect(contextCodigo).toContain("actual === 'lavado_en_proceso'");
    expect(contextCodigo).toContain("actual === 'lavado_terminado'");
    expect(contextCodigo).toContain('¡Lavado en proceso!');
    expect(contextCodigo).toContain('¡Lavado completado!');
  });

  it('guarda las notificaciones localmente con SecureStore / sessionStorage sin tocar la base de datos', () => {
    expect(contextCodigo).toContain('guardarLocales');
    expect(contextCodigo).toContain('cargarLocales');
    expect(contextCodigo).toContain('SecureStore.setItemAsync');
  });

  it('el banner BannerNotificacionLavado tiene temporizador de auto-cierre y botón de descartar', () => {
    expect(bannerCodigo).toContain('SEGUNDOS_VISIBLE');
    expect(bannerCodigo).toContain('clearTimeout');
    expect(bannerCodigo).toContain('onCerrar');
    expect(bannerCodigo).toContain('onAbrir');
  });

  it('RootLayout incluye NotificacionesLavadoProvider en el árbol de proveedores', () => {
    expect(layoutCodigo).toContain('<NotificacionesLavadoProvider>');
    expect(layoutCodigo).toContain('</NotificacionesLavadoProvider>');
  });

  it('NotificacionesScreen despliega las notificaciones de lavado con navegación a la ruta del servicio', () => {
    expect(notifScreenCodigo).toContain('useNotificacionesLavado');
    expect(notifScreenCodigo).toContain('notificacionesLavado.map');
    expect(notifScreenCodigo).toContain('marcarLeidaLavado');
    expect(notifScreenCodigo).toContain('router.push(item.ruta');
  });

  it('TarjetaServicio en Mis Servicios destaca visualmente los servicios con avances o lavado completado', () => {
    const tarjetaCodigo = leer('../presentation/TarjetaServicio.tsx');
    expect(tarjetaCodigo).toContain("servicio.estado === 'lavado_en_proceso'");
    expect(tarjetaCodigo).toContain("servicio.estado === 'lavado_terminado'");
    expect(tarjetaCodigo).toContain('Fotos y avances disponibles');
    expect(tarjetaCodigo).toContain('Lavado completado · Ver evidencias');
  });
});
