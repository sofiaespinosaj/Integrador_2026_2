import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import {
  useChatNotificaciones,
  type NotificacionChatUI,
} from '@/features/chat/application/ChatNotificacionesContext';
import { useNotificacionesReporte } from '@/features/reporte-inicial/application/NotificacionesReporteContext';
import { useNotificacionesLavado } from '@/features/servicios/application/NotificacionesLavadoContext';
import { useRecordatorios } from '@/features/recordatorios/application/RecordatoriosContext';

export default function NotificacionesScreen() {
  const router = useRouter();
  const { notificaciones, removerNotificacionesPorServicio, recargarNotificaciones } = useChatNotificaciones();
  // HU15: el reporte del estado inicial (cliente: te enviaron el reporte; conductor: el cliente no lo aceptó). Llegan en tiempo real y no se borran.
  const { notificaciones: notificacionesReporte, recargar: recargarReporte, marcarLeida } = useNotificacionesReporte();
  // HU17: avisos del avance y terminación del lavado para el cliente
  const {
    notificaciones: notificacionesLavado,
    recargar: recargarLavado,
    marcarLeida: marcarLeidaLavado,
  } = useNotificacionesLavado();
  const {
    recordatorios,
    recargar: recargarRecordatorios,
    marcarLeido: marcarLeidoRecordatorio,
  } = useRecordatorios();
  const volver = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));

  useFocusEffect(
    useCallback(() => {
      void recargarNotificaciones();
      void recargarReporte();
      void recargarLavado();
      void recargarRecordatorios();
    }, [recargarNotificaciones, recargarReporte, recargarLavado, recargarRecordatorios]),
  );

  const alPresionarNotificacion = (item: NotificacionChatUI) => {
    removerNotificacionesPorServicio(item.servicioId);
    router.push(`/servicios/${item.servicioId}/chat` as Href);
  };

  return (
    <FondoLavado titulo="Notificaciones" subtitulo="Tus avisos de LavaCarTi" encabezadoFijo onVolver={volver}>
      {recordatorios.length === 0 && notificaciones.length === 0 && notificacionesReporte.length === 0 && notificacionesLavado.length === 0 ? (
        <View style={styles.vacio}>
          <MaterialCommunityIcons name="bell-outline" size={48} color={colores.textoSuave} />
          <Text style={styles.texto}>Aún no tienes notificaciones</Text>
        </View>
      ) : (
        <View style={styles.lista}>
          {recordatorios.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                void marcarLeidoRecordatorio(item.id);
                const rutaDestino = !item.ruta || item.ruta === '/reservar-lavado' ? '/solicitar' : item.ruta;
                router.push(rutaDestino as Href);
              }}
              style={[styles.tarjeta, item.leida && styles.tarjetaLeida]}
              accessibilityRole="button"
              accessibilityLabel={`${item.titulo}. ${item.mensaje}${item.leida ? ' Leída.' : ''}`}
            >
              <View
                style={[
                  styles.iconoContenedor,
                  styles.iconoClima,
                  item.leida && styles.iconoLeido,
                ]}
              >
                <MaterialCommunityIcons
                  name="weather-sunny"
                  size={24}
                  color={colores.blanco}
                />
              </View>
              <View style={styles.cuerpo}>
                <View style={styles.filaSuperior}>
                  <Text style={styles.nombre} numberOfLines={1}>
                    {item.titulo}
                  </Text>
                  <Text style={styles.badgeClima}>
                    {item.climaDescripcion || 'Soleado'}
                  </Text>
                </View>
                <Text style={styles.contenido}>{item.mensaje}</Text>
                <Text style={styles.subtexto}>
                  {item.leida
                    ? 'Leída · toca para reservar lavado'
                    : 'Sugerencia · toca para reservar lavado'}
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colores.textoSuave} />
            </Pressable>
          ))}
          {notificacionesLavado.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                marcarLeidaLavado(item.id);
                router.push(item.ruta as Href);
              }}
              style={[styles.tarjeta, item.leida && styles.tarjetaLeida]}
              accessibilityRole="button"
              accessibilityLabel={`${item.titulo}. ${item.texto}${item.leida ? ' Leída.' : ''}`}
            >
              <View
                style={[
                  styles.iconoContenedor,
                  item.tipo === 'lavado_terminado' ? styles.iconoVerde : styles.iconoAzul,
                  item.leida && styles.iconoLeido,
                ]}
              >
                <MaterialCommunityIcons
                  name={item.tipo === 'lavado_terminado' ? 'check-decagram' : 'water'}
                  size={24}
                  color={colores.blanco}
                />
              </View>
              <View style={styles.cuerpo}>
                <Text style={styles.nombre}>{item.titulo}</Text>
                <Text style={styles.contenido}>{item.texto}</Text>
                <Text style={styles.subtexto}>
                  {item.leida ? 'Leída · toca para abrir el detalle' : 'Nueva · toca para abrir el detalle'}
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colores.textoSuave} />
            </Pressable>
          ))}
          {notificacionesReporte.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                marcarLeida(item.id);
                router.push(item.ruta as Href);
              }}
              style={[styles.tarjeta, item.leida && styles.tarjetaLeida]}
              accessibilityRole="button"
              accessibilityLabel={`${item.titulo}. ${item.texto}${item.leida ? ' Leída.' : ''}`}
            >
              <View style={[styles.iconoContenedor, item.leida && styles.iconoLeido]}>
                <MaterialCommunityIcons name="clipboard-text-outline" size={24} color={colores.blanco} />
              </View>
              <View style={styles.cuerpo}>
                <Text style={styles.nombre}>{item.titulo}</Text>
                <Text style={styles.contenido}>{item.texto}</Text>
                <Text style={styles.subtexto}>{item.leida ? 'Leída · toca para abrir el reporte' : 'Nueva · toca para abrir el reporte'}</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colores.textoSuave} />
            </Pressable>
          ))}
          {notificaciones.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => alPresionarNotificacion(item)}
              style={styles.tarjeta}
              accessibilityRole="button"
              accessibilityLabel={`Mensaje de ${item.remitenteNombre}`}
            >
              <View style={styles.iconoContenedor}>
                <MaterialCommunityIcons name="chat-processing-outline" size={24} color={colores.blanco} />
              </View>
              <View style={styles.cuerpo}>
                <View style={styles.filaSuperior}>
                  <Text style={styles.nombre} numberOfLines={1}>
                    {item.remitenteNombre}
                  </Text>
                  <Text style={styles.rolBadge}>
                    {item.remitenteRol}
                  </Text>
                </View>
                <Text style={styles.contenido} numberOfLines={2}>
                  {item.contenido}
                </Text>
                <Text style={styles.subtexto}>
                  Toca para responder en el chat
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colores.textoSuave} />
            </Pressable>
          ))}
        </View>
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  vacio: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  texto: { ...tipografia.cuerpoFuerte, textAlign: 'center', color: colores.textoSuave },
  lista: { paddingVertical: 12, gap: 12 },
  tarjeta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  iconoContenedor: {
    width: 44,
    height: 44,
    borderRadius: radio.boton,
    backgroundColor: colores.azul,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconoAzul: { backgroundColor: colores.azul },
  iconoVerde: { backgroundColor: colores.azulProfundo },
  iconoClima: { backgroundColor: colores.azulMedio },
  tarjetaLeida: { backgroundColor: colores.fondo, borderStyle: 'dashed' },
  iconoLeido: { backgroundColor: colores.textoSuave },
  cuerpo: { flex: 1, gap: 4 },
  filaSuperior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nombre: { ...tipografia.cuerpoFuerte, color: colores.texto, flex: 1 },
  rolBadge: {
    ...tipografia.ayuda,
    color: colores.azul,
    backgroundColor: colores.espuma,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radio.campo,
  },
  badgeClima: {
    ...tipografia.ayuda,
    color: colores.azulProfundo,
    backgroundColor: colores.espuma,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radio.campo,
    fontWeight: '700',
  },
  contenido: { ...tipografia.detalle, color: colores.textoSuave },
  subtexto: { ...tipografia.ayuda, color: colores.azulMedio },
});
