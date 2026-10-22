import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { crearLavadero, getMiLavadero, subirFotoLavadero } from '@/features/lavaderos/infrastructure/lavaderos.api';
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

export default function RegistroLavaderoScreen() {
  const router = useRouter();
  const { user, completarRegistro } = useAuth();
  const mapaRef = useRef<MapaPinFijoRef>(null);

  // Formulario operativo
  const [nombre, setNombre] = useState('');
  const [nit, setNit] = useState('');
  const [telefono, setTelefono] = useState('');
  const [horarios, setHorarios] = useState('');

  // Ubicación extraída automáticamente
  const [direccion, setDireccion] = useState('');
  const [coordenadas, setCoordenadas] = useState<{ latitud: number; longitud: number } | null>(null);
  const [direccionTocada, setDireccionTocada] = useState(false);
  const [calibrandoPin, setCalibrandoPin] = useState(false);

  // Foto del establecimiento
  const [fotoUriLocal, setFotoUriLocal] = useState<string | null>(null);
  const [fotoUrlRemota, setFotoUrlRemota] = useState<string | null>(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);

  // Estados de control
  const [cargandoUbicacion, setCargandoUbicacion] = useState(false);
  const [errorUbicacion, setErrorUbicacion] = useState<ErrorUbicacion | null>(null);
  const [scrollHabilitado, setScrollHabilitado] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const timerInversaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Si el lavadero ya fue registrado previamente en la base de datos, se redirige al panel
  useEffect(() => {
    let cancelado = false;
    getMiLavadero()
      .then((existente) => {
        if (!cancelado && existente) {
          router.replace('/(app)' as Href);
        }
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [router]);

  useEffect(() => {
    return () => {
      if (timerInversaRef.current) clearTimeout(timerInversaRef.current);
    };
  }, []);

  // Calibración mediante pin interactivo del mapa (reutilizado de servicios)
  const manejarCoordenadasMapa = useCallback((coords: { latitud: number; longitud: number }) => {
    setCoordenadas(coords);
    if (timerInversaRef.current) clearTimeout(timerInversaRef.current);
    timerInversaRef.current = setTimeout(async () => {
      setCalibrandoPin(true);
      try {
        const resultado = await geocodificarInversaMapbox(coords.latitud, coords.longitud);
        if (resultado.direccion && !resultado.direccion.startsWith('Ubicación (')) {
          setDireccion(resultado.direccion);
        }
      } catch {
        // En caso de falla temporal en reverse geocoding, se preservan las coordenadas
      } finally {
        setCalibrandoPin(false);
      }
    }, 400);
  }, []);

  // Selección de dirección desde el buscador typeahead
  const manejarSeleccionSugerencia = (sugerencia: SugerenciaDireccion) => {
    setDireccionTocada(true);
    setDireccion(sugerencia.textoPrincipal);
    setCoordenadas(sugerencia.coordenadas);
    mapaRef.current?.moverA(sugerencia.coordenadas.latitud, sugerencia.coordenadas.longitud);
  };

  // Obtener ubicación GPS actual
  const usarUbicacionActual = async () => {
    setCargandoUbicacion(true);
    setErrorUbicacion(null);
    try {
      const coords = await pedirUbicacionUnaVez();
      setCoordenadas(coords);
      mapaRef.current?.moverA(coords.latitud, coords.longitud);

      try {
        const resultado = await geocodificarInversaMapbox(coords.latitud, coords.longitud);
        if (resultado.direccion && !resultado.direccion.startsWith('Ubicación (')) {
          setDireccion(resultado.direccion);
        }
      } catch {}
    } catch (error) {
      setErrorUbicacion(aErrorUbicacion(error));
    } finally {
      setCargandoUbicacion(false);
    }
  };

  // Selección de fotografía desde la galería
  const seleccionarFotoGaleria = async () => {
    try {
      const resultado = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: [16, 9],
      });

      if (!resultado.canceled && resultado.assets?.[0]?.uri) {
        const uri = resultado.assets[0].uri;
        setFotoUriLocal(uri);
        await procesarSubidaFoto(uri);
      }
    } catch {
      setErrorGeneral('No se pudo acceder a la galería de fotos.');
    }
  };

  // Captura de fotografía mediante cámara
  const tomarFotoCamara = async () => {
    try {
      const permisos = await ImagePicker.requestCameraPermissionsAsync();
      if (!permisos.granted) {
        setErrorGeneral('Se requiere permiso para usar la cámara fotográfica.');
        return;
      }

      const resultado = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: [16, 9],
      });

      if (!resultado.canceled && resultado.assets?.[0]?.uri) {
        const uri = resultado.assets[0].uri;
        setFotoUriLocal(uri);
        await procesarSubidaFoto(uri);
      }
    } catch {
      setErrorGeneral('No se pudo abrir la cámara.');
    }
  };

  // Subida a Supabase Storage
  const procesarSubidaFoto = async (uri: string) => {
    setSubiendoFoto(true);
    setErrorGeneral(null);
    try {
      const urlPublica = await subirFotoLavadero(uri);
      setFotoUrlRemota(urlPublica);
    } catch (err: any) {
      setErrorGeneral(mensajeDeError(err));
    } finally {
      setSubiendoFoto(false);
    }
  };

  // Validaciones del formulario
  const nombreValido = nombre.trim().length >= 3;
  const nitValido = nit.trim().length >= 5;
  const telefonoValido = telefono.trim().length >= 7;
  const horariosValidos = horarios.trim().length >= 4;
  const ubicacionValida = direccion.trim().length >= 5 && coordenadas !== null;

  const formularioValido =
    nombreValido &&
    nitValido &&
    telefonoValido &&
    horariosValidos &&
    ubicacionValida &&
    !guardando &&
    !subiendoFoto;

  // Envío del formulario
  const guardarRegistro = async () => {
    if (!formularioValido || !coordenadas) return;

    setGuardando(true);
    setErrorGeneral(null);

    try {
      // 1. Si el usuario aún no tiene rol 'lavadero' asignado en Auth, se completa
      if (!user?.role || user.role !== 'lavadero') {
        try {
          await completarRegistro('lavadero', ['terminos', 'privacidad']);
        } catch {
          // Si ya estaba completo o falla silenciosamente, se prosigue con el registro
        }
      }

      // 2. Guardar el lavadero en la base de datos
      const nuevoLavadero = await crearLavadero({
        nombre: nombre.trim(),
        nit: nit.trim(),
        telefono: telefono.trim(),
        horarios: horarios.trim(),
        direccion: direccion.trim(),
        latitud: coordenadas.latitud,
        longitud: coordenadas.longitud,
        fotoUrl: fotoUrlRemota || fotoUriLocal,
      });

      // 3. Navegar inmediatamente al módulo de configuración de paquetes
      router.replace({
        pathname: '/lavadero/tipos-lavado',
        params: {
          lavaderoId: nuevoLavadero.id,
          nombre: nuevoLavadero.nombre,
        },
      } as any);
    } catch (e: any) {
      setErrorGeneral(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  const volverAtras = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/login' as Href);
  };

  return (
    <FondoLavado
      titulo="Registro de Lavadero"
      subtitulo="Ingresa los datos operativos de tu establecimiento"
      encabezadoFijo
      sinTarjeta
      scrollEnabled={scrollHabilitado}
      onVolver={volverAtras}
    >
      {errorGeneral ? <Aviso tipo="error" texto={errorGeneral} /> : null}

      <Text style={styles.seccionTitulo}>Información Comercial</Text>

      <CampoTexto
        etiqueta="Nombre comercial del lavadero"
        icono="storefront-outline"
        placeholder="Ej.: AutoSpa Palogrande"
        value={nombre}
        onChangeText={setNombre}
        autoCapitalize="words"
      />

      <CampoTexto
        etiqueta="NIT o Documento Tributario"
        icono="card-bulleted-outline"
        placeholder="Ej.: 900.123.456-7"
        value={nit}
        onChangeText={setNit}
        autoCapitalize="none"
      />

      <CampoTexto
        etiqueta="Teléfono de contacto / WhatsApp"
        icono="phone-outline"
        placeholder="Ej.: 310 123 4567"
        value={telefono}
        onChangeText={setTelefono}
        keyboardType="phone-pad"
      />

      <CampoTexto
        etiqueta="Horarios de atención"
        icono="clock-time-four-outline"
        placeholder="Ej.: Lunes a Sábado: 07:30 - 18:00"
        value={horarios}
        onChangeText={setHorarios}
      />

      {/* Sección de Fotografía del Local */}
      <Text style={styles.seccionTitulo}>Fotografía del Establecimiento</Text>
      <Text style={styles.seccionSubtitulo}>
        Sube una foto de la fachada o instalaciones de tu lavadero. Aparecerá en el catálogo para los clientes.
      </Text>

      {fotoUrlRemota || fotoUriLocal ? (
        <View style={styles.previewContenedor}>
          <Image
            source={{ uri: fotoUrlRemota || fotoUriLocal || '' }}
            style={styles.previewImagen}
            resizeMode="cover"
          />
          {subiendoFoto ? (
            <View style={styles.overlayCargando}>
              <Text style={styles.textoSubiendo}>Subiendo foto a Supabase Storage...</Text>
            </View>
          ) : (
            <View style={styles.badgeFoto}>
              <MaterialCommunityIcons name="check-circle" size={16} color={colores.blanco} />
              <Text style={styles.badgeFotoTexto}>Foto cargada correctamente</Text>
            </View>
          )}
        </View>
      ) : null}

      <View style={styles.filaBotonesFoto}>
        <View style={styles.botonFotoItem}>
          <Boton
            texto="Tomar foto"
            icono="camera-outline"
            variante="secundario"
            onPress={() => void tomarFotoCamara()}
            deshabilitado={subiendoFoto}
          />
        </View>
        <View style={styles.botonFotoItem}>
          <Boton
            texto="Galería"
            icono="image-outline"
            variante="secundario"
            onPress={() => void seleccionarFotoGaleria()}
            deshabilitado={subiendoFoto}
          />
        </View>
      </View>

      {/* Sección de Ubicación y Mapa (Reutilización de Componentes) */}
      <Text style={styles.seccionTitulo}>Ubicación del Establecimiento</Text>
      <Text style={styles.seccionSubtitulo}>
        Busca la dirección o ubica el pin sobre el mapa para autocompletar las coordenadas exactas.
      </Text>

      <BuscadorDireccionTypeahead
        valor={direccion}
        onChangeTexto={(texto) => {
          setDireccion(texto);
          setDireccionTocada(true);
        }}
        onSeleccionarSugerencia={manejarSeleccionSugerencia}
        proximidad={coordenadas ?? undefined}
        ayuda={direccionTocada && !ubicacionValida ? 'Selecciona una dirección válida del mapa' : undefined}
        ayudaError={direccionTocada && !ubicacionValida}
        placeholder="Ej.: Carrera 23 # 62-10, Palogrande"
      />

      <View
        style={styles.mapaContenedor}
        onTouchStart={() => setScrollHabilitado(false)}
        onTouchEnd={() => setScrollHabilitado(true)}
        onTouchCancel={() => setScrollHabilitado(true)}
      >
        <MapaPinFijo
          ref={mapaRef}
          onCoordenadas={manejarCoordenadasMapa}
          latitudInicial={coordenadas?.latitud}
          longitudInicial={coordenadas?.longitud}
        />
      </View>

      {calibrandoPin ? (
        <Text style={styles.textoCalibrando}>Extrayendo dirección desde el mapa...</Text>
      ) : null}

      {errorUbicacion ? <Aviso texto={errorUbicacion.message} /> : null}

      {coordenadas ? (
        <View style={styles.coordenadasConfirmadas}>
          <MaterialCommunityIcons name="map-marker-check" size={20} color={colores.azul} />
          <Text style={styles.coordenadasTexto}>
            Coordenadas fijadas: {coordenadas.latitud.toFixed(4)}, {coordenadas.longitud.toFixed(4)}
          </Text>
        </View>
      ) : null}

      <Boton
        texto="Usar mi ubicación actual"
        variante={coordenadas ? 'secundario' : 'primario'}
        icono="crosshairs-gps"
        onPress={() => void usarUbicacionActual()}
        cargando={cargandoUbicacion}
      />

      {errorUbicacion?.codigo === 'no_puede_preguntar' ? (
        <View style={styles.separadorTop}>
          <Boton
            texto="Abrir ajustes de ubicación"
            variante="secundario"
            icono="cog-outline"
            onPress={() => void Linking.openSettings()}
          />
        </View>
      ) : null}

      {/* Botón principal de guardado */}
      <View style={styles.bloqueBotonFinal}>
        <Boton
          texto="Guardar y continuar"
          onPress={() => void guardarRegistro()}
          deshabilitado={!formularioValido}
          cargando={guardando}
        />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  seccionTitulo: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 17,
    marginTop: 20,
    marginBottom: 6,
  },
  seccionSubtitulo: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 13,
    marginBottom: 14,
    lineHeight: 18,
  },
  filaBotonesFoto: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  botonFotoItem: {
    flex: 1,
  },
  previewContenedor: {
    width: '100%',
    height: 180,
    borderRadius: radio.tarjeta,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    marginBottom: 12,
    position: 'relative',
    borderWidth: 1.5,
    borderColor: colores.borde,
  },
  previewImagen: {
    width: '100%',
    height: '100%',
  },
  overlayCargando: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoSubiendo: {
    color: colores.blanco,
    fontSize: 13,
    fontWeight: '600',
  },
  badgeFoto: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.9)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  badgeFotoTexto: {
    color: colores.blanco,
    fontSize: 12,
    fontWeight: '700',
  },
  mapaContenedor: {
    height: 280,
    borderRadius: radio.campo,
    overflow: 'hidden',
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: colores.borde,
  },
  textoCalibrando: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    textAlign: 'center',
    marginBottom: 8,
  },
  coordenadasConfirmadas: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingHorizontal: 6,
  },
  coordenadasTexto: {
    ...tipografia.detalle,
    color: colores.azulProfundo,
    fontWeight: '600',
  },
  separadorTop: {
    marginTop: 10,
  },
  bloqueBotonFinal: {
    marginTop: 28,
    marginBottom: 40,
  },
});
