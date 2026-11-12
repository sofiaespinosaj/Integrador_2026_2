import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useRef, useState, useEffect } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useSolicitud } from '@/features/servicios/application/SolicitudContext';
import { useExigirSeleccion } from '@/features/servicios/application/useExigirSeleccion';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { asignarLavadero } from '@/features/lavaderos/infrastructure/lavaderos.api';
import {
  contadorIndicaciones,
  LIMITES_PROVISIONALES,
  validarDireccion,
  validarIndicaciones,
} from '@/features/servicios/domain/validaciones';
import {
  estaEnZonaCoberturaManizales,
  MENSAJE_FUERA_DE_COBERTURA,
} from '@/features/servicios/domain/cobertura';
import {
  geocodificarInversaMapbox,
  type SugerenciaDireccion,
} from '@/features/servicios/infrastructure/mapbox-geocoding';
import {
  aErrorUbicacion,
  pedirUbicacionUnaVez,
  type ErrorUbicacion,
} from '@/features/servicios/infrastructure/ubicacion';
import { BuscadorDireccionTypeahead } from '@/features/servicios/presentation/BuscadorDireccionTypeahead';
import { MapaPinFijo, type MapaPinFijoRef } from '@/features/servicios/presentation/MapaPinFijo';
import { mensajeDeError } from '@/core/api/client';

const AVISO_UBICACION = 'Mueve el mapa para ubicar el pin en el punto exacto de recogida';

