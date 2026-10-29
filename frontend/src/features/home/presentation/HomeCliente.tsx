import { useRouter, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores } from '@/core/ui/tema';
import { useChatNotificaciones } from '@/features/chat/application/ChatNotificacionesContext';
import { ChatbotWidget } from '@/features/chatbot/presentation/ChatbotWidget';
import { usePendientesReporte } from '@/features/reporte-inicial/application/usePendientesReporte';
import { useNotificacionesReporte } from '@/features/reporte-inicial/application/NotificacionesReporteContext';
import { useRecordatorioReporte } from '@/features/reporte-inicial/application/useRecordatorioReporte';
import { BannerReportePendiente } from '@/features/reporte-inicial/presentation/BannerReportePendiente';
import { useHomeCliente } from '../application/useHomeCliente';
import { BannerSuperior } from './BannerSuperior';
import { CarruselServicios } from './CarruselServicios';
import { EncabezadoHome } from './EncabezadoHome';
import { ANCHO_MAXIMO, MARGEN_LATERAL } from './medidas';
import { SelectorVehiculo } from './SelectorVehiculo';

// Pantalla de inicio del cliente (HU36). Está hecha de secciones independientes, cada una con su carga, su error y su
// «Reintentar»: encabezado, banner superior, selector de vehículo y carrusel de servicios. Todo dato sale de datos
// Marca, saludo personalizado, acceso a notificaciones y al perfil, tarjeta destacada según el estado de los
// servicios activos, accesos rápidos a solicitar y escanear tarjeta y accesos a catálogo y vehículos. Solo datos
// reales; lo que no tiene fuente (conductor, ETA, rastreo, contador de notificaciones, ubicaciones guardadas) son
// espacios opcionales que no se pintan mientras no lleguen (ver «Puntos de extensión» en el README de la HU).
export function HomeCliente() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const home = useHomeCliente();
  // HU15: reporte del estado del vehículo esperando la respuesta del cliente (banner) y recordatorio cada 10 minutos con la app abierta.
  const { pendientes } = usePendientesReporte(true);
  // La campana cuenta los mensajes del chat y las notificaciones del reporte no leídas (HU15).
  const { conteoNoLeidas } = useChatNotificaciones();
  const { noLeidas: noLeidasReporte } = useNotificacionesReporte();
  const abrirReporte = useCallback((servicioId: string) => router.push(`/servicios/${encodeURIComponent(servicioId)}/reporte` as Href), [router]);
  useRecordatorioReporte(pendientes.length > 0, abrirReporte);

  return (
    <View style={styles.raiz}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={home.refrescando} onRefresh={() => void home.refrescar()} colors={[colores.azul]} tintColor={colores.azul} />}
      >
        <View style={styles.columna}>
          <EncabezadoHome
            pendientes={conteoNoLeidas + noLeidasReporte}
            saludo={home.saludo}
            iniciales={home.iniciales}
            onCampana={() => router.push('/notificaciones' as Href)}
            onAvatar={() => router.navigate('/perfil' as Href)}
          />

          <View style={[styles.cuerpo, { paddingBottom: insets.bottom + 88 }]}>
            <BannerReportePendiente pendiente={pendientes[0] ?? null} onAbrir={() => pendientes[0] && abrirReporte(pendientes[0].servicioId)} />

            <BannerSuperior
              estado={home.servicios.estado}
              onReintentar={() => void home.servicios.reintentar()}
              onSolicitar={() => router.push('/solicitar' as Href)}
              onAbrirServicio={(id) => router.push(`/servicios/${encodeURIComponent(id)}` as Href)}
              onVerActivos={() => router.push('/servicios' as Href)}
            />

            <SelectorVehiculo
              estado={home.vehiculos.estado}
              onReintentar={() => void home.vehiculos.reintentar()}
              seleccionado={home.vehiculos.seleccionado}
              onElegir={home.vehiculos.elegir}
              onAgregar={() => router.push('/escanear-tarjeta' as never)}
            />

            <CarruselServicios
              estado={home.catalogo.estado}
              onReintentar={() => void home.catalogo.reintentar()}
              destacadoId={home.catalogo.destacado?.id ?? null}
              solicitarDeshabilitado={home.solicitarDeshabilitado}
              onSolicitar={home.solicitar}
              onVerTodos={() => router.push('/solicitar' as Href)}
            />
          </View>
        </View>
      </ScrollView>

      <ChatbotWidget />
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: colores.fondo },
  contenido: { flexGrow: 1 },
  // En pantallas anchas el contenido se centra con un ancho máximo.
  columna: { width: '100%', maxWidth: ANCHO_MAXIMO, alignSelf: 'center' },
  cuerpo: { paddingHorizontal: MARGEN_LATERAL, paddingTop: 16, gap: 20 },
});
