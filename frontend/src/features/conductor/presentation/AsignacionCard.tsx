// HU08 – Tarjeta de Oferta de Asignación en tiempo real con temporizador de 120 segundos.
// Cuenta regresiva automática que rechaza la oferta al expirar el tiempo.

import React, { useEffect, useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { OfertaAsignacion } from '../application/useAsignaciones';

interface AsignacionCardProps {
  oferta: OfertaAsignacion;
  onAceptar: (servicioId: string) => Promise<void> | void;
  onRechazar: (servicioId: string) => Promise<void> | void;
  cargando?: boolean;
}

const TTL_TOTAL_SEGUNDOS = 120;

export function AsignacionCard({
  oferta,
  onAceptar,
  onRechazar,
  cargando = false,
}: AsignacionCardProps) {
  // Calcular segundos iniciales si la oferta trajo timestamp de creación
  const calcularSegundosIniciales = () => {
    if (!oferta.creadoAt) return TTL_TOTAL_SEGUNDOS;
    const transcurrido = Math.floor((Date.now() - oferta.creadoAt) / 1000);
    return Math.max(0, TTL_TOTAL_SEGUNDOS - transcurrido);
  };

  const [segundos, setSegundos] = useState<number>(calcularSegundosIniciales);
  const animacionProgreso = useRef(new Animated.Value(1)).current;
  const expiradoRef = useRef(false);

  // 1. Reducir temporizador cada segundo sin efectos secundarios en el updater
  useEffect(() => {
    const intervalo = setInterval(() => {
      setSegundos((prev) => {
        if (prev <= 1) {
          clearInterval(intervalo);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(intervalo);
  }, []);

  // 2. Auto-rechazo al expirar el tiempo fuera del ciclo de renderizado de React
  useEffect(() => {
    if (segundos <= 0 && !cargando && !expiradoRef.current) {
      const timer = setTimeout(() => {
        expiradoRef.current = true;
        void onRechazar(oferta.servicioId);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [segundos, cargando, oferta.servicioId, onRechazar]);


  // Actualizar barra de progreso animada
  useEffect(() => {
    Animated.timing(animacionProgreso, {
      toValue: Math.max(0, segundos / TTL_TOTAL_SEGUNDOS),
      duration: 900,
      useNativeDriver: false,
    }).start();
  }, [segundos, animacionProgreso]);

  const minutos = Math.floor(segundos / 60);
  const segsRestantes = segundos % 60;
  const tiempoFormateado = `${minutos.toString().padStart(2, '0')}:${segsRestantes.toString().padStart(2, '0')}`;

  const esUrgente = segundos <= 25;
  const distanciaKm =
    oferta.distanciaRecogidaM >= 1000
      ? `${(oferta.distanciaRecogidaM / 1000).toFixed(1)} km`
      : `${oferta.distanciaRecogidaM} m`;

  const gananciaFormateada = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(oferta.gananciaEstimada);

  const anchoBarra = animacionProgreso.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={[styles.tarjeta, esUrgente && styles.tarjetaUrgente]}>
      {/* Barra superior de temporizador */}
      <View style={styles.barraContenedor}>
        <Animated.View
          style={[
            styles.barraProgreso,
            { width: anchoBarra },
            esUrgente && styles.barraUrgente,
          ]}
        />
      </View>

      <View style={styles.cuerpo}>
        {/* Cabecera con Badge de Oferta y Timer */}
        <View style={styles.filaCabecera}>
          <View style={styles.badgeOferta}>
            <MaterialCommunityIcons name="flash" size={14} color="#0284C7" />
            <Text style={styles.badgeTexto}>OFERTA DISPONIBLE</Text>
          </View>

          <View style={[styles.badgeTimer, esUrgente && styles.badgeTimerUrgente]}>
            <MaterialCommunityIcons
              name="clock-outline"
              size={15}
              color={esUrgente ? colores.error : colores.azul}
            />
            <Text style={[styles.timerTexto, esUrgente && styles.timerTextoUrgente]}>
              {tiempoFormateado}
            </Text>
          </View>
        </View>

        {/* Ganancia estimada prominente */}
        <View style={styles.seccionGanancia}>
          <Text style={styles.etiquetaGanancia}>Tu ganancia estimada</Text>
          <Text style={styles.montoGanancia}>{gananciaFormateada}</Text>
        </View>

        {/* Separador visual */}
        <View style={styles.separador} />

        {/* Vehículo y Cliente */}
        <View style={styles.filaVehiculo}>
          <View style={styles.placaBadge}>
            <Text style={styles.placaTexto}>
              {oferta.vehiculo.placa || 'COLOMBIA'}
            </Text>
          </View>
          <View style={styles.infoVehiculo}>
            <Text style={styles.modeloTexto} numberOfLines={1}>
              {oferta.vehiculo.marca} {oferta.vehiculo.linea}
            </Text>
            <Text style={styles.clienteTexto} numberOfLines={1}>
              Cliente: {oferta.cliente.nombre}
            </Text>
          </View>
        </View>

        {/* Detalles de Ruta y Punto de Recogida */}
        <View style={styles.seccionRuta}>
          <View style={styles.itemRuta}>
            <View style={styles.iconoPuntoRecogida}>
              <MaterialCommunityIcons name="map-marker" size={18} color="#0284C7" />
            </View>
            <View style={styles.datosPunto}>
              <Text style={styles.tituloPunto}>Punto de recogida ({distanciaKm})</Text>
              <Text style={styles.direccionTexto} numberOfLines={2}>
                {oferta.puntoRecogida.direccion}
              </Text>
            </View>
          </View>

          {oferta.tiempoEstimadoMinutos ? (
            <View style={styles.filaEta}>
              <MaterialCommunityIcons name="car-clock" size={16} color={colores.textoSuave} />
              <Text style={styles.etaTexto}>
                Tiempo estimado de llegada: ~{oferta.tiempoEstimadoMinutos} min
              </Text>
            </View>
          ) : null}
        </View>

        {/* Botones de Acción */}
        <View style={styles.filaBotones}>
          <TouchableOpacity
            style={styles.botonRechazar}
            onPress={() => {
              if (expiradoRef.current) return;
              expiradoRef.current = true;
              void onRechazar(oferta.servicioId);
            }}
            disabled={cargando}
            activeOpacity={0.7}
          >
            <Text style={styles.botonRechazarTexto}>Rechazar</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.botonAceptar, cargando && styles.botonDeshabilitado]}
            onPress={() => {
              if (expiradoRef.current) return;
              expiradoRef.current = true;
              void onAceptar(oferta.servicioId);
            }}
            disabled={cargando}
            activeOpacity={0.85}
          >
            {cargando ? (
              <ActivityIndicator size="small" color={colores.blanco} />
            ) : (
              <>
                <MaterialCommunityIcons name="check-bold" size={18} color={colores.blanco} />
                <Text style={styles.botonAceptarTexto}>Aceptar viaje</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    overflow: 'hidden',
    shadowColor: colores.azulProfundo,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
    marginBottom: 16,
  },
  tarjetaUrgente: {
    borderColor: '#FCA5A5',
  },
  barraContenedor: {
    height: 6,
    backgroundColor: '#F1F5F9',
    width: '100%',
  },
  barraProgreso: {
    height: '100%',
    backgroundColor: '#0284C7',
  },
  barraUrgente: {
    backgroundColor: colores.error,
  },
  cuerpo: {
    padding: 20,
    gap: 14,
  },
  filaCabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgeOferta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E0F2FE',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 20,
  },
  badgeTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
    letterSpacing: 0.5,
  },
  badgeTimer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colores.espuma,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  badgeTimerUrgente: {
    backgroundColor: colores.errorFondo,
    borderColor: '#FECACA',
  },
  timerTexto: {
    fontSize: 13,
    fontWeight: '800',
    color: colores.azul,
  },
  timerTextoUrgente: {
    color: colores.error,
  },
  seccionGanancia: {
    alignItems: 'flex-start',
  },
  etiquetaGanancia: {
    fontSize: 13,
    color: colores.textoSuave,
    fontWeight: '500',
  },
  montoGanancia: {
    fontSize: 28,
    fontWeight: '800',
    color: '#059669', // Verde éxito para la ganancia
    marginTop: 2,
  },
  separador: {
    height: 1,
    backgroundColor: colores.borde,
    marginVertical: 2,
  },
  filaVehiculo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  placaBadge: {
    backgroundColor: '#FEF08A', // Placa amarilla colombiana
    borderWidth: 1.5,
    borderColor: '#CA8A04',
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  placaTexto: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1C1917',
    letterSpacing: 1,
  },
  infoVehiculo: {
    flex: 1,
  },
  modeloTexto: {
    fontSize: 16,
    fontWeight: '700',
    color: colores.texto,
  },
  clienteTexto: {
    fontSize: 13,
    color: colores.textoSuave,
    marginTop: 2,
  },
  seccionRuta: {
    backgroundColor: '#F8FAFC',
    borderRadius: radio.campo,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  itemRuta: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  iconoPuntoRecogida: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  datosPunto: {
    flex: 1,
  },
  tituloPunto: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0369A1',
  },
  direccionTexto: {
    fontSize: 14,
    fontWeight: '600',
    color: colores.texto,
    marginTop: 2,
  },
  filaEta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 38,
  },
  etaTexto: {
    fontSize: 12,
    color: colores.textoSuave,
    fontWeight: '500',
  },
  filaBotones: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  botonRechazar: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: radio.boton,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  botonRechazarTexto: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  botonAceptar: {
    flex: 2,
    backgroundColor: '#0284C7',
    borderRadius: radio.boton,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  botonDeshabilitado: {
    opacity: 0.7,
  },
  botonAceptarTexto: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.blanco,
  },
});
