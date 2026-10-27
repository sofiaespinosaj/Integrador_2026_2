import { useState, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter, useFocusEffect, type Href } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores } from '@/core/ui/tema';
import { pqrsApi } from '@/features/pqrs/infrastructure/pqrsApi';
import {
  ETIQUETAS_ESTADO_PQRS,
  ETIQUETAS_TIPO_PQRS,
  type PqrsItem,
} from '@/features/pqrs/domain/tipos';

export default function MisPqrsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<PqrsItem[]>([]);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<'todas' | 'pendientes' | 'resueltas'>('todas');

  const cargar = useCallback(async () => {
    try {
      const data = await pqrsApi.misPqrs();
      setItems(data);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'No se pudieron cargar las PQRS');
    } finally {
      setCargando(false);
      setRefrescando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar])
  );

  const onRefresh = () => {
    setRefrescando(true);
    cargar();
  };

  const itemsFiltrados = items.filter((item) => {
    if (filtro === 'pendientes') return item.estado === 'abierto' || item.estado === 'en_proceso';
    if (filtro === 'resueltas') return item.estado === 'resuelto' || item.estado === 'cerrado';
    return true;
  });

  const formatearFecha = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  return (
    <FondoLavado
      titulo="Mis PQRS"
      subtitulo="Peticiones, Quejas, Reclamos y Sugerencias"
      onVolver={() => router.replace('/(app)/perfil' as Href)}
      encabezadoFijo
    >
      {/* Botón para radicar nueva */}
      <Pressable
        style={styles.botonNuevo}
        onPress={() => router.push('/pqrs/nueva' as Href)}
        accessibilityRole="button"
        accessibilityLabel="Radicar nueva PQRS"
      >
        <View style={styles.iconoNuevoContenedor}>
          <MaterialCommunityIcons name="plus-circle" size={24} color={colores.blanco} />
        </View>
        <View style={styles.textoNuevoContenedor}>
          <Text style={styles.textoNuevoTitulo}>Radicar nueva PQRS</Text>
          <Text style={styles.textoNuevoSub}>Te responderemos en un plazo máximo legal</Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={24} color={colores.blanco} />
      </Pressable>

      {/* Tabs de filtro */}
      <View style={styles.contenedorFiltros}>
        <Pressable
          style={[styles.tabFiltro, filtro === 'todas' && styles.tabFiltroActivo]}
          onPress={() => setFiltro('todas')}
        >
          <Text style={[styles.tabFiltroTexto, filtro === 'todas' && styles.tabFiltroTextoActivo]}>
            Todas ({items.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tabFiltro, filtro === 'pendientes' && styles.tabFiltroActivo]}
          onPress={() => setFiltro('pendientes')}
        >
          <Text style={[styles.tabFiltroTexto, filtro === 'pendientes' && styles.tabFiltroTextoActivo]}>
            En gestión
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tabFiltro, filtro === 'resueltas' && styles.tabFiltroActivo]}
          onPress={() => setFiltro('resueltas')}
        >
          <Text style={[styles.tabFiltroTexto, filtro === 'resueltas' && styles.tabFiltroTextoActivo]}>
            Respondidas
          </Text>
        </Pressable>
      </View>

      {cargando ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azul} />
          <Text style={styles.textoCargando}>Cargando radicados...</Text>
        </View>
      ) : error ? (
        <View style={styles.centro}>
          <MaterialCommunityIcons name="alert-circle-outline" size={40} color={colores.error} />
          <Text style={styles.textoError}>{error}</Text>
          <Pressable style={styles.botonReintentar} onPress={cargar}>
            <Text style={styles.textoReintentar}>Reintentar</Text>
          </Pressable>
        </View>
      ) : itemsFiltrados.length === 0 ? (
        <View style={styles.vacioContenedor}>
          <View style={styles.vacioIcono}>
            <MaterialCommunityIcons name="inbox-outline" size={48} color={colores.azulMedio} />
          </View>
          <Text style={styles.vacioTitulo}>No tienes PQRS {filtro !== 'todas' ? 'en esta categoría' : 'radicadas'}</Text>
          <Text style={styles.vacioSub}>
            Si tienes alguna inconformidad, duda o sugerencia sobre nuestro servicio, puedes radicarla aquí.
          </Text>
          <Pressable
            style={styles.botonVacioNuevo}
            onPress={() => router.push('/pqrs/nueva' as Href)}
            accessibilityRole="button"
            accessibilityLabel="Radicar solicitud de PQRS ahora"
          >
            <MaterialCommunityIcons name="plus" size={18} color={colores.blanco} />
            <Text style={styles.textoBotonVacioNuevo}>Radicar solicitud ahora</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={itemsFiltrados}
          keyExtractor={(item) => item.id}
          scrollEnabled={false}
          refreshControl={<RefreshControl refreshing={refrescando} onRefresh={onRefresh} />}
          renderItem={({ item }) => {
            const infoTipo = ETIQUETAS_TIPO_PQRS[item.tipo] || { titulo: item.tipo, color: colores.azul };
            const infoEstado = ETIQUETAS_ESTADO_PQRS[item.estado] || {
              texto: item.estado,
              color: colores.texto,
              bg: colores.espuma,
            };

            return (
              <Pressable
                style={styles.tarjetaPqrs}
                onPress={() => router.push(`/pqrs/${item.id}` as Href)}
                accessibilityRole="button"
                accessibilityLabel={`Ver radicado ${item.radicado}`}
              >
                <View style={styles.tarjetaEncabezado}>
                  <View style={styles.filaRadicado}>
                    <Text style={styles.radicadoNumero}>Radicado #{item.radicado}</Text>
                    <View style={[styles.badgeTipo, { borderColor: infoTipo.color }]}>
                      <Text style={[styles.badgeTipoTexto, { color: infoTipo.color }]}>
                        {infoTipo.titulo}
                      </Text>
                    </View>
                  </View>
                  <View style={[styles.badgeEstado, { backgroundColor: infoEstado.bg }]}>
                    <Text style={[styles.badgeEstadoTexto, { color: infoEstado.color }]}>
                      {infoEstado.texto}
                    </Text>
                  </View>
                </View>

                <Text style={styles.asuntoTexto} numberOfLines={2}>
                  {item.asunto}
                </Text>

                <Text style={styles.descripcionCorta} numberOfLines={2}>
                  {item.descripcion}
                </Text>

                <View style={styles.tarjetaPie}>
                  <View style={styles.filaFecha}>
                    <MaterialCommunityIcons name="calendar-outline" size={14} color={colores.textoSuave} />
                    <Text style={styles.fechaTexto}>{formatearFecha(item.created_at)}</Text>
                  </View>

                  {item.respuesta_admin ? (
                    <View style={styles.indicadorRespuesta}>
                      <MaterialCommunityIcons name="comment-check" size={14} color="#15803d" />
                      <Text style={styles.textoRespuesta}>Respuesta disponible</Text>
                    </View>
                  ) : (
                    <View style={styles.filaFecha}>
                      <MaterialCommunityIcons name="chevron-right" size={18} color={colores.textoSuave} />
                    </View>
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  botonNuevo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.azulProfundo,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    elevation: 3,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  iconoNuevoContenedor: {
    marginRight: 12,
  },
  textoNuevoContenedor: {
    flex: 1,
  },
  textoNuevoTitulo: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.blanco,
  },
  textoNuevoSub: {
    fontSize: 12,
    color: '#BAE6FD',
    marginTop: 2,
  },
  contenedorFiltros: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tabFiltro: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabFiltroActivo: {
    backgroundColor: colores.blanco,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  tabFiltroTexto: {
    fontSize: 13,
    fontWeight: '600',
    color: colores.textoSuave,
  },
  tabFiltroTextoActivo: {
    color: colores.azulProfundo,
    fontWeight: '700',
  },
  tarjetaPqrs: {
    backgroundColor: colores.blanco,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colores.borde,
    padding: 16,
    marginBottom: 12,
    elevation: 1,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  tarjetaEncabezado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  filaRadicado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  radicadoNumero: {
    fontSize: 14,
    fontWeight: '800',
    color: colores.azulProfundo,
  },
  badgeTipo: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeTipoTexto: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  badgeEstado: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeEstadoTexto: {
    fontSize: 11,
    fontWeight: '700',
  },
  asuntoTexto: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.texto,
    marginBottom: 4,
  },
  descripcionCorta: {
    fontSize: 13,
    color: colores.textoSuave,
    lineHeight: 18,
    marginBottom: 12,
  },
  tarjetaPie: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  filaFecha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fechaTexto: {
    fontSize: 12,
    color: colores.textoSuave,
  },
  indicadorRespuesta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  textoRespuesta: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803d',
  },
  centro: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoCargando: {
    marginTop: 10,
    fontSize: 13,
    color: colores.textoSuave,
  },
  textoError: {
    marginTop: 8,
    fontSize: 14,
    color: colores.error,
    textAlign: 'center',
  },
  botonReintentar: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: colores.espuma,
    borderRadius: 8,
  },
  textoReintentar: {
    color: colores.azulProfundo,
    fontWeight: '700',
  },
  vacioContenedor: {
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  vacioIcono: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  vacioTitulo: {
    fontSize: 17,
    fontWeight: '700',
    color: colores.texto,
    textAlign: 'center',
    marginBottom: 8,
  },
  vacioSub: {
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 18,
  },
  botonVacioNuevo: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colores.azul,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
  },
  textoBotonVacioNuevo: {
    color: colores.blanco,
    fontWeight: '700',
    fontSize: 14,
  },
});