// Paso 1 de la solicitud (HU14 & HU06): autocompletado con Mapbox, calibración con Pin Drop y cobertura en Manizales.
export default function DireccionScreen() {
  const router = useRouter();
  const seleccion = useExigirSeleccion();
  const { modo } = useLocalSearchParams<{ modo: 'manual' | 'express' }>();
  const { datos, actualizar } = useSolicitud();
  const { guardar: guardarLavadero } = useLavaderoAsignado();
  const mapaRef = useRef<MapaPinFijoRef>(null);

  const [direccionTocada, setDireccionTocada] = useState(false);
  const [cargandoUbicacion, setCargandoUbicacion] = useState(false);
  const [errorUbicacion, setErrorUbicacion] = useState<ErrorUbicacion | null>(null);
  const [asignando, setAsignando] = useState(false);
  const [errorAsignacion, setErrorAsignacion] = useState<string | null>(null);
  const [scrollHabilitado, setScrollHabilitado] = useState(true);
  const [fueraDeCobertura, setFueraDeCobertura] = useState(false);
  const [calibrandoPin, setCalibrandoPin] = useState(false);

  const lecturaEnCurso = useRef(false);
  const timerInversaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Evaluar cobertura cada vez que cambien las coordenadas
  useEffect(() => {
    if (datos.coordenadas) {
      const dentro = estaEnZonaCoberturaManizales(
        datos.coordenadas.latitud,
        datos.coordenadas.longitud,
      );
      const t = setTimeout(() => setFueraDeCobertura(!dentro), 0);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => setFueraDeCobertura(false), 0);
      return () => clearTimeout(t);
    }
  }, [datos.coordenadas]);

  useEffect(() => {
    return () => {
      if (timerInversaRef.current) clearTimeout(timerInversaRef.current);
    };
  }, []);

  // Calibración manual del Pin Drop estilo Rappi en el mapa interactivo
  const manejarCoordenadasMapa = useCallback(
    (coords: { latitud: number; longitud: number }) => {
      actualizar({ coordenadas: coords });

      const dentro = estaEnZonaCoberturaManizales(coords.latitud, coords.longitud);
      setFueraDeCobertura(!dentro);

      // Geocodificación inversa con debounce para actualizar la dirección legible al soltar el pin
      if (timerInversaRef.current) clearTimeout(timerInversaRef.current);
      timerInversaRef.current = setTimeout(async () => {
        setCalibrandoPin(true);
        try {
          const resultado = await geocodificarInversaMapbox(coords.latitud, coords.longitud);
          if (resultado.direccion && !resultado.direccion.startsWith('Ubicación (')) {
            actualizar({ direccion: resultado.direccion });
          }
        } catch {
          // Si falla la geocodificación inversa, se conservan las coordenadas
        } finally {
          setCalibrandoPin(false);
        }
      }, 400);
    },
    [actualizar],
  );

  if (!seleccion) return null;

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/solicitar/reservar-lavado' as Href));

  const direccionLarga = datos.direccion.trim().length > LIMITES_PROVISIONALES.direccion.max;
  const errorDireccion = direccionTocada || direccionLarga ? validarDireccion(datos.direccion) : null;
  const errorIndicaciones = validarIndicaciones(datos.indicaciones);

  const puedeContinuar =
    validarDireccion(datos.direccion) === null &&
    errorIndicaciones === null &&
    datos.coordenadas !== null &&
    !fueraDeCobertura &&
    !asignando;

  // Selección desde el autocompletado Mapbox Typeahead
  const manejarSeleccionSugerencia = (sugerencia: SugerenciaDireccion) => {
    setDireccionTocada(true);
    actualizar({
      direccion: sugerencia.textoPrincipal,
      coordenadas: sugerencia.coordenadas,
    });

    const dentro = estaEnZonaCoberturaManizales(
      sugerencia.coordenadas.latitud,
      sugerencia.coordenadas.longitud,
    );
    setFueraDeCobertura(!dentro);

    mapaRef.current?.moverA(
      sugerencia.coordenadas.latitud,
      sugerencia.coordenadas.longitud,
    );
  };

  // Lectura GPS única solicitada por el usuario
  const usarUbicacion = async () => {
    if (lecturaEnCurso.current) return;
    lecturaEnCurso.current = true;
    setCargandoUbicacion(true);
    setErrorUbicacion(null);
    try {
      const coords = await pedirUbicacionUnaVez();
      actualizar({ coordenadas: coords });
      mapaRef.current?.moverA(coords.latitud, coords.longitud);

      const dentro = estaEnZonaCoberturaManizales(coords.latitud, coords.longitud);
      setFueraDeCobertura(!dentro);

      // Geocodificar para rellenar la dirección con la placa/calle más cercana
      try {
        const resultado = await geocodificarInversaMapbox(coords.latitud, coords.longitud);
        if (resultado.direccion && !resultado.direccion.startsWith('Ubicación (')) {
          actualizar({ direccion: resultado.direccion });
        }
      } catch { }
    } catch (error) {
      setErrorUbicacion(aErrorUbicacion(error));
    } finally {
      lecturaEnCurso.current = false;
      setCargandoUbicacion(false);
    }
  };

  const continuar = async () => {
    if (!puedeContinuar) return;
    setErrorAsignacion(null);

    // Flujo 1: el usuario ya eligió su lavadero aliado en el paso previo (HU37)
    if (modo === 'manual') {
      router.push('/solicitar/fecha-hora' as Href);
      return;
    }

    // Flujo 2: el sistema asigna el más cercano y salta directo a fecha-hora
    setAsignando(true);
    try {
      const lavadero = await asignarLavadero({
        latitud: datos.coordenadas!.latitud,
        longitud: datos.coordenadas!.longitud,
      });
      guardarLavadero(lavadero);
      router.push('/solicitar/fecha-hora' as Href);
    } catch (error) {
      setErrorAsignacion(mensajeDeError(error));
    } finally {
      setAsignando(false);
    }
  };

  const textoBotonUbicacion = errorUbicacion
    ? 'Reintentar ubicación'
    : 'Usar mi ubicación actual';

  return (
    <FondoLavado
      titulo="Dirección de recogida"
      subtitulo="Dinos dónde recogemos tu vehículo"
      encabezadoFijo
      sinTarjeta
      scrollEnabled={scrollHabilitado}
      onVolver={volver}
    >
      <Text style={styles.contexto} numberOfLines={2} ellipsizeMode="tail">
        {seleccion.resumen.tipoNombre} · {seleccion.resumen.vehiculoEtiqueta}
      </Text>

      {/* Buscador Typeahead con Mapbox y debouncing >= 300ms (HU14) */}
      <BuscadorDireccionTypeahead
        valor={datos.direccion}
        onChangeTexto={(texto) => {
          actualizar({ direccion: texto });
          setDireccionTocada(true);
        }}
        onSeleccionarSugerencia={manejarSeleccionSugerencia}
        proximidad={datos.coordenadas ?? undefined}
        ayuda={errorDireccion ?? undefined}
        ayudaError={errorDireccion !== null}
        placeholder="Ej.: Calle 57C # 10C - 20"
      />

      {/* Alerta estricta de fuera de cobertura en Manizales (Regla Crítica) */}
      {fueraDeCobertura ? (
        <View style={styles.alertaCoberturaContainer}>
          <Aviso tipo="error" texto={MENSAJE_FUERA_DE_COBERTURA} />
        </View>
      ) : null}

      <Text style={styles.seccion}>Punto de recogida</Text>
      <Aviso tipo="info" texto={AVISO_UBICACION} />

      {/* Mapa interactivo con Pin Drop calibrable en el centro */}
      <View
        style={styles.mapaContenedor}
        onTouchStart={() => setScrollHabilitado(false)}
        onTouchEnd={() => setScrollHabilitado(true)}
        onTouchCancel={() => setScrollHabilitado(true)}
      >
        <MapaPinFijo
          ref={mapaRef}
          onCoordenadas={manejarCoordenadasMapa}
          latitudInicial={datos.coordenadas?.latitud}
          longitudInicial={datos.coordenadas?.longitud}
        />
      </View>

      {calibrandoPin ? (
        <Text style={styles.textoCalibrando}>Afinando dirección con el pin...</Text>
      ) : null}

      {errorUbicacion ? <Aviso texto={errorUbicacion.message} /> : null}

      {datos.coordenadas && !fueraDeCobertura ? (
        <View style={styles.guardada}>
          <MaterialCommunityIcons name="check-circle" size={20} color={colores.azulMedio} />
          <Text style={styles.guardadaTexto}>Punto de recogida confirmado en Manizales</Text>
        </View>
      ) : null}

      <Boton
        texto={textoBotonUbicacion}
        variante={datos.coordenadas && !errorUbicacion ? 'secundario' : 'primario'}
        icono="crosshairs-gps"
        onPress={() => void usarUbicacion()}
        cargando={cargandoUbicacion}
      />

      {errorUbicacion?.codigo === 'no_puede_preguntar' ? (
        <View style={styles.separado}>
          <Boton
            texto="Abrir ajustes"
            variante="secundario"
            icono="cog-outline"
            onPress={() => void Linking.openSettings()}
          />
        </View>
      ) : null}

      <View style={styles.indicaciones}>
        <CampoTexto
          etiqueta="Indicaciones de acceso (opcional)"
          icono="key-outline"
          lineas={4}
          value={datos.indicaciones}
          onChangeText={(texto) => actualizar({ indicaciones: texto })}
          placeholder="Ej.: Llaves en portería, torre 2, apto 502"
          autoCapitalize="sentences"
          ayuda={errorIndicaciones ?? contadorIndicaciones(datos.indicaciones)}
          ayudaError={errorIndicaciones !== null}
        />
      </View>

      {errorAsignacion ? (
        <View style={styles.separado}>
          <Aviso texto={errorAsignacion} />
        </View>
      ) : null}

      <Boton
        texto="Continuar"
        onPress={() => void continuar()}
        deshabilitado={!puedeContinuar}
        cargando={asignando}
      />
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  contexto: { ...tipografia.detalle, color: colores.textoSuave, marginBottom: 16 },
  seccion: { ...tipografia.seccion, color: colores.texto, marginTop: 4, marginBottom: 12 },
  mapaContenedor: { height: 300, marginBottom: 12 },
  guardada: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  guardadaTexto: { ...tipografia.etiqueta, color: colores.azulProfundo, flexShrink: 1 },
  separado: { marginTop: 12 },
  indicaciones: { marginTop: 20 },
  alertaCoberturaContainer: { marginBottom: 12 },
  textoCalibrando: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    textAlign: 'center',
    marginBottom: 8,
  },
});