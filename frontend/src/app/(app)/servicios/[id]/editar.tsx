import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useUbicacionActual } from '@/features/servicios/application/useUbicacionActual';
import { clasificarErrorAccion } from '@/features/servicios/domain/acciones-ui';
import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { evaluarFormularioEdicion } from '@/features/servicios/domain/edicion';
import { diasConFranjas, esFranjaValida, formatearFechaHora } from '@/features/servicios/domain/horario';
import type { Coordenadas, ReglasSolicitud } from '@/features/servicios/domain/solicitud';
import { UTC_OFFSET_COLOMBIA_MINUTOS } from '@/features/servicios/domain/tarjeta';
import { contadorIndicaciones } from '@/features/servicios/domain/validaciones';
import { estadoHttp } from '@/features/servicios/infrastructure/errores-http';
import { actualizarServicio, getReglas, getServicio } from '@/features/servicios/infrastructure/servicios.api';
import { SelectorFechaHora } from '@/features/servicios/presentation/SelectorFechaHora';

type Fase = 'cargando' | 'error' | 'noEncontrado' | 'listo';

const MSG_NO_ENCONTRADO = 'No encontramos este servicio';
const AVISO_UBICACION =
  'Cambiaste la dirección: toca «Usar mi ubicación actual» para actualizar el punto de recogida. Confirma que estás en esa dirección';

