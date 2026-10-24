import React, { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { StyleSheet, View, Platform, ActivityIndicator, Text } from 'react-native';
// @ts-ignore
import { WebView } from 'react-native-webview';
import { colores } from '@/core/ui/tema';

export interface DestinoMapa {
  latitud: number;
  longitud: number;
  titulo?: string;
  tipo?: 'recogida' | 'lavadero' | 'entrega';
}

export interface MapaRealLeafletProps {
  latitud: number;
  longitud: number;
  precision?: number;
  destino?: DestinoMapa | null;
  activo?: boolean;
}

export interface MapaRealLeafletRef {
  centrarUbicacion: () => void;
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function generarHtmlLeaflet(
  lat: number,
  lng: number,
  precision: number = 20,
  destino: DestinoMapa | null = null,
): string {
  const destinoSanitizado = destino
    ? {
        ...destino,
        titulo: destino.titulo ? escaparHtml(destino.titulo) : 'Destino',
      }
    : null;
  const destinoJson = destinoSanitizado ? JSON.stringify(destinoSanitizado) : 'null';

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Mapa Conductor</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { width: 100%; height: 100%; background: #E4ECF5; overflow: hidden; }
    
    /* Pulso animado para el marcador del conductor */
    .marcador-conductor-wrap {
      position: relative;
      width: 32px;
      height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .pulso-radar {
      position: absolute;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: rgba(21, 101, 192, 0.35);
      animation: pulso 2s infinite ease-out;
    }
    .punto-conductor {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #1565C2;
      border: 3px solid #ffffff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.35);
      z-index: 2;
    }
    @keyframes pulso {
      0% { transform: scale(0.6); opacity: 0.9; }
      100% { transform: scale(2.4); opacity: 0; }
    }

    /* Estilo del pin de destino */
    .pin-destino {
      background: #008537;
      color: #fff;
      padding: 4px 8px;
      border-radius: 12px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 11px;
      font-weight: 700;
      box-shadow: 0 2px 6px rgba(0,0,0,0.25);
      border: 2px solid #fff;
      white-space: nowrap;
    }

    /* Controles de zoom compactos */
    .leaflet-control-zoom {
      border: none !important;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15) !important;
      border-radius: 8px !important;
      overflow: hidden;
    }
    .leaflet-control-zoom a {
      background-color: #ffffff !important;
      color: #1A2530 !important;
      width: 30px !important;
      height: 30px !important;
      line-height: 30px !important;
      font-size: 15px !important;
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      background: rgba(255,255,255,0.7) !important;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var currentLat = ${lat};
    var currentLng = ${lng};
    var precision = ${precision};
    var destinoInicial = ${destinoJson};

    var map = L.map('map', {
      zoomControl: true,
      attributionControl: true
    }).setView([currentLat, currentLng], 16);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    // Ícono del conductor personalizado
    var conductorIcon = L.divIcon({
      className: 'custom-conductor-icon',
      html: '<div class="marcador-conductor-wrap"><div class="pulso-radar"></div><div class="punto-conductor"></div></div>',
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    var conductorMarker = L.marker([currentLat, currentLng], { icon: conductorIcon }).addTo(map);
    
    var accuracyCircle = L.circle([currentLat, currentLng], {
      radius: precision,
      color: '#1565C2',
      weight: 1,
      fillColor: '#1565C2',
      fillOpacity: 0.1
    }).addTo(map);

    var destinoMarker = null;
    if (destinoInicial && destinoInicial.latitud && destinoInicial.longitud) {
      var destinoIcon = L.divIcon({
        className: 'custom-destino-icon',
        html: '<div class="pin-destino">📍 ' + (destinoInicial.titulo || 'Destino') + '</div>',
        iconSize: [100, 24],
        iconAnchor: [50, 12]
      });
      destinoMarker = L.marker([destinoInicial.latitud, destinoInicial.longitud], { icon: destinoIcon }).addTo(map);
      
      var bounds = L.latLngBounds([
        [currentLat, currentLng],
        [destinoInicial.latitud, destinoInicial.longitud]
      ]);
      map.fitBounds(bounds, { padding: [40, 40] });
    }

    function procesarMensaje(data) {
      try {
        var msg = typeof data === 'string' ? JSON.parse(data) : data;
        if (msg.tipo === 'ACTUALIZAR_UBICACION') {
          currentLat = msg.latitud;
          currentLng = msg.longitud;
          if (conductorMarker) {
            conductorMarker.setLatLng([currentLat, currentLng]);
          }
          if (accuracyCircle) {
            accuracyCircle.setLatLng([currentLat, currentLng]);
            if (msg.precision) accuracyCircle.setRadius(msg.precision);
          }
        } else if (msg.tipo === 'CENTRAR') {
          map.flyTo([currentLat, currentLng], 16, { animate: true, duration: 1.0 });
        }
      } catch (err) {}
    }

    window.addEventListener('message', function(e) { procesarMensaje(e.data); });
    document.addEventListener('message', function(e) { procesarMensaje(e.data); });
  </script>
</body>
</html>
  `;
}

export const MapaRealLeaflet = forwardRef<MapaRealLeafletRef, MapaRealLeafletProps>(
  function MapaRealLeaflet({ latitud, longitud, precision = 20, destino = null, activo = true }, ref) {
    const webViewRef = useRef<WebView<object>>(null);

    useImperativeHandle(ref, () => ({
      centrarUbicacion: () => {
        const payload = JSON.stringify({ tipo: 'CENTRAR' });
        if (Platform.OS === 'web') {
          window.postMessage(payload, '*');
        } else {
          webViewRef.current?.postMessage(payload);
        }
      },
    }));

    // Actualizar coordenadas sin recargar el WebView
    useEffect(() => {
      if (!activo) return;
      const payload = JSON.stringify({
        tipo: 'ACTUALIZAR_UBICACION',
        latitud,
        longitud,
        precision,
      });

      if (Platform.OS === 'web') {
        window.postMessage(payload, '*');
      } else {
        webViewRef.current?.postMessage(payload);
      }
    }, [latitud, longitud, precision, activo]);

    const htmlContent = generarHtmlLeaflet(latitud, longitud, precision, destino);

    if (Platform.OS === 'web') {
      return (
        <View style={styles.contenedor}>
          {/* Fallback transparente con iframe para Web */}
          {/* @ts-ignore */}
          <iframe
            srcDoc={htmlContent}
            style={{ width: '100%', height: '100%', border: 'none' }}
            title="Mapa Conductor"
          />
        </View>
      );
    }

    return (
      <View style={styles.contenedor}>
        <WebView<object>
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: htmlContent }}
          style={styles.webview}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          startInLoadingState={true}
          renderLoading={() => (
            <View style={styles.cargando}>
              <ActivityIndicator size="small" color={colores.azul} />
              <Text style={styles.textoCargando}>Cargando mapa...</Text>
            </View>
          )}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  contenedor: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#E4ECF5',
  },
  webview: {
    flex: 1,
    backgroundColor: '#E4ECF5',
  },
  cargando: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#E4ECF5',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  textoCargando: {
    fontSize: 12,
    color: colores.textoSuave,
    fontWeight: '600',
  },
});
