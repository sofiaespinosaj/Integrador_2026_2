import React, { useRef, useImperativeHandle, forwardRef, useMemo, useEffect } from 'react';
import { StyleSheet, View, Platform, ActivityIndicator, Text } from 'react-native';
// @ts-ignore
import { WebView } from 'react-native-webview';
import { colores } from '@/core/ui/tema';

export interface MapaPinFijoProps {
  onCoordenadas?: (coords: { latitud: number; longitud: number }) => void;
  latitudInicial?: number;
  longitudInicial?: number;
}

export interface MapaPinFijoRef {
  moverA: (latitud: number, longitud: number) => void;
}

function generarHtmlLeaflet(latInicial: number, lngInicial: number): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Mapa Pin Fijo</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      background: #E4ECF5;
      overflow: hidden;
      touch-action: none;
      position: relative;
    }
    #map {
      width: 100%;
      height: 100%;
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
    }
    
    /* El pin fijo siempre calibrado con la punta exacta en el centro */
    .pin-fijo {
      position: absolute;
      top: 50%;
      left: 50%;
      /* La aguja física del SVG está exactamente en Y=21 de un viewBox de 24 (87.5% de la altura).
         Al trasladar en -87.5%, la punta descansa exactamente en top: 50%, left: 50% */
      transform: translate(-50%, -87.5%);
      z-index: 1000;
      pointer-events: none;
      filter: drop-shadow(0 3px 6px rgba(0,0,0,0.35));
    }

    /* Controles compactos */
    .leaflet-control-zoom {
      border: none !important;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15) !important;
      border-radius: 8px !important;
      overflow: hidden;
      margin-top: 16px !important;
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
      display: none !important;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  
  <!-- Imagen del pin flotante: aguja con punta en x=12, y=21 -->
  <svg class="pin-fijo" width="40" height="40" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M12 21C16 16.8 19 12.8 19 9C19 5.13401 15.866 2 12 2C8.13401 2 5 5.13401 5 9C5 12.8 8 16.8 12 21Z" fill="#D32F2F" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="12" cy="9" r="3" fill="#FFFFFF"/>
  </svg>

  <script>
    var map = L.map('map', {
      zoomControl: true,
      maxBoundsViscosity: 1.0
    }).setView([${latInicial}, ${lngInicial}], 15);

    // Restringir a Manizales y su área metropolitana
    var maxBounds = L.latLngBounds([[4.90, -75.70], [5.25, -75.35]]);
    map.setMaxBounds(maxBounds);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    function sincronizarTamano() {
      if (map) {
        map.invalidateSize({ pan: false });
      }
    }

    // ResizeObserver para mantener Leaflet alineado con el layout del contenedor
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function() {
        sincronizarTamano();
      });
      var mapEl = document.getElementById('map');
      if (mapEl) ro.observe(mapEl);
    }
    window.addEventListener('resize', sincronizarTamano);
    setTimeout(sincronizarTamano, 200);
    setTimeout(sincronizarTamano, 500);

    // Cálculo matemático: coordenadas del píxel EXACTO donde apunta la aguja del pin
    function obtenerCoordenadasDelPin() {
      var mapEl = document.getElementById('map');
      var pinEl = document.querySelector('.pin-fijo');
      if (!mapEl || !pinEl) return map.getCenter();

      sincronizarTamano();

      var mapRect = mapEl.getBoundingClientRect();
      var pinRect = pinEl.getBoundingClientRect();

      // Centro horizontal del pin y punta física de la aguja (87.5% de su altura)
      var puntaX = (pinRect.left + pinRect.width / 2) - mapRect.left;
      var puntaY = (pinRect.top + pinRect.height * (21 / 24)) - mapRect.top;

      return map.containerPointToLatLng(L.point(puntaX, puntaY));
    }

    function reportarCoordenadas() {
      var coords = obtenerCoordenadasDelPin();
      var payload = JSON.stringify({
        tipo: 'COORDS',
        latitud: coords.lat,
        longitud: coords.lng
      });
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(payload);
      } else if (window.parent) {
        window.parent.postMessage(payload, '*');
      }
    }

    // Reportar inicialmente tras sincronizar el tamaño
    setTimeout(function() {
      sincronizarTamano();
      reportarCoordenadas();
    }, 400);

    map.on('moveend', function() {
      reportarCoordenadas();
    });

    // Recibir mensajes desde React Native (mover cámara)
    function procesarMensaje(data) {
      try {
        var msg = typeof data === 'string' ? JSON.parse(data) : data;
        if (msg.tipo === 'MOVER_A') {
          sincronizarTamano();
          map.flyTo([msg.latitud, msg.longitud], 16, { animate: true, duration: 1.0 });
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

export const MapaPinFijo = forwardRef<MapaPinFijoRef, MapaPinFijoProps>(
  function MapaPinFijo({ onCoordenadas, latitudInicial = 5.0689, longitudInicial = -75.5173 }, ref) {
    const webViewRef = useRef<WebView>(null);
    // Guardar las coordenadas de montaje para no regenerar el HTML en re-renders subsecuentes
    const coordsMontajeRef = useRef({
      lat: latitudInicial ?? 5.0689,
      lng: longitudInicial ?? -75.5173,
    });

    useImperativeHandle(ref, () => ({
      moverA: (latitud: number, longitud: number) => {
        const payload = JSON.stringify({ tipo: 'MOVER_A', latitud, longitud });
        if (Platform.OS === 'web') {
          if (typeof window !== 'undefined') {
            const iframe = document.getElementById('mapa-iframe') as HTMLIFrameElement;
            iframe?.contentWindow?.postMessage(payload, '*');
          }
        } else {
          webViewRef.current?.postMessage(payload);
        }
      },
    }));

    // El HTML base se memoiza sin dependencias para que el WebView NO se recargue
    // al cambiar las coordenadas en el estado padre. Las actualizaciones de posición
    // se manejan exclusivamente a través de moverA (postMessage).
    const htmlContent = useMemo(
      () => generarHtmlLeaflet(coordsMontajeRef.current.lat, coordsMontajeRef.current.lng),
      [],
    );

    useEffect(() => {
      if (Platform.OS !== 'web') return;
      const handleWebMsg = (e: MessageEvent) => {
        try {
          const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
          if (data?.tipo === 'COORDS' && onCoordenadas) {
            onCoordenadas({ latitud: data.latitud, longitud: data.longitud });
          }
        } catch {}
      };
      window.addEventListener('message', handleWebMsg);
      return () => window.removeEventListener('message', handleWebMsg);
    }, [onCoordenadas]);

    if (Platform.OS === 'web') {
      return (
        <View style={styles.contenedor}>
          {/* @ts-ignore */}
          <iframe
            id="mapa-iframe"
            srcDoc={htmlContent}
            style={{ width: '100%', height: '100%', border: 'none' }}
            title="Mapa Pin Fijo"
          />
        </View>
      );
    }

    return (
      <View style={styles.contenedor}>
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: htmlContent }}
          style={styles.webview}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          scrollEnabled={false}
          nestedScrollEnabled={true}
          bounces={false}
          overScrollMode="never"
          startInLoadingState={true}
          onMessage={(e: any) => {
            try {
              const msg = JSON.parse(e.nativeEvent.data);
              if (msg.tipo === 'COORDS' && onCoordenadas) {
                onCoordenadas({ latitud: msg.latitud, longitud: msg.longitud });
              }
            } catch (err) {}
          }}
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
    flex: 1,
    minHeight: 250,
    backgroundColor: '#E4ECF5',
    borderRadius: 8,
    overflow: 'hidden',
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
    zIndex: 10,
  },
  textoCargando: {
    fontSize: 12,
    color: colores.textoSuave,
    fontWeight: '600',
  },
});
