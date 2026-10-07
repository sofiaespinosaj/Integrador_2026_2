import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { botonesDetalle, clasificarErrorAccion, motivoSiNoPuedeCancelar } from '@/features/servicios/domain/acciones-ui';
import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { filasDetalle } from '@/features/servicios/domain/tarjeta';
import { estadoHttp } from '@/features/servicios/infrastructure/errores-http';
import { cancelarServicio, getServicio } from '@/features/servicios/infrastructure/servicios.api';
import { ResumenSolicitud } from '@/features/servicios/presentation/ResumenSolicitud';
import { progresoServicio } from '@/features/home/domain/progreso';
import { useServicioEnVivo } from '@/features/trazabilidad/application/useServicioEnVivo';
import { useTrazabilidad } from '@/features/trazabilidad/application/useTrazabilidad';
import { construirLineaDeTiempo } from '@/features/trazabilidad/domain/lineaDeTiempo';
import { IndicadorConexion } from '@/features/trazabilidad/presentation/IndicadorConexion';
import { LineaDeTiempo } from '@/features/trazabilidad/presentation/LineaDeTiempo';

type Fase = 'cargando' | 'error' | 'noEncontrado' | 'listo';

const MSG_NO_ENCONTRADO = 'No encontramos este servicio';

// Detalle de un servicio (HU06, ampliación). Los botones y las alertas salen de `acciones`, que calcula el
// backend con su reloj: aquí no se usa la hora del teléfono. Al volver a la pantalla (por ejemplo, después de
// editar) se pide el detalle otra vez.
export default function DetalleServicioScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [fase, setFase] = useState<Fase>('cargando');
  const [servicio, setServicio] = useState<ServicioDetalle | null>(null);
  const [mensajeError, setMensajeError] = useState('');
  // Falló una recarga pero ya hay datos en pantalla: se avisa sin taparlos.
  const [recargaFallida, setRecargaFallida] = useState(false);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  // El último intento falló por la red o el servidor (no por un 409): el botón pasa a «Reintentar cancelación».
  const [reintentable, setReintentable] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const trazabilidad = useTrazabilidad(String(id));
  const hayDatos = useRef(false);
  // Un doble toque no debe enviar dos cancelaciones (el estado tarda un ciclo en reflejarse).
  const enviando = useRef(false);

  const volverALista = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace('/servicios' as Href)),
    [router],
  );

  // El 404 es igual para un servicio ajeno y uno inexistente.
  const mostrarNoEncontrado = useCallback(() => {
    setFase('noEncontrado');
    Alert.alert(MSG_NO_ENCONTRADO, undefined, [{ text: 'Aceptar', onPress: volverALista }], { cancelable: false });
  }, [volverALista]);

  const cargar = useCallback(async () => {
    try {
      setServicio(await getServicio(String(id)));
      hayDatos.current = true;
      setRecargaFallida(false);
      setFase('listo');
    } catch (error) {
      if (clasificarErrorAccion(estadoHttp(error)) === 'noEncontrado') {
        mostrarNoEncontrado();
      } else if (hayDatos.current) {
        setRecargaFallida(true);
      } else {
        setMensajeError(mensajeDeError(error));
        setFase('error');
      }
    }
  }, [id, mostrarNoEncontrado]);

  // Una sola recarga para toda la pantalla: detalle y trazabilidad en paralelo (ninguna espera a la otra, y la
  // trazabilidad nunca lanza: su error queda en su estado).
  const { recargar: recargarTrazabilidad } = trazabilidad;
  const recargarTodo = useCallback(
    () => Promise.all([cargar(), recargarTrazabilidad()]).then(() => undefined),
    [cargar, recargarTrazabilidad],
  );

  // Tiempo real: un cambio del servicio relee todo; si el canal se cae, el respaldo relee cada 15 s.
  const conexion = useServicioEnVivo(String(id), recargarTodo);

  // Al abrir y al volver (después de editar): detalle y seguimiento al día.
  useFocusEffect(
    useCallback(() => {
      setErrorAccion(null);
      setReintentable(false);
      void recargarTodo();
    }, [recargarTodo]),
  );

  const cancelar = async () => {
    if (enviando.current) return;
    enviando.current = true;
    setCancelando(true);
    setErrorAccion(null);
    setReintentable(false);
    try {
      // 200 también si ya estaba cancelado (reintento seguro): se trata como éxito.
      await cancelarServicio(String(id));
      volverALista();
    } catch (error) {
      const clase = clasificarErrorAccion(estadoHttp(error));
      if (clase === 'noEncontrado') {
        mostrarNoEncontrado();
      } else if (clase === 'conflicto') {
        // El estado o el plazo cambiaron: se muestra el motivo del servidor y se recarga el detalle (sin reintentar).
        const motivo = mensajeDeError(error);
        setErrorAccion(motivo);
        Alert.alert('No se puede cancelar', motivo);
        await recargarTodo();
      } else {
        setErrorAccion(mensajeDeError(error));
        setReintentable(true);
      }
    } finally {
      enviando.current = false;
      setCancelando(false);
    }
  };

  // «Cancelar servicio»: si el backend no lo permite, la alerta con su motivo (sin llamar al servidor); si lo
  // permite, una confirmación explícita antes de enviar.
  const pedirCancelacion = () => {
    if (!servicio) return;
    const motivo = motivoSiNoPuedeCancelar(servicio.acciones);
    if (motivo) {
      Alert.alert('No se puede cancelar', motivo);
      return;
    }
    Alert.alert('Cancelar servicio', '¿Seguro que quieres cancelar?', [
      { text: 'Volver', style: 'cancel' },
      { text: 'Cancelar servicio', style: 'destructive', onPress: () => void cancelar() },
    ]);
  };

  const botones = servicio ? botonesDetalle(servicio) : null;
  // El mismo «Paso N de 10» que la tarjeta de Inicio (`progresoServicio`); la trazabilidad es más fresca que el detalle.
  const estadoActual = trazabilidad.datos?.estado ?? servicio?.estado ?? '';
  const paso = progresoServicio(estadoActual)?.texto ?? null;

  return (
    <FondoLavado titulo="Detalle del servicio" subtitulo="Tu reserva de lavado" encabezadoFijo onVolver={volverALista}>
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : fase === 'noEncontrado' ? (
        <View>
          <Aviso texto={MSG_NO_ENCONTRADO} />
          <Boton texto="Volver a mis servicios" onPress={volverALista} />
        </View>
      ) : fase === 'error' ? (
        <View>
          <Aviso texto={mensajeError} />
          <Boton texto="Reintentar" onPress={() => void recargarTodo()} />
        </View>
      ) : servicio && botones ? (
        <>
          {recargaFallida ? (
            <Aviso tipo="info" texto="No pudimos actualizar el detalle. Revisa tu conexión; te mostramos lo último que conocíamos" />
          ) : null}
          {errorAccion ? <Aviso texto={errorAccion} /> : null}
          <ResumenSolicitud filas={filasDetalle(servicio)} />
          <View style={styles.seguimiento}>
            <Text style={styles.tituloSeguimiento} accessibilityRole="header">
              Seguimiento
            </Text>
            {paso ? <Text style={styles.paso}>{paso}</Text> : null}
            {trazabilidad.datos ? (
              <>
                <LineaDeTiempo linea={construirLineaDeTiempo(trazabilidad.datos.estado, trazabilidad.datos.eventos)} />
                <IndicadorConexion generadoAt={trazabilidad.datos.generadoAt} conexion={conexion} />
              </>
            ) : trazabilidad.cargando ? (
              <ActivityIndicator color={colores.azulMedio} />
            ) : (
              <>
                <Aviso tipo="info" texto="No pudimos cargar el seguimiento. Revisa tu conexión e inténtalo de nuevo" />
                <Boton texto="Reintentar seguimiento" variante="secundario" onPress={() => void trazabilidad.recargar()} />
              </>
            )}
          </View>
          {botones.notaNoEditable ? <Aviso tipo="info" texto={botones.notaNoEditable} /> : null}
          {botones.mostrarEditar ? (
            <View style={styles.boton}>
              <Boton
                texto="Editar reserva"
                icono="pencil-outline"
                deshabilitado={cancelando}
                onPress={() => router.push(`/servicios/${encodeURIComponent(servicio.id)}/editar` as Href)}
              />
            </View>
          ) : null}
          {botones.mostrarCancelar ? (
            <Boton
              texto={reintentable ? 'Reintentar cancelación' : 'Cancelar servicio'}
              variante="secundario"
              icono="close-circle-outline"
              cargando={cancelando}
              onPress={pedirCancelacion}
            />
          ) : null}
        </>
      ) : null}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center' },
  boton: { marginBottom: 12 },
  seguimiento: { marginBottom: 16 },
  tituloSeguimiento: { ...tipografia.seccion, color: colores.texto },
  paso: { ...tipografia.etiqueta, color: colores.textoSuave, marginTop: 2, marginBottom: 8 },
});
