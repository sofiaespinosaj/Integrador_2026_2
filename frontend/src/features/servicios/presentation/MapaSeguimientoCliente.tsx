import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { StyleSheet, View, Text, Platform, ActivityIndicator } from 'react-native';
// @ts-ignore
import { WebView } from 'react-native-webview';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { MAPBOX_CONFIG } from '@/core/config/mapbox';
import { colores, radio, tipografia } from '@/core/ui/tema';
import {
  consultarRutaMapbox,
  type RutaDirections,
} from '../infrastructure/mapbox-directions';
import {
  getTrackingServicio,
  type ServicioTrackingResponse,
} from '../infrastructure/servicios.api';

export interface MapaSeguimientoClienteProps {
  servicioId: string;
  estadoActual: string;
}

// Estados operativos donde el conductor está en movimiento sobre el mapa
const ESTADOS_EN_MOVIMIENTO = ['en_camino_recogida', 'en_camino_lavadero', 'en_camino_regreso'];

function generarHtmlTracking(token: string): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Seguimiento Mapbox</title>
  <link href="https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.css" rel="stylesheet" />
  <script src="https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { width: 100%; height: 100%; background: #E4ECF5; overflow: hidden; touch-action: none; }
    
    /* Marcador del vehículo del conductor con pulso radar */
    .driver-marker {
      width: 44px;
      height: 44px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    }
    .driver-pulse {
      position: absolute;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: rgba(2, 132, 199, 0.25);
      animation: pulseAnim 2s infinite ease-out;
    }
    .driver-icon-box {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: #0284C7;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 4px 10px rgba(0,0,0,0.3);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      z-index: 2;
      transition: transform 0.4s ease-out;
    }
    @keyframes pulseAnim {
      0% { transform: scale(0.6); opacity: 0.9; }
      100% { transform: scale(1.6); opacity: 0; }
    }

    /* Marcador de parada fija (Recogida / Lavadero / Entrega) */
    .point-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .point-pin {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFF;
      font-weight: bold;
      border: 2px solid #FFF;
      box-shadow: 0 4px 10px rgba(0,0,0,0.25);
    }
    .point-recogida { background: #0284C7; }
    .point-lavadero { background: #0D9488; }
    .point-entrega { background: #059669; }
    .point-label {
      background: rgba(15, 23, 42, 0.85);
      color: #FFF;
      font-size: 11px;
      font-family: -apple-system, sans-serif;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 6px;
      margin-top: 4px;
      white-space: nowrap;
      box-shadow: 0 2px 6px rgba(0,0,0,0.2);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${token}';
    var map;
    var markerConductor = null;
    var markerDestino = null;
    var markerOrigen = null;
    var posAnterior = null;
    var animFrameId = null;

    try {
      map = new mapboxgl.Map({
        container: 'map',
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [-75.5173, 5.0689],
        zoom: 14,
        attributionControl: false
      });
      map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');

      map.on('load', function() {
        // Fuente y capa para la polilínea de ruta
        map.addSource('ruta-linea-src', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: [] }
          }
        });

        // Capa con sombra para contraste elegante
        map.addLayer({
          id: 'ruta-linea-casing',
          type: 'line',
          source: 'ruta-linea-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#0369A1',
            'line-width': 7,
            'line-opacity': 0.4
          }
        });

        map.addLayer({
          id: 'ruta-linea',
          type: 'line',
          source: 'ruta-linea-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#0284C7',
            'line-width': 4.5,
            'line-opacity': 0.95
          }
        });

        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ tipo: 'MAPA_LISTO' }));
        }
      });
    } catch(e) {
      console.error(e);
    }

    // Interpolación lineal suave de movimiento
    function animarMarcador(inicio, fin, duracionMs) {
      if (animFrameId) cancelAnimationFrame(animFrameId);
      var inicioTiempo = performance.now();

      // Calcular ángulo de orientación
      var dLon = fin[0] - inicio[0];
      var dLat = fin[1] - inicio[1];
      var heading = Math.atan2(dLon, dLat) * (180 / Math.PI);

      function paso(ahora) {
        var progreso = Math.min((ahora - inicioTiempo) / duracionMs, 1);
        // Función de aceleración suave (easeOutCubic)
        var t = 1 - Math.pow(1 - progreso, 3);
        var curLng = inicio[0] + (fin[0] - inicio[0]) * t;
        var curLat = inicio[1] + (fin[1] - inicio[1]) * t;

        if (markerConductor) {
          markerConductor.setLngLat([curLng, curLat]);
          var iconBox = document.getElementById('driver-icon-inner');
          if (iconBox && (Math.abs(dLon) > 0.00001 || Math.abs(dLat) > 0.00001)) {
            iconBox.style.transform = 'rotate(' + Math.round(heading) + 'deg)';
          }
        }

        if (progreso < 1) {
          animFrameId = requestAnimationFrame(paso);
        } else {
          posAnterior = fin;
        }
      }

      animFrameId = requestAnimationFrame(paso);
    }

    function procesarMensaje(raw) {
      try {
        var msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!map) return;

        if (msg.tipo === 'ACTUALIZAR_TRACKING') {
          var payload = msg.payload;

          // 1. Actualizar polilínea de la ruta
          var src = map.getSource('ruta-linea-src');
          if (src) {
            src.setData({
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: payload.coordenadasRuta || []
              }
            });
          }

          // 2. Marcador del Destino
          if (payload.destino) {
            if (!markerDestino) {
              var elDest = document.createElement('div');
              elDest.className = 'point-marker';
              elDest.innerHTML = '<div class="point-pin point-' + payload.destino.tipo + '">📍</div><div class="point-label">' + payload.destino.titulo + '</div>';
              markerDestino = new mapboxgl.Marker(elDest)
                .setLngLat([payload.destino.longitud, payload.destino.latitud])
                .addTo(map);
            } else {
              markerDestino.setLngLat([payload.destino.longitud, payload.destino.latitud]);
            }
          }

          // 3. Marcador del Conductor (con animación suave)
          if (payload.conductorPos) {
            var coordsFin = [payload.conductorPos.longitud, payload.conductorPos.latitud];
            if (!markerConductor) {
              var elCond = document.createElement('div');
              elCond.className = 'driver-marker';
              elCond.innerHTML = '<div class="driver-pulse"></div><div id="driver-icon-inner" class="driver-icon-box">🚗</div>';
              markerConductor = new mapboxgl.Marker(elCond)
                .setLngLat(coordsFin)
                .addTo(map);
              posAnterior = coordsFin;
            } else {
              animarMarcador(posAnterior || coordsFin, coordsFin, 1200);
            }
          }

          // 4. Ajustar encuadre de cámara (fitBounds)
          if (payload.bounds && payload.bounds.length === 4) {
            map.fitBounds([
              [payload.bounds[0], payload.bounds[1]],
              [payload.bounds[2], payload.bounds[3]]
            ], {
              padding: { top: 60, bottom: 60, left: 40, right: 40 },
              maxZoom: 16,
              duration: 1000
            });
          }
        }
      } catch (e) {
        console.error('Error procesando mensaje en WebView:', e);
      }
    }

    window.addEventListener('message', function(e) { procesarMensaje(e.data); });
    document.addEventListener('message', function(e) { procesarMensaje(e.data); });
  </script>
