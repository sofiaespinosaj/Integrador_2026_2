import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores } from '@/core/ui/tema';
import { mensajeDeError } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { useSolicitud } from '@/features/servicios/application/SolicitudContext';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { useExigirSeleccion } from '@/features/servicios/application/useExigirSeleccion';
import { usePoliticaServicio } from '@/features/servicios/application/usePoliticaServicio';
import { esFranjaValida, formatearFechaHora } from '@/features/servicios/domain/horario';
import { esPoliticaPendiente } from '@/features/servicios/domain/politica-servicio';
import { esPrecioValido, formatearCop } from '@/features/servicios/domain/precio';
import { sondearEstadoPago } from '@/features/servicios/application/sondeoPago';
import type {
  BancoPSE,
  DatosPagadorPSE,
  DetallePagoIniciado,
  SubMetodoVirtual,
} from '@/features/servicios/domain/pagos';
import { datosPagadorIniciales, datosPagoReq, validarDatosPagadorPSE } from '@/features/servicios/domain/pagos';
import type { ReglasSolicitud, ServicioCreado } from '@/features/servicios/domain/solicitud';
import type { TipoLavado } from '@/features/servicios/domain/tipos';
import { contadorNotas, normalizarDireccion, normalizarIndicaciones, normalizarNotas, validarDireccion, validarNotas } from '@/features/servicios/domain/validaciones';
import { consultarEstadoPago, crearServicioConPago, getBancosPSE } from '@/features/servicios/infrastructure/pagos.api';
import { abrirPasarelaPSE } from '@/features/servicios/infrastructure/pasarela';
import { getCatalogo, getReglas } from '@/features/servicios/infrastructure/servicios.api';
import { getTiposLavadoPorLavadero, TIPOS_LAVADERO_FALLBACK } from '@/features/lavaderos/infrastructure/lavaderos.api';
import { ModalPagoBreb } from '@/features/servicios/presentation/ModalPagoBreb';
import { PoliticaServicio } from '@/features/servicios/presentation/PoliticaServicio';
import { ResumenSolicitud, type FilaResumen } from '@/features/servicios/presentation/ResumenSolicitud';
import { SelectorMetodoPago } from '@/features/servicios/presentation/SelectorMetodoPago';

type Fase = 'cargando' | 'error' | 'listo';

interface ErrorEnvio {
  mensaje: string;
  // 400: el servidor rechazó algún dato (por ejemplo la hora): se ofrece volver a revisar fecha y hora.
  sePuedeRevisar: boolean;
}

