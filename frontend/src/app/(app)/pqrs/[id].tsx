import { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores } from '@/core/ui/tema';
import { pqrsApi } from '@/features/pqrs/infrastructure/pqrsApi';
import {
  ETIQUETAS_ESTADO_PQRS,
  ETIQUETAS_TIPO_PQRS,
  type PqrsItem,
} from '@/features/pqrs/domain/tipos';

export default function DetallePqrsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [pqrs, setPqrs] = useState<PqrsItem | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!id) return;
    setCargando(true);
    try {
      const data = await pqrsApi.obtenerDetalle(id);
      setPqrs(data);
      setError(null);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'No se pudo cargar la PQRS');
    } finally {
      setCargando(false);
    }
  }, [id]);

  useEffect(() => {
    let montado = true;
    if (!id) return;

    pqrsApi
      .obtenerDetalle(id)
      .then((data) => {
        if (montado) {
          setPqrs(data);
          setError(null);
          setCargando(false);
        }
      })
      .catch((e: any) => {
        if (montado) {
          setError(e?.response?.data?.message || e?.message || 'No se pudo cargar la PQRS');
          setCargando(false);
        }
      });

    return () => {
      montado = false;
    };
  }, [id]);

  const formatearFecha = (iso?: string) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleDateString('es-CO', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  if (cargando) {
    return (
      <FondoLavado titulo="Detalle de PQRS" subtitulo="Consultando información" onVolver={() => router.back()} encabezadoFijo>
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azul} />
          <Text style={styles.textoCargando}>Cargando detalles...</Text>
        </View>
      </FondoLavado>
    );
  }

  if (error || !pqrs) {
    return (
      <FondoLavado titulo="Detalle de PQRS" subtitulo="Consulta de radicado" onVolver={() => router.back()} encabezadoFijo>
        <View style={styles.centro}>
          <MaterialCommunityIcons name="alert-circle-outline" size={48} color={colores.error} />
          <Text style={styles.textoError}>{error || 'PQRS no encontrada'}</Text>
          <Pressable style={styles.botonReintentar} onPress={cargar}>
            <Text style={styles.textoReintentar}>Reintentar</Text>
          </Pressable>
        </View>
      </FondoLavado>
    );
  }

  const infoTipo = ETIQUETAS_TIPO_PQRS[pqrs.tipo] || { titulo: pqrs.tipo, color: colores.azul };
  const infoEstado = ETIQUETAS_ESTADO_PQRS[pqrs.estado] || {
    texto: pqrs.estado,
    color: colores.texto,
    bg: colores.espuma,
  };

  return (
    <FondoLavado
      titulo={`Radicado #${pqrs.radicado}`}
      subtitulo={`Fecha: ${formatearFecha(pqrs.created_at)}`}
      onVolver={() => router.back()}
      encabezadoFijo
    >
      {/* Tarjeta de Estado y Tipo */}
      <View style={styles.tarjetaEstado}>
        <View style={styles.filaEstado}>
          <View style={[styles.badgeTipoGrande, { borderColor: infoTipo.color }]}>
            <Text style={[styles.badgeTipoGrandeTexto, { color: infoTipo.color }]}>
              {infoTipo.titulo}
            </Text>
          </View>

          <View style={[styles.badgeEstadoGrande, { backgroundColor: infoEstado.bg }]}>
            <Text style={[styles.badgeEstadoGrandeTexto, { color: infoEstado.color }]}>
              {infoEstado.texto}
            </Text>
          </View>
        </View>

        <Text style={styles.fechaActualizacion}>
          Última actualización: {formatearFecha(pqrs.updated_at)}
        </Text>
      </View>

      {/* Contenido de la Solicitud */}
      <View style={styles.seccionCard}>
        <Text style={styles.seccionTitulo}>Asunto</Text>
        <Text style={styles.asuntoTexto}>{pqrs.asunto}</Text>

        <View style={styles.divisor} />

        <Text style={styles.seccionTitulo}>Descripción</Text>
        <Text style={styles.descripcionTexto}>{pqrs.descripcion}</Text>

        {pqrs.servicio_id && (
          <View style={styles.cajaServicioVinculado}>
            <MaterialCommunityIcons name="car-wash" size={20} color={colores.azulProfundo} />
            <View style={{ flex: 1 }}>
              <Text style={styles.servicioVinculadoEtiqueta}>Servicio Vinculado</Text>
              <Text style={styles.servicioVinculadoId}>ID: {pqrs.servicio_id}</Text>
            </View>
          </View>
        )}
      </View>

      {/* Respuesta Oficial del Administrador */}
      {pqrs.respuesta_admin ? (
        <View style={styles.tarjetaRespuesta}>
          <View style={styles.headerRespuesta}>
            <MaterialCommunityIcons name="shield-check" size={24} color="#15803D" />
            <View style={{ flex: 1 }}>
              <Text style={styles.tituloRespuesta}>Respuesta Oficial del Administrador</Text>
              <Text style={styles.subRespuesta}>Equipo de Soporte LavaCarTi</Text>
            </View>
          </View>

          <View style={styles.cuerpoRespuesta}>
            <Text style={styles.textoRespuestaAdmin}>{pqrs.respuesta_admin}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.tarjetaPendiente}>
          <MaterialCommunityIcons name="clock-outline" size={24} color="#B45309" />
          <View style={{ flex: 1 }}>
            <Text style={styles.tituloPendiente}>Respuesta en trámite</Text>
            <Text style={styles.textoPendiente}>
              Nuestro equipo administrativo está revisando los detalles de tu solicitud.
              Recibirás la respuesta oficial en esta misma sección.
            </Text>
          </View>
        </View>
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: {
    paddingVertical: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoCargando: {
    marginTop: 10,
    fontSize: 13,
    color: colores.textoSuave,
  },
  textoError: {
    marginTop: 10,
    fontSize: 14,
    color: colores.error,
    textAlign: 'center',
  },
  botonReintentar: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: colores.espuma,
    borderRadius: 8,
  },
  textoReintentar: {
    color: colores.azulProfundo,
    fontWeight: '700',
  },

  tarjetaEstado: {
    backgroundColor: colores.blanco,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colores.borde,
    padding: 16,
    marginBottom: 14,
    elevation: 1,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  filaEstado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badgeTipoGrande: {
    borderWidth: 1.5,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeTipoGrandeTexto: {
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  badgeEstadoGrande: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  badgeEstadoGrandeTexto: {
    fontSize: 13,
    fontWeight: '800',
  },
  fechaActualizacion: {
    fontSize: 11,
    color: colores.textoSuave,
    marginTop: 4,
  },

  seccionCard: {
    backgroundColor: colores.blanco,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colores.borde,
    padding: 18,
    marginBottom: 14,
  },
  seccionTitulo: {
    fontSize: 12,
    fontWeight: '700',
    color: colores.textoSuave,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  asuntoTexto: {
    fontSize: 17,
    fontWeight: '800',
    color: colores.texto,
    lineHeight: 22,
    marginBottom: 12,
  },
  divisor: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  descripcionTexto: {
    fontSize: 14,
    color: colores.texto,
    lineHeight: 22,
  },
  cajaServicioVinculado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0F9FF',
    borderRadius: 10,
    padding: 12,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  servicioVinculadoEtiqueta: {
    fontSize: 11,
    fontWeight: '700',
    color: colores.azulProfundo,
    textTransform: 'uppercase',
  },
  servicioVinculadoId: {
    fontSize: 12,
    color: colores.texto,
    fontFamily: 'monospace',
    marginTop: 1,
  },

  // Respuesta oficial
  tarjetaRespuesta: {
    backgroundColor: '#F0FDF4',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    padding: 16,
    marginBottom: 24,
    elevation: 2,
    shadowColor: '#16A34A',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  headerRespuesta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#DCFCE7',
    paddingBottom: 10,
  },
  tituloRespuesta: {
    fontSize: 14,
    fontWeight: '800',
    color: '#15803D',
  },
  subRespuesta: {
    fontSize: 11,
    color: '#166534',
    marginTop: 1,
  },
  cuerpoRespuesta: {
    backgroundColor: colores.blanco,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  textoRespuestaAdmin: {
    fontSize: 14,
    color: colores.texto,
    lineHeight: 21,
  },

  // Pendiente
  tarjetaPendiente: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    padding: 16,
    marginBottom: 24,
  },
  tituloPendiente: {
    fontSize: 14,
    fontWeight: '700',
    color: '#B45309',
    marginBottom: 4,
  },
  textoPendiente: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 18,
  },
});