</body>
</html>
  `;
}

export function MapaSeguimientoCliente({ servicioId, estadoActual }: MapaSeguimientoClienteProps) {
  const webViewRef = useRef<WebView>(null);
  const [mapaListo, setMapaListo] = useState(false);
  const [trackingData, setTrackingData] = useState<ServicioTrackingResponse | null>(null);
  const [rutaInfo, setRutaInfo] = useState<RutaDirections | null>(null);
  const [cargandoInicial, setCargandoInicial] = useState(true);

  // Cargar datos espaciales del servicio
  const cargarTracking = useCallback(async () => {
    try {
      const data = await getTrackingServicio(servicioId);
      setTrackingData(data);
    } catch {
      // Best-effort
    } finally {
      setCargandoInicial(false);
    }
  }, [servicioId]);

  useEffect(() => {
    let cancelado = false;
    getTrackingServicio(servicioId)
      .then((data) => {
        if (!cancelado) setTrackingData(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelado) setCargandoInicial(false);
      });
    return () => {
      cancelado = true;
    };
  }, [servicioId, estadoActual]);

  // Sondeo inteligente: solo en estados de traslado activo cada 4 segundos
  useEffect(() => {
    if (!ESTADOS_EN_MOVIMIENTO.includes(estadoActual)) return;

    const interval = setInterval(() => {
      void cargarTracking();
    }, 4000);

    return () => clearInterval(interval);
  }, [estadoActual, cargarTracking]);

  // Recalcular ruta según la etapa operativa del servicio (HU12)
  useEffect(() => {
    if (!trackingData) return;

    let origenCoords: { latitud: number; longitud: number } | null = null;
    let destinoCoords: { latitud: number; longitud: number } | null = null;

    if (estadoActual === 'en_camino_recogida') {
      // Origen: ubicación del conductor -> Destino: dirección de recogida
      if (trackingData.ultimaUbicacionConductor) {
        origenCoords = trackingData.ultimaUbicacionConductor;
      }
      destinoCoords = trackingData.recogida;
    } else if (estadoActual === 'en_camino_lavadero') {
      // Origen: posición del vehículo -> Destino: lavadero aliado
      origenCoords = trackingData.recogida;
      if (trackingData.lavadero?.latitud && trackingData.lavadero?.longitud) {
        destinoCoords = {
          latitud: trackingData.lavadero.latitud,
          longitud: trackingData.lavadero.longitud,
        };
      }
    } else if (estadoActual === 'en_camino_regreso') {
      // Origen: lavadero -> Destino: dirección de entrega
      if (trackingData.lavadero?.latitud && trackingData.lavadero?.longitud) {
        origenCoords = {
          latitud: trackingData.lavadero.latitud,
          longitud: trackingData.lavadero.longitud,
        };
      }
      destinoCoords = trackingData.entrega;
    }

    let cancelado = false;
    if (origenCoords && destinoCoords) {
      void consultarRutaMapbox(origenCoords, destinoCoords).then((res) => {
        if (!cancelado && res) setRutaInfo(res);
      });
    } else {
      void Promise.resolve().then(() => {
        if (!cancelado) setRutaInfo(null);
      });
    }

    return () => {
      cancelado = true;
    };
  }, [trackingData, estadoActual]);

  // Sincronizar datos con el WebView de Mapbox
  useEffect(() => {
    if (!mapaListo || !trackingData) return;

    let destinoItem: { latitud: number; longitud: number; titulo: string; tipo: string } | null = null;
    let conductorPos: { latitud: number; longitud: number } | null = trackingData.ultimaUbicacionConductor;

    if (estadoActual === 'en_camino_recogida' || estadoActual === 'solicitado' || estadoActual === 'conductor_asignado') {
      destinoItem = {
        latitud: trackingData.recogida.latitud,
        longitud: trackingData.recogida.longitud,
        titulo: 'Punto de recogida',
        tipo: 'recogida',
      };
    } else if (estadoActual === 'en_camino_lavadero' || estadoActual === 'en_lavadero' || estadoActual === 'lavado_en_proceso' || estadoActual === 'lavado_terminado') {
      if (trackingData.lavadero?.latitud && trackingData.lavadero?.longitud) {
        destinoItem = {
          latitud: trackingData.lavadero.latitud,
          longitud: trackingData.lavadero.longitud,
          titulo: trackingData.lavadero.nombre || 'Lavadero aliado',
          tipo: 'lavadero',
        };
      }
    } else if (estadoActual === 'en_camino_regreso' || estadoActual === 'vehiculo_entregado') {
      destinoItem = {
        latitud: trackingData.entrega.latitud,
        longitud: trackingData.entrega.longitud,
        titulo: 'Punto de entrega',
        tipo: 'entrega',
      };
    }

    // Calcular límites de encuadre (bounds)
    let minLng = -75.52, minLat = 5.06, maxLng = -75.51, maxLat = 5.07;
    const puntosParaBounds: [number, number][] = [];

    if (conductorPos) puntosParaBounds.push([conductorPos.longitud, conductorPos.latitud]);
    if (destinoItem) puntosParaBounds.push([destinoItem.longitud, destinoItem.latitud]);
    if (rutaInfo?.coordenadasGeoJson) {
      rutaInfo.coordenadasGeoJson.forEach((c) => puntosParaBounds.push(c));
    }

    if (puntosParaBounds.length > 0) {
      minLng = Math.min(...puntosParaBounds.map((p) => p[0]));
      maxLng = Math.max(...puntosParaBounds.map((p) => p[0]));
      minLat = Math.min(...puntosParaBounds.map((p) => p[1]));
      maxLat = Math.max(...puntosParaBounds.map((p) => p[1]));
    }

    const payload = {
      tipo: 'ACTUALIZAR_TRACKING',
      payload: {
        coordenadasRuta: rutaInfo?.coordenadasGeoJson || [],
        conductorPos,
        destino: destinoItem,
        bounds: [minLng, minLat, maxLng, maxLat],
      },
    };

    const mensajeStr = JSON.stringify(payload);
    if (Platform.OS === 'web') {
      const iframe = document.getElementById('mapa-tracking-iframe') as HTMLIFrameElement;
      iframe?.contentWindow?.postMessage(mensajeStr, '*');
    } else {
      webViewRef.current?.postMessage(mensajeStr);
    }
  }, [mapaListo, trackingData, rutaInfo, estadoActual]);

  const html = useMemo(() => generarHtmlTracking(MAPBOX_CONFIG.accessToken), []);

  // Textos y etiquetas de la etapa según HU12
  const obtenerInfoEtapa = () => {
    switch (estadoActual) {
      case 'solicitado':
        return {
          titulo: 'Solicitud Recibida',
          subtitulo: 'Buscando el mejor conductor aliado disponible.',
          icono: 'clock-outline',
          color: '#64748B',
        };
      case 'conductor_asignado':
        return {
          titulo: 'Conductor Asignado',
          subtitulo: 'Pronto iniciará su ruta hacia tu ubicación.',
          icono: 'account-check',
          color: '#0284C7',
        };
      case 'en_camino_recogida':
        return {
          titulo: 'Conductor en Camino',
          subtitulo: rutaInfo
            ? `Llegada estimada en ${rutaInfo.duracionMinutos} min · ${(rutaInfo.distanciaMetros / 1000).toFixed(1)} km`
            : 'En ruta hacia tu vehículo.',
          icono: 'car-side',
          color: '#0284C7',
        };
      case 'inspeccion_inicial':
        return {
          titulo: 'Inspección del Vehículo',
          subtitulo: 'El conductor está registrando las fotos iniciales en tu domicilio.',
          icono: 'camera-outline',
          color: '#D97706',
        };
      case 'en_camino_lavadero':
        return {
          titulo: 'Traslado al Lavadero Aliado',
          subtitulo: rutaInfo
            ? `Hacia ${trackingData?.lavadero?.nombre || 'el lavadero'} en ~${rutaInfo.duracionMinutos} min`
            : 'En camino al establecimiento de lavado.',
          icono: 'car-arrow-right',
          color: '#0284C7',
        };
      case 'en_lavadero':
      case 'lavado_en_proceso':
        return {
          titulo: 'Vehículo en el Lavadero',
          subtitulo: `${trackingData?.lavadero?.nombre || 'Lavadero aliado'} · Lavado en proceso.`,
          icono: 'water',
          color: '#0D9488',
        };
      case 'lavado_terminado':
        return {
          titulo: 'Lavado Terminado',
          subtitulo: 'Vehículo listo. El conductor iniciará la devolución en breve.',
          icono: 'check-decagram',
          color: '#059669',
        };
      case 'en_camino_regreso':
        return {
          titulo: 'En Camino de Regreso',
          subtitulo: rutaInfo
            ? `Devolución estimada en ${rutaInfo.duracionMinutos} min · ${(rutaInfo.distanciaMetros / 1000).toFixed(1)} km`
            : 'El conductor está llevando tu vehículo de vuelta.',
          icono: 'car-back',
          color: '#059669',
        };
      case 'vehiculo_entregado':
      case 'servicio_finalizado':
        return {
          titulo: 'Vehículo Entregado',
          subtitulo: 'Servicio completado con éxito. ¡Gracias por confiar en nosotros!',
          icono: 'flag-checkered',
          color: '#059669',
        };
      default:
        return {
          titulo: 'Servicio en Curso',
          subtitulo: 'Actualizaciones de recorrido en tiempo real.',
          icono: 'map-marker',
          color: '#0284C7',
        };
    }
  };

  const etapa = obtenerInfoEtapa();
  const conductor = trackingData?.conductor;

  return (
    <View style={styles.contenedor}>
      {/* Banner flotante superior con el estado operativo de la HU12 */}
      <View style={styles.bannerEstado}>
        <View style={[styles.circuloIconoEstado, { backgroundColor: `${etapa.color}15` }]}>
          <MaterialCommunityIcons name={etapa.icono as any} size={20} color={etapa.color} />
        </View>
        <View style={styles.bloqueTextosEstado}>
          <Text style={[styles.tituloEstado, { color: etapa.color }]}>{etapa.titulo}</Text>
          <Text style={styles.subtituloEstado} numberOfLines={2}>
            {etapa.subtitulo}
          </Text>
        </View>
      </View>

      {/* Contenedor del Mapa WebGL con Mapbox */}
      <View style={styles.contenedorMapa}>
        {Platform.OS === 'web' ? (
          <iframe
            id="mapa-tracking-iframe"
            srcDoc={html}
            style={{ width: '100%', height: '100%', border: 'none' }}
            onLoad={() => setMapaListo(true)}
          />
        ) : (
          <WebView
            ref={webViewRef}
            source={{ html }}
            style={styles.webView}
            scrollEnabled={false}
            nestedScrollEnabled={false}
            onMessage={(e: any) => {
              try {
                const data = JSON.parse(e.nativeEvent.data);
                if (data.tipo === 'MAPA_LISTO') {
                  setMapaListo(true);
                }
              } catch {}
            }}
          />
        )}

        {cargandoInicial ? (
          <View style={styles.overlayCargando}>
            <ActivityIndicator size="large" color={colores.azul} />
            <Text style={styles.textoCargando}>Cargando mapa en tiempo real...</Text>
          </View>
        ) : null}
      </View>

      {/* Mini-tarjeta inferior con los datos del conductor asignado */}
      {conductor ? (
        <View style={styles.tarjetaConductor}>
          <View style={styles.avatarConductor}>
            <MaterialCommunityIcons name="account" size={24} color={colores.azul} />
          </View>
          <View style={styles.datosConductor}>
            <Text style={styles.nombreConductor}>
              {conductor.nombre} {conductor.apellido}
            </Text>
            <Text style={styles.vehiculoConductor}>
              {conductor.vehiculo
                ? `${conductor.vehiculo.marca} ${conductor.vehiculo.linea} · ${conductor.vehiculo.placa}`
                : 'Conductor Verificado'}
            </Text>
          </View>
          <View style={styles.badgeGpsEnVivo}>
            <View style={styles.puntoVerde} />
            <Text style={styles.textoGpsEnVivo}>GPS ACTIVO</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
  },
  bannerEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  circuloIconoEstado: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bloqueTextosEstado: {
    flex: 1,
  },
  tituloEstado: {
    ...tipografia.cuerpoFuerte,
    fontSize: 14.5,
    fontWeight: '700',
  },
  subtituloEstado: {
    ...tipografia.etiqueta,
    fontSize: 12.5,
    color: '#475569',
    marginTop: 2,
    lineHeight: 16,
  },
  contenedorMapa: {
    width: '100%',
    height: 260,
    backgroundColor: '#E4ECF5',
    position: 'relative',
  },
  webView: {
    flex: 1,
    backgroundColor: '#E4ECF5',
  },
  overlayCargando: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(248, 250, 252, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  textoCargando: {
    ...tipografia.etiqueta,
    color: '#475569',
    fontWeight: '600',
  },
  tarjetaConductor: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: colores.blanco,
    gap: 10,
  },
  avatarConductor: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  datosConductor: {
    flex: 1,
  },
  nombreConductor: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colores.texto,
  },
  vehiculoConductor: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#64748B',
    marginTop: 1,
  },
  badgeGpsEnVivo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  puntoVerde: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#059669',
  },
  textoGpsEnVivo: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
});