// Editar la reserva (HU06, ampliación): dirección, fecha y hora o indicaciones. Es un PATCH con solo lo que
// cambió: no usa el UUID ni la huella de idempotencia de crear. Que se pueda editar lo dice `acciones.puedeEditar`
// del backend; la validez de la hora, la hora del servidor (`ahoraUtc`), nunca el reloj del teléfono.
export default function EditarServicioScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const idServicio = String(id);

  const [fase, setFase] = useState<Fase>('cargando');
  const [mensajeError, setMensajeError] = useState('');
  const [servicio, setServicio] = useState<ServicioDetalle | null>(null);
  const [reglas, setReglas] = useState<ReglasSolicitud | null>(null);

  // Lo escrito (se inicializa una sola vez con los valores actuales del servicio).
  const [direccion, setDireccion] = useState('');
  const [indicaciones, setIndicaciones] = useState('');
  const [coordenadas, setCoordenadas] = useState<Coordenadas | null>(null);
  const [nuevaHora, setNuevaHora] = useState<string | null>(null);
  const [claveDia, setClaveDia] = useState<string | null>(null);
  const [direccionTocada, setDireccionTocada] = useState(false);
  const inicializado = useRef(false);

  const ubicacion = useUbicacionActual();
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  // El último intento falló por la red o el servidor: el botón pasa a «Reintentar» (sin perder lo escrito).
  const [reintentable, setReintentable] = useState(false);
  // Un doble toque no debe enviar dos ediciones (el estado tarda un ciclo en reflejarse).
  const enviando = useRef(false);

  const volverAlDetalle = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace(`/servicios/${encodeURIComponent(idServicio)}` as Href)),
    [router, idServicio],
  );
  const irALista = useCallback(() => router.dismissTo('/servicios' as Href), [router]);

  const mostrarNoEncontrado = useCallback(() => {
    setFase('noEncontrado');
    Alert.alert(MSG_NO_ENCONTRADO, undefined, [{ text: 'Aceptar', onPress: irALista }], { cancelable: false });
  }, [irALista]);

  // El estado inicial ya es «cargando»; el botón «Reintentar» lo vuelve a poner antes de llamar.
  const cargar = useCallback(async () => {
    try {
      const [detalle, reglasServidor] = await Promise.all([getServicio(idServicio), getReglas()]);
      setServicio(detalle);
      setReglas(reglasServidor);
      if (!inicializado.current) {
        inicializado.current = true;
        setDireccion(detalle.direccion);
        setIndicaciones(detalle.indicacionesAcceso ?? '');
      }
      setFase('listo');
    } catch (error) {
      if (clasificarErrorAccion(estadoHttp(error)) === 'noEncontrado') {
        mostrarNoEncontrado();
      } else {
        setMensajeError(mensajeDeError(error));
        setFase('error');
      }
    }
  }, [idServicio, mostrarNoEncontrado]);

  // Al abrir (y al volver a la pantalla) se piden el servicio y las reglas; lo ya escrito no se pierde.
  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  const dias = useMemo(() => (reglas ? diasConFranjas(reglas) : []), [reglas]);

  const guardar = async (cambios: Parameters<typeof actualizarServicio>[1]) => {
    if (enviando.current) return;
    enviando.current = true;
    setGuardando(true);
    setErrorGuardar(null);
    setReintentable(false);
    try {
      await actualizarServicio(idServicio, cambios);
      // Al volver, el detalle y la lista se piden otra vez (ya traen lo editado).
      volverAlDetalle();
    } catch (error) {
      const clase = clasificarErrorAccion(estadoHttp(error));
      const motivo = mensajeDeError(error);
      if (clase === 'noEncontrado') {
        mostrarNoEncontrado();
      } else if (clase === 'conflicto') {
        // El estado o el plazo cambiaron: se recarga el detalle y se muestra el motivo actual (sin reintentar).
        setErrorGuardar(motivo);
        Alert.alert('No se pudo guardar', motivo);
        try {
          setServicio(await getServicio(idServicio));
        } catch {
          // Si la recarga falla se queda el mensaje del servidor.
        }
      } else if (estadoHttp(error) !== null) {
        // Otro rechazo del servidor (por ejemplo, la hora ya no está disponible): se muestra y se actualizan las franjas.
        setErrorGuardar(motivo);
        void getReglas().then(setReglas, () => undefined);
      } else {
        setErrorGuardar(motivo);
        setReintentable(true);
      }
    } finally {
      enviando.current = false;
      setGuardando(false);
    }
  };

  const usarUbicacion = async () => {
    const lectura = await ubicacion.pedir();
    if (lectura) setCoordenadas(lectura);
  };

  return (
    <FondoLavado titulo="Editar reserva" subtitulo="Cambia dirección, hora o indicaciones" encabezadoFijo onVolver={volverAlDetalle}>
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : fase === 'noEncontrado' ? (
        <View>
          <Aviso texto={MSG_NO_ENCONTRADO} />
          <Boton texto="Volver a mis servicios" onPress={irALista} />
        </View>
      ) : fase === 'error' ? (
        <View>
          <Aviso texto={mensajeError} />
          <Boton
            texto="Reintentar"
            onPress={() => {
              setFase('cargando');
              void cargar();
            }}
          />
        </View>
      ) : servicio && reglas ? (
        !servicio.acciones.puedeEditar ? (
          // El backend ya no permite editar (estado o plazo): se muestra su motivo, tal cual.
          <View>
            {errorGuardar ? <Aviso texto={errorGuardar} /> : null}
            <Aviso tipo="info" texto={servicio.acciones.motivoNoEditar ?? 'Este servicio ya no se puede editar'} />
            <Boton texto="Volver al detalle" onPress={volverAlDetalle} />
          </View>
        ) : (
          <FormularioEditar
            servicio={servicio}
            reglas={reglas}
            dias={dias}
            direccion={direccion}
            indicaciones={indicaciones}
            coordenadas={coordenadas}
            nuevaHora={nuevaHora}
            claveDia={claveDia}
            direccionTocada={direccionTocada}
            guardando={guardando}
            errorGuardar={errorGuardar}
            reintentable={reintentable}
            ubicacion={ubicacion}
            onDireccion={(texto) => {
              setDireccion(texto);
              // Una dirección nueva exige una lectura nueva: no se guarda con coordenadas de otra dirección.
              setCoordenadas(null);
            }}
            onDireccionTocada={() => setDireccionTocada(true)}
            onIndicaciones={setIndicaciones}
            onElegirDia={setClaveDia}
            onNuevaHora={setNuevaHora}
            onUsarUbicacion={() => void usarUbicacion()}
            onGuardar={(cambios) => void guardar(cambios)}
          />
        )
      ) : null}
    </FondoLavado>
  );
}