// Paso 3 de la solicitud (HU06 / HU21): resumen, selección de método de pago y confirmación.
export default function ResumenScreen() {
  const router = useRouter();
  const seleccion = useExigirSeleccion();
  const { lavadero } = useLavaderoAsignado();
  const { user } = useAuth();
  const { datos, asegurarId, registrarFalloDeEnvio, registrarCreado } = useSolicitud();
  // HU28: aceptación de la política de servicio (casilla sin marcar al empezar; se registra al solicitar).
  const politica = usePoliticaServicio();
  const [fase, setFase] = useState<Fase>('cargando');
  const [mensajeError, setMensajeError] = useState('');
  const [reglas, setReglas] = useState<ReglasSolicitud | null>(null);
  const [catalogo, setCatalogo] = useState<TipoLavado[]>([]);
  const [errorEnvio, setErrorEnvio] = useState<ErrorEnvio | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Falló una recarga (p. ej. sin red) pero ya hay datos en pantalla: se avisa sin taparlos.
  const [recargaFallida, setRecargaFallida] = useState(false);
  // Precio vigente que la persona ya vio y aceptó tras un cambio de precio.
  const [precioAceptado, setPrecioAceptado] = useState<number | null>(null);

  // HU21: Método de pago (PSE o Bre-B)
  const [subMetodo, setSubMetodo] = useState<SubMetodoVirtual>('pse');
  const [bancos, setBancos] = useState<BancoPSE[]>([]);
  const [cargandoBancos, setCargandoBancos] = useState(false);
  const [errorBancos, setErrorBancos] = useState(false);
  const [pagoBreb, setPagoBreb] = useState<DetallePagoIniciado | null>(null);
  const [modalBrebVisible, setModalBrebVisible] = useState(false);
  const [verificandoBreb, setVerificandoBreb] = useState(false);
  const servicioCreadoRef = useRef<ServicioCreado | null>(null);

  // Prellenado con el perfil; lo que falte lo completa la persona (nunca se inventa).
  const [datosPagadorPse, setDatosPagadorPse] = useState<DatosPagadorPSE>(() =>
    datosPagadorIniciales(user, normalizarDireccion(datos.direccion)),
  );

  const hayDatos = useRef(false);
  // Un doble toque no debe enviar dos veces: el estado tarda un ciclo en reflejarse, la referencia no.
  const envioEnCurso = useRef(false);
  // Al terminar bien, los datos se descartan: la guardia de abajo no debe tirar de la navegación.
  const terminando = useRef(false);
  // Momento (del reloj del celular) en que llegó la hora del servidor: solo sirve para medir cuánto pasó.
  const cargadoEn = useRef(0);

  const cargar = useCallback(async () => {
    try {
      // En paralelo: reglas con la hora del servidor, catálogo express y tipos del lavadero seleccionado si aplica
      const [nuevasReglas, catalogoExpress, tiposLavadero] = await Promise.all([
        getReglas(),
        getCatalogo(),
        lavadero?.id ? getTiposLavadoPorLavadero(lavadero.id) : Promise.resolve([]),
      ]);

      const catalogoCompleto: TipoLavado[] = [
        ...catalogoExpress,
        ...tiposLavadero.map((t) => ({
          id: t.id,
          nombre: t.nombre,
          descripcion: t.descripcion,
          precioBase: t.precioBase,
        })),
      ];

      // Salvaguarda: si el tipo de lavado seleccionado pertenece a un lavadero y no vino en la API, buscarlo en fallback
      const tipoId = seleccion?.tipoLavadoId;
      if (lavadero?.id && tipoId && !catalogoCompleto.some((t) => t.id === tipoId)) {
        const fallbacks = TIPOS_LAVADERO_FALLBACK[lavadero.id] || [];
        const extra = fallbacks.find((t) => t.id === tipoId);
        if (extra) {
          catalogoCompleto.push({
            id: extra.id,
            nombre: extra.nombre,
            descripcion: extra.descripcion,
            precioBase: extra.precioBase,
          });
        }
      }

      setReglas(nuevasReglas);
      setCatalogo(catalogoCompleto);
      cargadoEn.current = Date.now();
      hayDatos.current = true;
      setRecargaFallida(false);
      setFase('listo');
    } catch (error) {
      if (hayDatos.current) {
        // Ya hay datos en pantalla: se conservan; al confirmar, el servidor valida de nuevo.
        setRecargaFallida(true);
      } else {
        setMensajeError(mensajeDeError(error));
        setFase('error');
      }
    }
  }, [lavadero, seleccion]);

  // HU21: los bancos PSE se cargan aparte: si fallan, el resumen sigue disponible y el selector ofrece reintentar.
  const cargarBancos = useCallback(async () => {
    setCargandoBancos(true);
    try {
      setBancos(await getBancosPSE());
      setErrorBancos(false);
    } catch {
      setErrorBancos(true);
    } finally {
      setCargandoBancos(false);
    }
  }, []);

  // Al abrir y al volver de editar: vuelve a pedir reglas, catálogo y el estado de la política de servicio.
  const cargarPolitica = politica.cargar;
  useFocusEffect(
    useCallback(() => {
      void cargar();
      void cargarPolitica();
      void cargarBancos();
    }, [cargar, cargarPolitica, cargarBancos]),
  );

  const horaElegida = datos.fechaHoraRecogida;
  const datosCompletos = validarDireccion(datos.direccion) === null && datos.coordenadas !== null && horaElegida !== null;
  const horaYaNoVale = Boolean(horaElegida && reglas && !esFranjaValida(horaElegida, reglas.ahoraUtc, reglas));

  // Guardia: sin datos completos se vuelve a escribirlos; si la hora dejó de valer con la hora del servidor se
  // vuelve a elegir (sin llamar a la API). `fecha-hora` muestra el aviso de que esa hora ya no está disponible.
  useFocusEffect(
    useCallback(() => {
      if (terminando.current) return;
      if (!datosCompletos) router.replace('/solicitar/direccion' as Href);
      else if (horaYaNoVale) router.back();
    }, [datosCompletos, horaYaNoVale, router]),
  );

  if (!seleccion) return null; // useExigirSeleccion ya lleva a elegir tipo de lavado y vehículo

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/solicitar/fecha-hora' as Href));
  const reintentarCarga = () => {
    if (!hayDatos.current) setFase('cargando');
    void cargar();
  };

  // Precio vigente del catálogo para el tipo elegido (no el que se vio al elegir).
  const tipoVigente = catalogo.find((t) => t.id === seleccion.tipoLavadoId) ?? null;
  const tipoNoDisponible = fase === 'listo' && tipoVigente === null;
  const precioVigente = tipoVigente?.precioBase;
  const precioValido = esPrecioValido(precioVigente);
  const precioAntes = seleccion.resumen.precioMostrado;
  const precioCambio = precioValido && esPrecioValido(precioAntes) && precioVigente !== precioAntes;
  const faltaAceptarPrecio = precioCambio && precioAceptado !== precioVigente;

  // HU21: Si el método es PSE, los datos del pagador deben ser válidos según las reglas de Megapagos
  const validacionPse = validarDatosPagadorPSE(datosPagadorPse);
  const metodoValido = subMetodo !== 'pse' || validacionPse.valido;
  const errorNotas = validarNotas(datos.notas ?? '');

  // HU28: además, la política de servicio debe estar aceptada o la casilla marcada.
  const puedeConfirmar =
    fase === 'listo' &&
    !errorNotas &&
    datosCompletos &&
    !horaYaNoVale &&
    !tipoNoDisponible &&
    precioValido &&
    !faltaAceptarPrecio &&
    politica.puedeSolicitar &&
    metodoValido &&
    !enviando;

  // Sale del flujo hacia la confirmación con el último estado de pago conocido.
  const terminar = (servicio: ServicioCreado) => {
    if (!reglas) return;
    terminando.current = true;
    registrarCreado(servicio, reglas.utcOffsetMinutos);
    router.replace('/solicitar/confirmacion' as Href);
  };

  const confirmar = async () => {
    if (envioEnCurso.current || !puedeConfirmar || !reglas || !datos.coordenadas || !horaElegida) return;

    // Antes de enviar: con la hora del servidor más el tiempo que pasó desde que llegó, ¿la franja sigue valiendo?
    // Si ya no vale se avisa aquí mismo (no se manda a otra pantalla: sin red, esa pantalla solo mostraría un error
    // de conexión y se perdería el motivo) y no se llama a la API.
    const ahoraEstimado = new Date(Date.parse(reglas.ahoraUtc) + (Date.now() - cargadoEn.current));
    if (!esFranjaValida(horaElegida, ahoraEstimado, reglas)) {
      setErrorEnvio({ mensaje: 'La hora elegida ya no está disponible. Elige otra', sePuedeRevisar: true });
      return;
    }

    envioEnCurso.current = true;
    setEnviando(true);
    setErrorEnvio(null);

    // HU28: primero se registra la aceptación (con la versión que se mostró), solo si hace falta. Si la versión
    // cambió o no se pudo registrar, no se envía la solicitud: el aviso ya está en pantalla y todo se conserva.
    // `aceptarSiHaceFalta` nunca lanza. Si la creación falla después, la aceptación queda registrada (es correcto).
    const aceptacion = await politica.aceptarSiHaceFalta();
    if (aceptacion !== 'ok') {
      envioEnCurso.current = false;
      setEnviando(false);
      return;
    }

    try {
      // El id se reutiliza solo si no se editó nada desde el intento anterior.
      const id = asegurarId(seleccion);
      const { servicio, pago } = await crearServicioConPago({
        id,
        tipoLavadoId: seleccion.tipoLavadoId,
        vehiculoId: seleccion.vehiculoId,
        lavaderoId: lavadero?.id,
        direccion: normalizarDireccion(datos.direccion),
        latitud: datos.coordenadas.latitud,
        longitud: datos.coordenadas.longitud,
        fechaHoraRecogida: horaElegida,
        indicacionesAcceso: normalizarIndicaciones(datos.indicaciones),
        notas: normalizarNotas(datos.notas),
        pago: datosPagoReq(subMetodo, datosPagadorPse),
      });
      // Éxito (201 o 200): se mantiene el envío «en curso» para que ningún toque tardío envíe de nuevo.
      servicioCreadoRef.current = servicio;

      if (pago.estado === 'pagado') {
        terminar({ ...servicio, estadoPago: 'pagado' });
        return;
      }

      if (pago.metodo === 'breb') {
        // Bre-B: QR y llave en un modal; la persona confirma cuando transfirió o lo deja para más tarde.
        setPagoBreb(pago);
        setModalBrebVisible(true);
        setEnviando(false);
        return;
      }

      // PSE: se abre la pasarela y, al volver, se consulta el estado real (el backend lo sincroniza con Megapagos).
      if (pago.pseURL) await abrirPasarelaPSE(pago.pseURL);
      const estadoPago = await sondearEstadoPago(() => consultarEstadoPago(servicio.id));
      terminar(estadoPago ? { ...servicio, estadoPago } : servicio);
    } catch (error) {
      // Resultado incierto (sin red, tiempo agotado o 5xx) → se conserva el id; rechazo 4xx → se descarta.
      // Excepción (HU28): el 403 de política pendiente también conserva el id (ver idempotencia.ts).
      registrarFalloDeEnvio(error);
      if (esPoliticaPendiente(error)) {
        // La política cambió de versión: se vuelve a consultar, se desmarca la casilla y se avisa; sin error genérico.
        await politica.alPoliticaPendiente();
      } else {
        const estado = (error as { response?: { status?: number } } | null)?.response?.status;
        setErrorEnvio({ mensaje: mensajeDeError(error), sePuedeRevisar: estado === 400 });
      }
      envioEnCurso.current = false;
      setEnviando(false);
    }
  };

  const verificarBrebYTerminar = async () => {
    const servicio = servicioCreadoRef.current;
    if (!servicio) return;
    setVerificandoBreb(true);
    const estadoPago = await sondearEstadoPago(() => consultarEstadoPago(servicio.id), { intentos: 1 });
    setVerificandoBreb(false);
    setModalBrebVisible(false);
    terminar(estadoPago ? { ...servicio, estadoPago } : servicio);
  };

  const cerrarModalBrebYTerminar = () => {
    setModalBrebVisible(false);
    if (servicioCreadoRef.current) terminar(servicioCreadoRef.current);
  };

  const filas: FilaResumen[] = [];
  if (reglas) {
    filas.push(
      { etiqueta: 'Tipo de lavado', valor: tipoVigente?.nombre ?? seleccion.resumen.tipoNombre },
      { etiqueta: 'Precio', valor: formatearCop(precioVigente) },
      { etiqueta: 'Vehículo', valor: seleccion.resumen.vehiculoEtiqueta },
      { etiqueta: 'Método de pago', valor: subMetodo === 'pse' ? 'PSE (Megapagos)' : 'Bre-B (Megapagos)' },
      { etiqueta: 'Lavadero asignado', valor: lavadero?.nombre ?? '—' },
      ...(lavadero?.direccion
        ? [{ etiqueta: 'Dirección del lavadero', valor: lavadero.direccion }]
        : []),
      { etiqueta: 'Dirección de recogida', valor: normalizarDireccion(datos.direccion), onEditar: () => router.navigate('/solicitar/direccion' as Href) },
      {
        etiqueta: 'Fecha y hora',
        valor: horaElegida ? formatearFechaHora(horaElegida, reglas.utcOffsetMinutos) : '',
        onEditar: () => router.navigate('/solicitar/fecha-hora' as Href),
      },
    );
    const indicaciones = normalizarIndicaciones(datos.indicaciones);
    if (indicaciones) filas.push({ etiqueta: 'Indicaciones de acceso', valor: indicaciones, onEditar: () => router.navigate('/solicitar/direccion' as Href) });
    const notas = normalizarNotas(datos.notas);
    if (notas) filas.push({ etiqueta: 'Recomendaciones especiales', valor: notas });
  }

  return (
    <FondoLavado
      titulo="Confirma tu solicitud"
      subtitulo="Revisa los datos antes de confirmar"
      encabezadoFijo
      sinTarjeta
      onVolver={volver}
    >
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : fase === 'error' ? (
        <View>
          <Aviso texto={mensajeError} />
          <Boton texto="Reintentar" onPress={reintentarCarga} />
        </View>
      ) : (
        <>
          {recargaFallida ? <Aviso tipo="info" texto="No pudimos actualizar los datos. Revisa tu conexión; te mostramos los últimos que conocíamos" /> : null}
          {tipoNoDisponible ? (
            <View style={styles.bloque}>
              <Aviso texto="Este tipo de lavado ya no está disponible. Elige otro" />
              <Boton
                texto="Elegir otro tipo de lavado"
                variante="secundario"
                onPress={() => {
                  if (lavadero?.id) {
                    router.replace(`/solicitar/detalle-lavadero?lavaderoId=${lavadero.id}` as Href);
                  } else {
                    router.replace('/reservar-lavado' as Href);
                  }
                }}
              />
            </View>
          ) : null}
          {!tipoNoDisponible && !precioValido ? <Aviso texto="Precio no disponible. Vuelve a intentarlo en un momento" /> : null}
          {precioCambio ? (
            <View style={styles.bloque}>
              <Aviso
                tipo="info"
                texto={`El precio de este lavado cambió: ahora es ${formatearCop(precioVigente)} (antes ${formatearCop(precioAntes)})`}
              />
              {faltaAceptarPrecio ? (
                <Boton texto="Entendido, seguir" variante="secundario" onPress={() => setPrecioAceptado(precioVigente ?? null)} />
              ) : null}
            </View>
          ) : null}

          <ResumenSolicitud filas={filas} nota="El vehículo se devolverá en la misma dirección." />

          {/* HUM4: Campo de notas o recomendaciones especiales del cliente */}
          <View style={styles.seccionNotas}>
            <CampoTexto
              etiqueta="Recomendaciones o notas especiales para el lavado (Opcional)"
              icono="clipboard-text-outline"
              lineas={3}
              value={datos.notas ?? ''}
              onChangeText={(texto) => actualizar({ notas: texto })}
              placeholder="Ej.: Cuidado con el espejo retrovisor derecho, no aplicar abrillantador en llantas..."
              autoCapitalize="sentences"
              maxLength={300}
              ayuda={errorNotas ?? contadorNotas(datos.notas ?? '')}
              ayudaError={errorNotas !== null}
            />
          </View>

          <SelectorMetodoPago
            subMetodo={subMetodo}
            onCambioSubMetodo={setSubMetodo}
            bancos={bancos}
            datosPagadorPse={datosPagadorPse}
            onCambioDatosPagadorPse={setDatosPagadorPse}
            cargandoBancos={cargandoBancos}
            errorBancos={errorBancos}
            onReintentarBancos={() => void cargarBancos()}
          />

          <PoliticaServicio politica={politica} />

          {errorEnvio ? (
            <View style={styles.bloque}>
              <Aviso texto={errorEnvio.mensaje} />
              {errorEnvio.sePuedeRevisar ? (
                <View style={styles.separado}>
                  <Boton texto="Cambiar fecha y hora" variante="secundario" onPress={() => router.navigate('/solicitar/fecha-hora' as Href)} />
                </View>
              ) : null}
            </View>
          ) : null}

          <Boton
            texto={
              errorEnvio || politica.falloAceptar
                ? 'Reintentar'
                : enviando
                  ? 'Procesando pago...'
                  : `Pagar y Agendar (${formatearCop(precioVigente)})`
            }
            onPress={() => void confirmar()}
            deshabilitado={!puedeConfirmar}
            cargando={enviando}
          />

          <ModalPagoBreb
            visible={modalBrebVisible}
            pago={pagoBreb}
            verificando={verificandoBreb}
            onVerificarPago={() => void verificarBrebYTerminar()}
            onCerrar={cerrarModalBrebYTerminar}
          />
        </>
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center' },
  bloque: { marginBottom: 4 },
  seccionNotas: { marginTop: 14, marginBottom: 6 },
  separado: { marginBottom: 16 },
});
