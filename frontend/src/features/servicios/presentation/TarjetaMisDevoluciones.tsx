import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, type Href } from 'expo-router';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { SolicitudDevolucionRespuesta } from '../domain/devolucion';
import { formatearPesos } from '../domain/devolucion';
import { getMisDevoluciones } from '../infrastructure/servicios.api';

export function TarjetaMisDevoluciones() {
  const [devoluciones, setDevoluciones] = useState<SolicitudDevolucionRespuesta[]>([]);
  const [cargando, setCargando] = useState(false);
  const [expandido, setExpandido] = useState(false);
  const [radicadoCopiado, setRadicadoCopiado] = useState<string | null>(null);

  const cargar = useCallback(() => {
    let cancelado = false;
    setCargando(true);
    void getMisDevoluciones()
      .then((data) => {
        if (!cancelado) setDevoluciones(data ?? []);
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  useFocusEffect(cargar);

  // Si no tiene devoluciones y no está cargando, no estorba en el perfil.
  if (!cargando && devoluciones.length === 0) {
    return null;
  }

  const copiarRadicado = async (radicado: string) => {
    await Clipboard.setStringAsync(radicado);
    setRadicadoCopiado(radicado);
    setTimeout(() => setRadicadoCopiado(null), 2500);
  };

  const getBadgeEstado = (estado: string) => {
    switch (estado) {
      case 'reembolsado':
        return {
          bg: '#E8F5E9',
          color: '#2E7D32',
          icono: 'check-circle-outline' as const,
          texto: 'Reembolsado a tu cuenta',
        };
      case 'en_proceso':
        return {
          bg: '#E3F2FD',
          color: '#1565C0',
          icono: 'progress-clock' as const,
          texto: 'En proceso de transferencia',
        };
      case 'rechazado':
        return {
          bg: '#FFEBEE',
          color: '#C62828',
          icono: 'alert-circle-outline' as const,
          texto: 'Rechazado por administración',
        };
      case 'pendiente':
      default:
        return {
          bg: '#FFF8E1',
          color: '#B78103',
          icono: 'clock-outline' as const,
          texto: 'Pendiente (aprox. 15 días hábiles)',
        };
    }
  };

  return (
    <View style={styles.contenedor}>
      <Pressable
        style={[styles.encabezado, expandido && styles.encabezadoAbierto]}
        onPress={() => setExpandido((prev) => !prev)}
        accessibilityRole="button"
        accessibilityLabel={`Mis reembolsos y devoluciones, ${devoluciones.length} solicitudes`}
      >
        <View style={styles.filaTitulo}>
          <View style={styles.iconoContenedor}>
            <MaterialCommunityIcons name="cash-refund" size={22} color={colores.azul} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.titulo}>Mis Solicitudes de Reembolso</Text>
            <Text style={styles.subtitulo}>
              {devoluciones.length === 1
                ? '1 solicitud de devolución registrada'
                : `${devoluciones.length} solicitudes registradas`}
            </Text>
          </View>
          {cargando ? (
            <ActivityIndicator size="small" color={colores.azul} />
          ) : (
            <MaterialCommunityIcons
              name={expandido ? 'chevron-up' : 'chevron-down'}
              size={24}
              color={colores.textoSuave}
            />
          )}
        </View>
      </Pressable>

      {expandido && (
        <View style={styles.cuerpo}>
          {devoluciones.map((dev) => {
            const badge = getBadgeEstado(dev.estado);
            const fecha = dev.createdAt || dev.creadoAt;
            const copiado = radicadoCopiado === dev.radicado;

            return (
              <View key={dev.id} style={styles.tarjetaDevolucion}>
                {/* Cabecera del ítem: Radicado y Badge */}
                <View style={styles.filaRadicado}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.etiquetaRadicado}>Número de radicado</Text>
                    <Text style={styles.valorRadicado}>{dev.radicado}</Text>
                  </View>
                  <Pressable
                    style={styles.botonCopiar}
                    onPress={() => void copiarRadicado(dev.radicado)}
                    accessibilityRole="button"
                    accessibilityLabel={`Copiar radicado ${dev.radicado}`}
                  >
                    <MaterialCommunityIcons
                      name={copiado ? 'check' : 'content-copy'}
                      size={16}
                      color={colores.azul}
                    />
                    <Text style={styles.textoCopiar}>{copiado ? 'Copiado' : 'Copiar'}</Text>
                  </Pressable>
                </View>

                {/* Badge de estado */}
                <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                  <MaterialCommunityIcons name={badge.icono} size={16} color={badge.color} />
                  <Text style={[styles.textoBadge, { color: badge.color }]}>{badge.texto}</Text>
                </View>

                {/* Desglose de montos */}
                <View style={styles.desglose}>
                  <View style={styles.filaDato}>
                    <Text style={styles.datoEtiqueta}>Monto abonado original:</Text>
                    <Text style={styles.datoValor}>
                      {formatearPesos(dev.montoPagado ?? dev.montoAbonado)}
                    </Text>
                  </View>

                  {dev.esCancelacionTardia && dev.montoPenalizacion > 0 ? (
                    <View style={styles.filaDato}>
                      <Text style={[styles.datoEtiqueta, { color: colores.error }]}>
                        Penalización tardía ({dev.porcentajePenalizacion}%):
                      </Text>
                      <Text style={[styles.datoValor, { color: colores.error }]}>
                        −{formatearPesos(dev.montoPenalizacion)}
                      </Text>
                    </View>
                  ) : null}

                  <View style={[styles.filaDato, styles.filaTotal]}>
                    <Text style={styles.totalEtiqueta}>Total a devolver:</Text>
                    <Text style={styles.totalValor}>{formatearPesos(dev.montoADevolver)}</Text>
                  </View>
                </View>

                {fecha ? (
                  <Text style={styles.fecha}>
                    Radicada: {new Date(fecha).toLocaleDateString('es-CO', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                ) : null}

                {dev.estado === 'reembolsado' && dev.referenciaTransferencia ? (
                  <View style={{ marginTop: 8, padding: 8, backgroundColor: '#E8F5E9', borderRadius: 8 }}>
                    <Text style={{ ...tipografia.ayuda, color: '#1B5E20', fontWeight: '700' }}>
                      Comprobante / Referencia: {dev.referenciaTransferencia}
                    </Text>
                  </View>
                ) : null}

                {dev.estado === 'rechazado' && dev.motivoRechazo ? (
                  <View style={{ marginTop: 8, padding: 8, backgroundColor: '#FFEBEE', borderRadius: 8 }}>
                    <Text style={{ ...tipografia.ayuda, color: '#C62828', fontWeight: '700' }}>
                      Motivo de rechazo: {dev.motivoRechazo}
                    </Text>
                  </View>
                ) : null}

                {dev.servicioId ? (
                  <View style={{ marginTop: 10 }}>
                    <Pressable
                      style={styles.botonVerServicio}
                      onPress={() => router.push(`/servicios/${encodeURIComponent(dev.servicioId!)}` as Href)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.textoVerServicio}>Ver detalle del servicio cancelado</Text>
                      <MaterialCommunityIcons name="arrow-right" size={16} color={colores.azul} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    marginBottom: 16,
    overflow: 'hidden',
  },
  encabezado: {
    padding: 16,
    backgroundColor: colores.blanco,
  },
  encabezadoAbierto: {
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconoContenedor: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EBF3FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titulo: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  subtitulo: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    marginTop: 2,
  },
  cuerpo: {
    padding: 14,
    backgroundColor: colores.fondo,
    gap: 12,
  },
  tarjetaDevolucion: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
  filaRadicado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  etiquetaRadicado: {
    ...tipografia.etiqueta,
    color: colores.textoSuave,
  },
  valorRadicado: {
    ...tipografia.cuerpo,
    fontWeight: '700',
    color: colores.azul,
    marginTop: 2,
  },
  botonCopiar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: radio.boton,
    backgroundColor: '#EBF3FA',
  },
  textoCopiar: {
    ...tipografia.ayuda,
    color: colores.azul,
    fontWeight: '600',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: radio.boton,
    marginTop: 8,
  },
  textoBadge: {
    ...tipografia.etiqueta,
    fontWeight: '600',
  },
  desglose: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
    gap: 4,
  },
  filaDato: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  datoEtiqueta: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
  datoValor: {
    ...tipografia.ayuda,
    fontWeight: '600',
    color: colores.texto,
  },
  filaTotal: {
    marginTop: 4,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
  },
  totalEtiqueta: {
    ...tipografia.cuerpo,
    fontWeight: '700',
    color: colores.texto,
  },
  totalValor: {
    ...tipografia.cuerpo,
    fontWeight: '800',
    color: colores.azul,
  },
  fecha: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    marginTop: 8,
  },
  botonVerServicio: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
  },
  textoVerServicio: {
    ...tipografia.ayuda,
    color: colores.azul,
    fontWeight: '600',
  },
});