interface PropsFormulario {
  servicio: ServicioDetalle;
  reglas: ReglasSolicitud;
  dias: ReturnType<typeof diasConFranjas>;
  direccion: string;
  indicaciones: string;
  coordenadas: Coordenadas | null;
  nuevaHora: string | null;
  claveDia: string | null;
  direccionTocada: boolean;
  guardando: boolean;
  errorGuardar: string | null;
  reintentable: boolean;
  ubicacion: ReturnType<typeof useUbicacionActual>;
  onDireccion: (texto: string) => void;
  onDireccionTocada: () => void;
  onIndicaciones: (texto: string) => void;
  onElegirDia: (clave: string) => void;
  onNuevaHora: (franjaUtc: string | null) => void;
  onUsarUbicacion: () => void;
  onGuardar: (cambios: Parameters<typeof actualizarServicio>[1]) => void;
}

function FormularioEditar(p: PropsFormulario) {
  const { servicio, reglas, dias } = p;

  // La hora elegida se comprueba en cada pintado con la hora del SERVIDOR: si dejó de valer, no cuenta.
  const horaElegida = p.nuevaHora && esFranjaValida(p.nuevaHora, reglas.ahoraUtc, reglas) ? p.nuevaHora : null;
  const horaVencida = Boolean(p.nuevaHora && !horaElegida);

  const resultado = evaluarFormularioEdicion(servicio, {
    direccion: p.direccion,
    indicaciones: p.indicaciones,
    coordenadas: p.coordenadas,
    nuevaHora: horaElegida,
  });

  const diaDeLaHora = dias.find((d) => d.franjas.includes(horaElegida ?? ''))?.clave ?? null;
  const diaElegido = p.claveDia && dias.some((d) => d.clave === p.claveDia) ? p.claveDia : (diaDeLaHora ?? dias[0]?.clave ?? null);

  const elegirDia = (clave: string) => {
    p.onElegirDia(clave);
    const dia = dias.find((d) => d.clave === clave);
    // Al cambiar de día la hora elegida (de otro día) ya no aplica.
    if (p.nuevaHora && !dia?.franjas.includes(p.nuevaHora)) p.onNuevaHora(null);
  };

  const errorDireccion = resultado.errorDireccion && (p.direccionTocada || resultado.direccionCambio) ? resultado.errorDireccion : null;
  const ayudaIndicaciones = resultado.errorIndicaciones ?? contadorIndicaciones(p.indicaciones);

  return (
    <>
      {p.errorGuardar ? <Aviso texto={p.errorGuardar} /> : null}
      <Text style={styles.contexto} numberOfLines={2} ellipsizeMode="tail">
        {servicio.tipoLavado.nombre}
      </Text>

      <CampoTexto
        etiqueta="Dirección"
        icono="map-marker-outline"
        lineas={2}
        value={p.direccion}
        onChangeText={p.onDireccion}
        onBlur={p.onDireccionTocada}
        placeholder="Ej.: Cra 23 # 45-12, torre 2"
        autoCapitalize="sentences"
        ayuda={errorDireccion ?? undefined}
        ayudaError={errorDireccion !== null}
      />

      {resultado.direccionCambio ? (
        <View style={styles.bloque}>
          <Aviso tipo="info" texto={AVISO_UBICACION} />
          {p.ubicacion.error ? <Aviso texto={p.ubicacion.error.message} /> : null}
          {p.coordenadas ? (
            <View style={styles.guardada}>
              <MaterialCommunityIcons name="check-circle" size={20} color={colores.azulMedio} />
              <Text style={styles.guardadaTexto}>Ubicación guardada</Text>
            </View>
          ) : null}
          <Boton
            texto={p.ubicacion.error ? 'Reintentar' : p.coordenadas ? 'Actualizar mi ubicación' : 'Usar mi ubicación actual'}
            variante={p.coordenadas && !p.ubicacion.error ? 'secundario' : 'primario'}
            icono="crosshairs-gps"
            onPress={p.onUsarUbicacion}
            cargando={p.ubicacion.cargando}
          />
          {p.ubicacion.error?.codigo === 'no_puede_preguntar' ? (
            <View style={styles.separado}>
              <Boton texto="Abrir ajustes" variante="secundario" icono="cog-outline" onPress={() => void Linking.openSettings()} />
            </View>
          ) : null}
        </View>
      ) : null}

      <Text style={styles.seccion}>Fecha y hora</Text>
      <Text style={styles.actual} numberOfLines={2}>
        Recogida actual: {formatearFechaHora(servicio.fechaHoraRecogida, UTC_OFFSET_COLOMBIA_MINUTOS)}
      </Text>
      {horaVencida ? <Aviso texto="La hora que habías elegido ya no está disponible. Elige otra" /> : null}
      {dias.length === 0 ? (
        <Aviso tipo="info" texto="Por ahora no hay horarios disponibles para cambiar la hora" />
      ) : (
        <SelectorFechaHora
          dias={dias}
          diaElegido={diaElegido}
          franjaElegida={horaElegida}
          utcOffsetMinutos={reglas.utcOffsetMinutos}
          onElegirDia={elegirDia}
          onElegirFranja={p.onNuevaHora}
        />
      )}
      {horaElegida ? (
        <View style={styles.bloque}>
          <Text style={styles.elegida} numberOfLines={2}>
            Nueva hora: {formatearFechaHora(horaElegida, reglas.utcOffsetMinutos)}
          </Text>
          <Boton texto="Mantener la hora actual" variante="secundario" onPress={() => p.onNuevaHora(null)} />
        </View>
      ) : (
        <Text style={styles.nota}>Las horas son de Colombia. Si no eliges otra, se mantiene la actual.</Text>
      )}

      <View style={styles.indicaciones}>
        <CampoTexto
          etiqueta="Indicaciones de acceso (opcional)"
          icono="key-outline"
          lineas={4}
          value={p.indicaciones}
          onChangeText={p.onIndicaciones}
          placeholder="Ej.: Llaves en portería, torre 2, apto 502"
          autoCapitalize="sentences"
          ayuda={ayudaIndicaciones}
          ayudaError={resultado.errorIndicaciones !== null}
        />
      </View>

      <Boton
        texto={p.reintentable ? 'Reintentar' : 'Guardar cambios'}
        onPress={() => p.onGuardar(resultado.cambios)}
        deshabilitado={!resultado.puedeGuardar}
        cargando={p.guardando}
      />
      {!resultado.hayCambios ? <Text style={styles.pista}>Cambia al menos un dato para poder guardar.</Text> : null}
      {resultado.faltaUbicacion ? <Text style={styles.pista}>Para guardar la nueva dirección, toca «Usar mi ubicación actual».</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center' },
  contexto: { ...tipografia.detalle, color: colores.textoSuave, marginBottom: 16 },
  seccion: { ...tipografia.seccion, color: colores.texto, marginTop: 20, marginBottom: 8 },
  actual: { ...tipografia.detalle, color: colores.textoSuave, marginBottom: 12 },
  bloque: { marginBottom: 12 },
  guardada: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  guardadaTexto: { ...tipografia.etiqueta, color: colores.azulProfundo, flexShrink: 1 },
  separado: { marginTop: 12 },
  nota: { ...tipografia.ayuda, color: colores.textoSuave, marginTop: 4, marginBottom: 4 },
  elegida: { ...tipografia.etiqueta, color: colores.azulProfundo, marginTop: 8, marginBottom: 12 },
  indicaciones: { marginTop: 20, marginBottom: 20 },
  pista: { ...tipografia.ayuda, color: colores.textoSuave, marginTop: 10, textAlign: 'center' },
});
