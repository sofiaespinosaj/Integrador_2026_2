import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

describe('Notificaciones de Lavado In-App Contrato Fuente (HU17)', () => {
  const contextCodigo = leer('./NotificacionesLavadoContext.tsx');
  const bannerCodigo = leer('../presentation/BannerNotificacionLavado.tsx');
  const layoutCodigo = leer('../../../app/_layout.tsx');
  const notifScreenCodigo = leer('../../../app/notificaciones.tsx');
  const tarjetaCodigo = leer('../presentation/TarjetaServicio.tsx');

  it('el contexto NotificacionesLavadoProvider solo opera para el rol cliente', () => {
    expect(contextCodigo).toContain("user?.role === 'cliente'");
    expect(contextCodigo).toContain('export function NotificacionesLavadoProvider');
    expect(contextCodigo).toContain('export const useNotificacionesLavado');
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
    expect(tarjetaCodigo).toContain("servicio.estado === 'lavado_en_proceso'");
    expect(tarjetaCodigo).toContain("servicio.estado === 'lavado_terminado'");
    expect(tarjetaCodigo).toContain('Fotos y avances disponibles');
    expect(tarjetaCodigo).toContain('Lavado completado · Ver evidencias');
  });

  it('persistencia segura de notificaciones utiliza SecureStore sin tocar base de datos', () => {
    expect(contextCodigo).toContain('SecureStore.setItemAsync');
    expect(contextCodigo).toContain('SecureStore.getItemAsync');
    expect(contextCodigo).toContain('STORAGE_KEY');
  });
});
