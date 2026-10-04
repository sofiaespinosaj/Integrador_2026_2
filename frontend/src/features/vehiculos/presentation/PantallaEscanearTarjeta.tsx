import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio } from '@/core/ui/tema';
import type { DatosTarjetaPropiedad } from '../domain/tipos';
import { useEscanearTarjeta } from '../application/useEscanearTarjeta';
import { CamaraTarjeta } from './CamaraTarjeta';

interface Props {
  /** Callback al registrar o actualizar el vehículo con éxito. */
  onGuardado: () => void;
  /** Callback al cancelar/cerrar la pantalla. */
  onCancelar: () => void;
  /** ID del vehículo si estamos en modo actualización/re-escaneo. */
  vehiculoId?: string;
  /** Placa registrada esperada para validar que se re-escanee el mismo vehículo. */
  placaEsperada?: string;
}

export interface CampoTarjetaDef {
  clave: keyof DatosTarjetaPropiedad;
  etiqueta: string;
}

export interface GrupoCamposTarjetaDef {
  titulo: string;
  campos: CampoTarjetaDef[];
}

/** Definición de los 24 campos obligatorios organizados por cara de la tarjeta física */
const GRUPOS_CAMPOS: GrupoCamposTarjetaDef[] = [
  {
    titulo: '📄 Datos del Vehículo (Frente)',
    campos: [
      { clave: 'placa',              etiqueta: 'Placa' },
      { clave: 'marca',              etiqueta: 'Marca' },
      { clave: 'linea',              etiqueta: 'Línea' },
      { clave: 'modelo',             etiqueta: 'Modelo (Año)' },
      { clave: 'cilindraje',         etiqueta: 'Cilindrada (CC)' },
      { clave: 'color',              etiqueta: 'Color' },
      { clave: 'servicio',           etiqueta: 'Servicio' },
      { clave: 'claseVehiculo',      etiqueta: 'Clase de Vehículo' },
      { clave: 'tipoCarroceria',     etiqueta: 'Tipo de Carrocería' },
      { clave: 'combustible',        etiqueta: 'Combustible' },
    ],
  },
  {
    titulo: '🔧 Números Técnicos (Frente)',
    campos: [
      { clave: 'licenciaTransito',   etiqueta: 'Licencia de Tránsito N°' },
      { clave: 'numeroMotor',        etiqueta: 'Número de Motor' },
      { clave: 'vin',                etiqueta: 'VIN' },
      { clave: 'chasis',             etiqueta: 'Número de Chasis' },
    ],
  },
  {
    titulo: '👤 Propietario (Frente)',
    campos: [
      { clave: 'propietarioNombres', etiqueta: 'Apellidos y Nombres' },
      { clave: 'cedulaPropietario',  etiqueta: 'Identificación Propietario (C.C.)' },
    ],
  },
  {
    titulo: '🏛️ Tránsito y Legalidad (Reverso)',
    campos: [
      { clave: 'autoridadTransito',     etiqueta: 'Organismo de Tránsito' },
      { clave: 'fechaMatricula',        etiqueta: 'Fecha de Matrícula' },
      { clave: 'fechaExpedicion',       etiqueta: 'Fecha Exp. Lic. Tránsito' },
      { clave: 'declaracionImportacion',etiqueta: 'Declaración de Importación' },
      { clave: 'puertas',               etiqueta: 'Puertas' },
    ],
  },
];

/**
 * Pantalla completa de escaneo y confirmación de Tarjeta de Propiedad (HU03).
 * Soporta registro de nuevo vehículo y re-escaneo para actualización verificando coincidencia de placa.
 * Regla de negocio estricta: NO se permite guardar con ningún campo no detectado; deben estar todos llenos.
 */
export function PantallaEscanearTarjeta({ onGuardado, onCancelar, vehiculoId, placaEsperada }: Props) {
  const {
    estado,
    datos,
    alertas,
    mensajeError,
    runtJobId,
    runtEstado,
    runtDatos,
    runtError,
    escanear,
    esperarResultadoRunt,
    limpiarDatos,
    combinarDatos,
    confirmar,
    reiniciar,
  } = useEscanearTarjeta();

  const [cameraVisible, setCameraVisible] = useState(false);
  const [lado, setLado] = useState<'frente' | 'reverso'>('frente');
  const [datosFrente, setDatosFrente] = useState<any>(null);
  const [datosFrenteExito, setDatosFrenteExito] = useState<{
    placa?: string | null;
    marca?: string | null;
    modelo?: number | null;
  } | null>(null);
  const [errorCaptura, setErrorCaptura] = useState<string | null>(null);

  // Estados de validación oficial en RUNT
  const [validandoRunt, setValidandoRunt] = useState(false);
  const [modalErrorRunt, setModalErrorRunt] = useState<{
    titulo: string;
    mensaje: string;
    tipo: 'inconsistencia' | 'captcha' | 'general';
  } | null>(null);

  const insets = useSafeAreaInsets();

  const esModoActualizacion = Boolean(vehiculoId && placaEsperada);

  const normalizarPlaca = (p?: string | null) => (p || '').replace(/[\s-]+/g, '').toUpperCase();
  const placaDetectada = normalizarPlaca(datos?.placa);
  const placaRequerida = normalizarPlaca(placaEsperada);
  const placaCoincide = !esModoActualizacion || !datos?.placa || placaDetectada === placaRequerida;

  // Validación estricta: todos los 24 campos de la tarjeta deben estar detectados
  const todosLosCampos: CampoTarjetaDef[] = GRUPOS_CAMPOS.flatMap((g) => g.campos);
  const camposFaltantes: CampoTarjetaDef[] = datos
    ? todosLosCampos.filter((campo: CampoTarjetaDef) => {
        const val = datos[campo.clave];
        return val === null || val === undefined || String(val).trim() === '';
      })
    : [];

  const todosCamposLlenos = Boolean(datos && camposFaltantes.length === 0);
  const puedeGuardar = Boolean(
    datos &&
      todosCamposLlenos &&
      (!esModoActualizacion || placaCoincide) &&
      estado !== 'confirmando'
  );

  /** Flujo de escaneo: Frente → confirmación frente → Reverso → Pantalla Validando → Validación RUNT */
  const alCapturar = async (uri: string) => {
    setErrorCaptura(null);

    if (lado === 'frente') {
      const resultado = await escanear(uri, 'frente');

      if (!resultado) {
        setErrorCaptura(
          mensajeError ??
            'No se pudo leer el frente de la tarjeta. Asegúrate de encuadrarla completamente con buena iluminación.'
        );
        return;
      }

      setDatosFrente(resultado);
      setDatosFrenteExito({
        placa: resultado.placa,
        marca: resultado.marca,
        modelo: resultado.modelo,
      });
      setErrorCaptura(null);
    } else {
      // ── CAPTURA DEL REVERSO (2ª IMAGEN) ──
      // Inmediatamente cerramos la cámara y mostramos la pantalla de "Validando información" con spinner
      setCameraVisible(false);
      setValidandoRunt(true);

      const resultadoReverso = await escanear(uri, 'reverso');

      if (!resultadoReverso) {
        setValidandoRunt(false);
        setCameraVisible(true);
        setErrorCaptura(
          mensajeError ??
            'No se pudo leer el reverso de la tarjeta. Asegúrate de que el organismo de tránsito y las fechas estén visibles.'
        );
        return;
      }

      // Esperar activamente la consulta al microservicio RUNT
      const runtResp = await esperarResultadoRunt();
      setValidandoRunt(false);

      const errorMsg = (runtResp?.error || '').toLowerCase();
      const inconsistenciaDetectada =
        runtResp?.resultado?.inconsistencia === true ||
        errorMsg.includes('no corresponden') ||
        errorMsg.includes('inconsistencia');

      const captchaErrorDetectado =
        runtResp?.estado === 'Error' &&
        (errorMsg.includes('captcha') ||
         errorMsg.includes('seguridad') ||
         errorMsg.includes('código no válido') ||
         errorMsg.includes('intentos') ||
         errorMsg.includes('timeout'));

      if (inconsistenciaDetectada) {
        // Regla: No dejar los campos llenos e informar al usuario
        limpiarDatos();
        setDatosFrente(null);
        setLado('frente');
        setModalErrorRunt({
          titulo: 'Inconsistencia de Información',
          mensaje:
            'No se pudo consultar la información en el RUNT porque los datos registrados (placa o documento del propietario) no corresponden con los propietarios activos del vehículo.\n\n¿Deseas volver a escanear la tarjeta?',
          tipo: 'inconsistencia',
        });
        return;
      }

      if (captchaErrorDetectado) {
        // Regla: No dejar los campos llenos e informar al usuario
        limpiarDatos();
        setDatosFrente(null);
        setLado('frente');
        setModalErrorRunt({
          titulo: 'Verificación RUNT no completada',
          mensaje:
            'No fue posible completar la consulta en el portal del RUNT debido a un problema con el código de seguridad (captcha).\n\n¿Deseas volver a intentar el escaneo?',
          tipo: 'captcha',
        });
        return;
      }

      if (runtResp?.estado === 'Error' || !runtResp || !runtResp.resultado?.exito) {
        limpiarDatos();
        setDatosFrente(null);
        setLado('frente');
        setModalErrorRunt({
          titulo: 'No se pudo validar en el RUNT',
          mensaje:
            runtResp?.error ||
            'No fue posible verificar la información del vehículo en el portal del RUNT.\n\n¿Deseas volver a escanear la tarjeta?',
          tipo: 'general',
        });
        return;
      }

      // Éxito: combinamos los datos del OCR con los datos validados del RUNT
      if (datosFrente) {
        combinarDatos(datosFrente, resultadoReverso, alertas, runtResp.resultado);
      }
      setLado('frente');
      setDatosFrenteExito(null);
    }
  };

  const alContinuarReverso = () => {
    setLado('reverso');
    setDatosFrenteExito(null);
    setErrorCaptura(null);
  };

  const alOmitirReverso = () => {
    setCameraVisible(false);
    setLado('frente');
    setDatosFrenteExito(null);
  };

  const alReintentar = () => {
    setErrorCaptura(null);
  };

  const alReescanearDesdeError = () => {
    setModalErrorRunt(null);
    abrirCamara();
  };

  const alCerrarModalError = () => {
    setModalErrorRunt(null);
    reiniciar();
    setDatosFrente(null);
    setLado('frente');
  };

  const alConfirmar = async () => {
    if (!puedeGuardar) {
      return;
    }
    const ok = await confirmar(vehiculoId);
    if (ok) onGuardado();
  };

  const abrirCamara = () => {
    reiniciar();
    setLado('frente');
    setDatosFrente(null);
    setDatosFrenteExito(null);
    setErrorCaptura(null);
    setModalErrorRunt(null);
    setCameraVisible(true);
  };

  /** Formatea el valor para mostrarlo (null/undefined → "No detectado") */
  const formatearValor = (valor: unknown): string => {
    if (valor === null || valor === undefined || String(valor).trim() === '') return 'No detectado';
    return String(valor);
  };

  const confirmando = estado === 'confirmando';
  const tienesDatos = datos !== null;

  return (
    <View style={[styles.contenedor, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={colores.fondo} />

      {/* ── Cabecera ─────────────────────────────────────────────────── */}
      <View style={styles.cabecera}>
        <Pressable
          onPress={onCancelar}
          style={styles.botonVolver}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colores.azul} />
        </Pressable>
        <View style={styles.cabeceraTexto}>
          <Text style={styles.titulo}>
            {esModoActualizacion ? 'Actualizar Vehículo' : 'Tarjeta de Propiedad'}
          </Text>
          <Text style={styles.subtitulo}>
            {esModoActualizacion
              ? `Re-escaneando placa ${placaEsperada}`
              : 'Escanea el documento de tu vehículo'}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Banner informativo de modo re-escaneo */}
        {esModoActualizacion && !tienesDatos && (
          <View style={styles.bannerInfoModo}>
            <MaterialCommunityIcons name="information" size={20} color={colores.azul} />
            <Text style={styles.bannerInfoModoTexto}>
              Vas a re-escanear el vehículo con placa <Text style={{ fontWeight: '800' }}>{placaEsperada}</Text>. Por seguridad, se verificará que la placa de la tarjeta coincida y que todos los campos sean detectados antes de actualizar.
            </Text>
          </View>
        )}

        {/* ── Estado inicial: botón para abrir cámara ───────────────── */}
        {!tienesDatos && estado === 'idle' && (
          <View style={styles.seccionInicial}>
            <View style={styles.iconoTarjeta}>
              <MaterialCommunityIcons name="card-account-details" size={64} color={colores.celeste} />
            </View>
            <Text style={styles.textoInicial}>
              Prepara la Tarjeta de Propiedad de tu vehículo.
            </Text>
            <Text style={styles.textoInicialSub}>
              {esModoActualizacion
                ? `Asegúrate de tener a mano la tarjeta física con placa ${placaEsperada}. Tomaremos fotos de ambos lados y todos los campos deben ser legibles.`
                : 'Tomaremos fotos de ambos lados y extraeremos los datos. Todos los campos de la tarjeta deben ser detectados para poder guardar.'}
            </Text>
            <Pressable
              style={styles.botonEscanear}
              onPress={abrirCamara}
              accessibilityRole="button"
              accessibilityLabel="Escanear tarjeta de propiedad"
            >
              <MaterialCommunityIcons name="camera-plus" size={22} color={colores.blanco} />
              <Text style={styles.botonEscanearTexto}>
                {esModoActualizacion ? 'Iniciar Re-escaneo' : 'Escanear Tarjeta'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* ── Vista de solo lectura de los datos extraídos ──────────── */}
        {tienesDatos && (
          <>
            {/* Validación estricta: Alerta de campos no detectados */}
            {!todosCamposLlenos && (
              <View style={styles.bannerErrorCampos}>
                <MaterialCommunityIcons name="alert-octagon" size={24} color="#C62828" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.bannerErrorCamposTitulo}>
                    No se puede guardar: {camposFaltantes.length} campo{camposFaltantes.length === 1 ? '' : 's'} no detectado{camposFaltantes.length === 1 ? '' : 's'}
                  </Text>
                  <Text style={styles.bannerErrorCamposTexto}>
                    Todos los campos de la tarjeta deben estar llenos para poder {esModoActualizacion ? 'actualizar' : 'registrar'} el vehículo. Por favor presiona "Re-escanear" asegurando buena luz y enfoque.
                  </Text>
                  <Text style={styles.bannerErrorCamposLista}>
                    Faltan: {camposFaltantes.map((c) => c.etiqueta).join(', ')}
                  </Text>
                </View>
              </View>
            )}

            {/* Validación de coincidencia de placa en modo actualización */}
            {esModoActualizacion && datos.placa && (
              !placaCoincide ? (
                <View style={styles.bannerErrorPlaca}>
                  <MaterialCommunityIcons name="alert-octagon" size={24} color="#C62828" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bannerErrorPlacaTitulo}>La placa no coincide</Text>
                    <Text style={styles.bannerErrorPlacaTexto}>
                      La tarjeta escaneada tiene placa <Text style={{ fontWeight: '800' }}>{datos.placa}</Text>, pero este vehículo registrado tiene placa <Text style={{ fontWeight: '800' }}>{placaEsperada}</Text>. Debes escanear la misma tarjeta de propiedad para actualizarlo.
                    </Text>
                  </View>
                </View>
              ) : (
                todosCamposLlenos && (
                  <View style={styles.bannerExitoPlaca}>
                    <MaterialCommunityIcons name="check-decagram" size={24} color="#2E7D32" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bannerExitoPlacaTitulo}>Vehículo verificado y completo</Text>
                      <Text style={styles.bannerExitoPlacaTexto}>
                        La placa <Text style={{ fontWeight: '800' }}>{datos.placa}</Text> coincide y todos los campos fueron detectados con éxito. Puedes guardar los cambios.
                      </Text>
                    </View>
                  </View>
                )
              )
            )}

            {/* Banner de éxito en registro nuevo con todos los campos completos */}
            {!esModoActualizacion && todosCamposLlenos && (
              <View style={styles.bannerExitoPlaca}>
                <MaterialCommunityIcons name="check-decagram" size={24} color="#2E7D32" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.bannerExitoPlacaTitulo}>Todos los datos detectados</Text>
                  <Text style={styles.bannerExitoPlacaTexto}>
                    Los 24 campos requeridos de la tarjeta de propiedad fueron extraídos correctamente.
                  </Text>
                </View>
              </View>
            )}

            {/* Alertas del OCR */}
            {alertas.length > 0 && (
              <View style={styles.alertasContainer}>
                <MaterialCommunityIcons name="alert-outline" size={18} color="#E65100" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.alertasTitulo}>Avisos del OCR:</Text>
                  {alertas.map((a, i) => (
                    <Text key={i} style={styles.alertasItem}>· {a}</Text>
                  ))}
                </View>
              </View>
            )}

            {/* Banner de Verificación Oficial en RUNT */}
            {runtDatos && runtDatos.exito && !runtDatos.inconsistencia && (
              <View style={styles.bannerRuntExito}>
                <MaterialCommunityIcons name="shield-check" size={24} color="#2E7D32" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.bannerRuntExitoTitulo}>
                    Vehículo Verificado en RUNT ({runtDatos.vehiculo?.estado_vehiculo || 'ACTIVO'})
                  </Text>
                  <Text style={styles.bannerRuntExitoTexto}>
                    Licencia: {runtDatos.vehiculo?.nro_licencia_transito || datos.licenciaTransito || 'Validada'} · {runtDatos.informacion_general?.marca || datos.marca} {runtDatos.informacion_general?.linea || datos.linea}
                    {runtDatos.soat?.estado ? ` · SOAT ${runtDatos.soat.estado}` : ''}
                    {runtDatos.rtm?.vigente ? ` · RTM Vigente: ${runtDatos.rtm.vigente}` : ''}
                  </Text>
                </View>
              </View>
            )}

            {/* Aviso de solo lectura */}
            <View style={styles.avisoLectura}>
              <MaterialCommunityIcons name="lock-outline" size={16} color={colores.azul} />
              <Text style={styles.avisoLecturaTexto}>
                Datos extraídos automáticamente. Solo lectura — no es posible editar manualmente.
              </Text>
            </View>

            {/* Grupos de campos */}
            {GRUPOS_CAMPOS.map((grupo) => (
              <View key={grupo.titulo} style={styles.grupo}>
                <Text style={styles.grupoTitulo}>{grupo.titulo}</Text>
                {grupo.campos.map((campo: CampoTarjetaDef) => {
                  const valor = datos[campo.clave];
                  const faltante = valor === null || valor === undefined || String(valor).trim() === '';

                  return (
                    <View key={campo.clave} style={styles.campoFila}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Text style={styles.campoEtiqueta}>
                          {campo.etiqueta}
                          <Text style={styles.campoAsteriscoRojo}> *</Text>
                        </Text>
                        {faltante && (
                          <Text style={styles.badgeFaltante}>Obligatorio</Text>
                        )}
                      </View>
                      <View style={[styles.campoValorBox, faltante && styles.campoValorBoxFaltante]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {faltante && (
                            <MaterialCommunityIcons name="alert-circle" size={16} color={colores.error} />
                          )}
                          <Text style={[styles.campoValor, faltante && styles.campoValorFaltante]}>
                            {faltante ? 'No detectado' : formatearValor(valor)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}

            {/* ── Documentos RUNT: SOAT y Tecnomecánica (Fase 4) ── */}
            {(datos.soatInfo || datos.rtmInfo || runtDatos) && (
              <View style={styles.grupo}>
                <Text style={styles.grupoTitulo}>🛡️ Seguros y Estado Legal (RUNT)</Text>

                {/* Fila SOAT */}
                <View style={styles.campoFila}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={styles.campoEtiqueta}>Póliza SOAT</Text>
                    {datos.soatInfo?.estado === 'VIGENTE' ? (
                      <View style={[styles.badgeVigencia, styles.badgeVigente]}>
                        <MaterialCommunityIcons name="check-circle" size={14} color="#1B5E20" />
                        <Text style={styles.badgeVigenteTexto}>Vigente</Text>
                      </View>
                    ) : (
                      <View style={[styles.badgeVigencia, styles.badgeNoVigente]}>
                        <MaterialCommunityIcons name="close-circle" size={14} color="#B71C1C" />
                        <Text style={styles.badgeNoVigenteTexto}>No Vigente</Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.campoValorBox}>
                    <Text style={styles.campoValor}>
                      {datos.soatInfo?.estado === 'VIGENTE'
                        ? `Vigente (Vence: ${datos.soatInfo?.fecha_fin_vigencia || 'N/A'})`
                        : (datos.soatInfo?.estado ? `No Vigente (Venció: ${datos.soatInfo?.fecha_fin_vigencia || 'N/A'})` : 'No Registrado')}
                    </Text>
                  </View>
                </View>

                {/* Fila Tecnomecánica */}
                <View style={styles.campoFila}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={styles.campoEtiqueta}>Revisión Técnico Mecánica (RTM)</Text>
                    {datos.rtmInfo?.vigente?.toUpperCase() === 'SI' ? (
                      <View style={[styles.badgeVigencia, styles.badgeVigente]}>
                        <MaterialCommunityIcons name="check-circle" size={14} color="#1B5E20" />
                        <Text style={styles.badgeVigenteTexto}>Vigente</Text>
                      </View>
                    ) : (
                      <View style={[styles.badgeVigencia, styles.badgeNoVigente]}>
                        <MaterialCommunityIcons name="close-circle" size={14} color="#B71C1C" />
                        <Text style={styles.badgeNoVigenteTexto}>No Vigente</Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.campoValorBox}>
                    <Text style={styles.campoValor}>
                      {datos.rtmInfo?.vigente?.toUpperCase() === 'SI'
                        ? `Vigente (Vence: ${datos.rtmInfo?.fecha_vigencia || 'N/A'})`
                        : (datos.rtmInfo ? `No Vigente (Venció: ${datos.rtmInfo?.fecha_vigencia || 'N/A'})` : 'No Registrado')}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Confianza del OCR */}
            {datos.confianzaGeneral !== null && (
              <View style={styles.confianzaRow}>
                <MaterialCommunityIcons name="chart-line" size={14} color={colores.textoSuave} />
                <Text style={styles.confianzaTexto}>
                  Confianza OCR: {Math.round((datos.confianzaGeneral ?? 0) * 100)}%
                </Text>
              </View>
            )}

            {/* Mensaje de error al confirmar */}
            {mensajeError && estado === 'error' && (
              <View style={styles.errorBox}>
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colores.error} />
                <Text style={styles.errorTexto}>{mensajeError}</Text>
              </View>
            )}

            {/* ── Acciones ─────────────────────────────────────────── */}
            <View style={styles.acciones}>
              {/* Botón Cancelar: siempre se puede devolver sin modificar nada */}
              <Pressable
                style={styles.botonCancelar}
                onPress={onCancelar}
                disabled={confirmando}
                accessibilityRole="button"
                accessibilityLabel="Cancelar y volver sin cambios"
              >
                <Text style={styles.botonCancelarTexto}>Cancelar</Text>
              </Pressable>

              {/* Re-escanear: opción necesaria si algún campo no fue detectado */}
              <Pressable
                style={styles.botonSecundario}
                onPress={abrirCamara}
                disabled={confirmando}
                accessibilityRole="button"
                accessibilityLabel="Escanear de nuevo"
              >
                <MaterialCommunityIcons name="camera-retake" size={18} color={colores.azul} />
                <Text style={styles.botonSecundarioTexto}>Re-escanear</Text>
              </Pressable>

              {/* Confirmar y guardar / actualizar (bloqueado si falta algún campo) */}
              <Pressable
                style={[
                  styles.botonPrimario,
                  !puedeGuardar && styles.botonPrimarioDesactivado,
                ]}
                onPress={alConfirmar}
                disabled={!puedeGuardar}
                accessibilityRole="button"
                accessibilityLabel={
                  !todosCamposLlenos
                    ? 'No se puede guardar: faltan campos por detectar'
                    : esModoActualizacion
                    ? 'Guardar y actualizar vehículo'
                    : 'Confirmar y guardar vehículo'
                }
              >
                {confirmando ? (
                  <ActivityIndicator size="small" color={colores.blanco} />
                ) : (
                  <>
                    <MaterialCommunityIcons
                      name={puedeGuardar ? 'check-circle' : 'lock'}
                      size={18}
                      color={colores.blanco}
                    />
                    <Text style={styles.botonPrimarioTexto}>
                      {esModoActualizacion ? 'Guardar' : 'Confirmar'}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>

      {/* ── Modal de cámara ────────────────────────────────────────── */}
      <Modal
        visible={cameraVisible}
        animationType="slide"
        presentationStyle={Platform.OS === 'ios' ? 'fullScreen' : undefined}
        statusBarTranslucent
        onRequestClose={() => setCameraVisible(false)}
      >
        <StatusBar barStyle="light-content" backgroundColor="#000" />
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <CamaraTarjeta
            onFotoCapturada={alCapturar}
            procesando={estado === 'procesando'}
            lado={lado}
            datosFrenteExito={datosFrenteExito}
            onContinuarReverso={alContinuarReverso}
            onOmitirReverso={alOmitirReverso}
            errorMensaje={errorCaptura}
            onReintentar={alReintentar}
          />

          <Pressable
            style={[styles.botonCerrarModal, { top: insets.top + 10 }]}
            onPress={() => setCameraVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Cerrar cámara"
          >
            <MaterialCommunityIcons name="close" size={24} color="#fff" />
          </Pressable>
        </View>
      </Modal>

      {/* ── Pantalla de Carga: Validando información con el RUNT ── */}
      {validandoRunt && (
        <View style={styles.pantallaValidandoRuntCompleta}>
          <View style={styles.modalValidandoTarjeta}>
            <View style={styles.iconoCargandoContenedor}>
              <ActivityIndicator size="large" color={colores.celeste} />
            </View>

            <Text style={styles.modalValidandoTitulo}>Validando información</Text>

            <Text style={styles.modalValidandoSubtitulo}>
              Estamos consultando los registros oficiales del vehículo en el portal del RUNT...
            </Text>

            <View style={styles.modalValidandoPasos}>
              <View style={styles.pasoFila}>
                <MaterialCommunityIcons name="check-circle" size={18} color="#2E7D32" />
                <Text style={styles.pasoTextoCompletado}>Foto del frente procesada</Text>
              </View>
              <View style={styles.pasoFila}>
                <MaterialCommunityIcons name="check-circle" size={18} color="#2E7D32" />
                <Text style={styles.pasoTextoCompletado}>Foto del reverso procesada</Text>
              </View>
              <View style={styles.pasoFila}>
                <ActivityIndicator size="small" color={colores.azul} style={{ width: 18 }} />
                <Text style={styles.pasoTextoActivo}>Consultando registros en el RUNT...</Text>
              </View>
            </View>

            <Text style={styles.modalValidandoPie}>
              Esto puede tomar unos segundos mientras se valida el estado del vehículo.
            </Text>
          </View>
        </View>
      )}

      {/* ── Vista de Error en Consulta RUNT (Inconsistencia o Captcha) ── */}
      {modalErrorRunt !== null && (
        <View style={styles.modalErrorOverlayCompleto}>
          <View style={styles.modalErrorTarjeta}>
            <View
              style={[
                styles.modalErrorIconoBox,
                {
                  backgroundColor:
                    modalErrorRunt.tipo === 'inconsistencia'
                      ? '#FFEBEE'
                      : modalErrorRunt.tipo === 'captcha'
                      ? '#FFF8E1'
                      : '#F5F5F5',
                },
              ]}
            >
              <MaterialCommunityIcons
                name={
                  modalErrorRunt.tipo === 'inconsistencia'
                    ? 'alert-octagon'
                    : modalErrorRunt.tipo === 'captcha'
                    ? 'shield-alert'
                    : 'alert-circle'
                }
                size={40}
                color={
                  modalErrorRunt.tipo === 'inconsistencia'
                    ? '#C62828'
                    : modalErrorRunt.tipo === 'captcha'
                    ? '#F57F17'
                    : colores.azul
                }
              />
            </View>

            <Text style={styles.modalErrorTitulo}>{modalErrorRunt.titulo}</Text>
            <Text style={styles.modalErrorMensaje}>{modalErrorRunt.mensaje}</Text>

            <View style={styles.modalErrorBotones}>
              <Pressable
                style={styles.modalErrorBotonReintentar}
                onPress={alReescanearDesdeError}
                accessibilityRole="button"
                accessibilityLabel="Volver a escanear"
              >
                <MaterialCommunityIcons name="camera-retake" size={20} color={colores.blanco} />
                <Text style={styles.modalErrorBotonReintentarTexto}>Volver a escanear</Text>
              </Pressable>

              <Pressable
                style={styles.modalErrorBotonCancelar}
                onPress={alCerrarModalError}
                accessibilityRole="button"
                accessibilityLabel="Cancelar"
              >
                <Text style={styles.modalErrorBotonCancelarTexto}>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },

  cabecera: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colores.borde, backgroundColor: colores.blanco, gap: 12 },
  botonVolver: { padding: 4 },
  cabeceraTexto: { flex: 1 },
  titulo:    { fontSize: 18, fontWeight: '800', color: colores.texto },
  subtitulo: { fontSize: 12, color: colores.textoSuave, marginTop: 2 },

  scroll: { padding: 16, gap: 16 },

  bannerInfoModo: {
    backgroundColor: colores.infoFondo,
    borderRadius: radio.campo,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#BBDEFB',
  },
  bannerInfoModoTexto: {
    flex: 1,
    fontSize: 12,
    color: colores.info,
    lineHeight: 17,
  },

  bannerErrorCampos: {
    backgroundColor: '#FFEBEE',
    borderRadius: radio.campo,
    padding: 14,
    flexDirection: 'row',
    gap: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#C62828',
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  bannerErrorCamposTitulo: {
    fontSize: 14,
    fontWeight: '800',
    color: '#C62828',
  },
  bannerErrorCamposTexto: {
    fontSize: 12,
    color: '#B71C1C',
    marginTop: 3,
    lineHeight: 17,
  },
  bannerErrorCamposLista: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D32F2F',
    marginTop: 6,
  },

  bannerErrorPlaca: {
    backgroundColor: '#FFEBEE',
    borderRadius: radio.campo,
    padding: 14,
    flexDirection: 'row',
    gap: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#C62828',
    alignItems: 'center',
  },
  bannerErrorPlacaTitulo: {
    fontSize: 14,
    fontWeight: '800',
    color: '#C62828',
  },
  bannerErrorPlacaTexto: {
    fontSize: 12,
    color: '#B71C1C',
    marginTop: 2,
    lineHeight: 17,
  },

  bannerExitoPlaca: {
    backgroundColor: '#E8F5E9',
    borderRadius: radio.campo,
    padding: 14,
    flexDirection: 'row',
    gap: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#2E7D32',
    alignItems: 'center',
  },
  bannerExitoPlacaTitulo: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1B5E20',
  },
  bannerExitoPlacaTexto: {
    fontSize: 12,
    color: '#2E7D32',
    marginTop: 2,
    lineHeight: 17,
  },

  seccionInicial: { alignItems: 'center', gap: 16, paddingVertical: 32 },
  iconoTarjeta:   { backgroundColor: colores.espuma, borderRadius: 56, padding: 20 },
  textoInicial:    { fontSize: 16, fontWeight: '700', color: colores.texto, textAlign: 'center' },
  textoInicialSub: { fontSize: 13, color: colores.textoSuave, textAlign: 'center', lineHeight: 19, paddingHorizontal: 16 },
  botonEscanear:       { backgroundColor: colores.azul, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 28, paddingVertical: 14, borderRadius: radio.boton, elevation: 4 },
  botonEscanearTexto:  { color: colores.blanco, fontWeight: '800', fontSize: 16 },

  alertasContainer: { backgroundColor: '#FFF3E0', borderRadius: radio.campo, padding: 14, flexDirection: 'row', gap: 10, borderLeftWidth: 4, borderLeftColor: '#E65100' },
  alertasTitulo:    { fontSize: 13, fontWeight: '700', color: '#E65100' },
  alertasItem:      { fontSize: 12, color: '#5D4037', marginTop: 2 },

  avisoLectura: { backgroundColor: colores.infoFondo, borderRadius: radio.campo, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  avisoLecturaTexto: { flex: 1, fontSize: 12, color: colores.info, lineHeight: 17 },

  grupo:       { backgroundColor: colores.blanco, borderRadius: radio.tarjeta, padding: 16, gap: 12, elevation: 1, shadowColor: colores.azulProfundo, shadowOpacity: 0.05, shadowRadius: 6 },
  grupoTitulo: { fontSize: 14, fontWeight: '800', color: colores.azulProfundo, marginBottom: 4 },

  campoFila:     { gap: 4 },
  campoEtiqueta: { fontSize: 11, fontWeight: '700', color: colores.textoSuave, textTransform: 'uppercase', letterSpacing: 0.5 },
  campoAsteriscoRojo: { color: colores.error, fontWeight: '900' },
  badgeFaltante: {
    backgroundColor: '#FFCDD2',
    color: '#B71C1C',
    fontSize: 9,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    textTransform: 'uppercase',
  },
  campoValorBox: { backgroundColor: colores.fondo, borderRadius: radio.campo, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: colores.borde },
  campoValorBoxFaltante: { backgroundColor: '#FFEBEE', borderColor: '#EF5350', borderWidth: 1.5 },
  campoValor:    { fontSize: 14, color: colores.texto, fontWeight: '500' },
  campoValorFaltante: { color: '#C62828', fontWeight: '700' },

  confianzaRow:  { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-end', opacity: 0.7 },
  confianzaTexto: { fontSize: 11, color: colores.textoSuave },

  errorBox:  { backgroundColor: colores.errorFondo, borderRadius: radio.campo, padding: 14, flexDirection: 'row', gap: 10, borderLeftWidth: 4, borderLeftColor: colores.error },
  errorTexto: { flex: 1, fontSize: 13, color: colores.error, lineHeight: 18 },

  acciones: { flexDirection: 'row', gap: 8, marginTop: 4 },
  botonCancelar: {
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radio.boton,
    backgroundColor: colores.fondo,
    borderWidth: 1.5,
    borderColor: colores.borde,
  },
  botonCancelarTexto: {
    color: colores.textoSuave,
    fontWeight: '700',
    fontSize: 13,
  },
  botonSecundario: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: colores.azul,
    borderRadius: radio.boton,
    paddingVertical: 14,
  },
  botonSecundarioTexto: { color: colores.azul, fontWeight: '700', fontSize: 13 },
  botonPrimario: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colores.azul,
    borderRadius: radio.boton,
    paddingVertical: 14,
    elevation: 3,
  },
  botonPrimarioDesactivado: { opacity: 0.45, backgroundColor: '#9E9E9E' },
  botonPrimarioTexto: { color: colores.blanco, fontWeight: '800', fontSize: 14 },

  botonCerrarModal: {
    position: 'absolute',
    left: 16,
    zIndex: 50,
    elevation: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 22,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },

  bannerRuntExito: {
    backgroundColor: '#E8F5E9',
    borderRadius: radio.campo,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#81C784',
  },
  bannerRuntExitoTitulo: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1B5E20',
  },
  bannerRuntExitoTexto: {
    fontSize: 12,
    color: '#2E7D32',
    marginTop: 2,
    lineHeight: 16,
  },

  pantallaValidandoRuntCompleta: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99999,
    elevation: 9999,
    backgroundColor: 'rgba(10, 25, 47, 0.90)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalValidandoTarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    gap: 14,
  },
  iconoCargandoContenedor: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  modalValidandoTitulo: {
    fontSize: 18,
    fontWeight: '800',
    color: colores.azulProfundo,
    textAlign: 'center',
  },
  modalValidandoSubtitulo: {
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 18,
  },
  modalValidandoPasos: {
    width: '100%',
    backgroundColor: colores.fondo,
    borderRadius: radio.campo,
    padding: 14,
    gap: 10,
    marginVertical: 4,
  },
  pasoFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pasoTextoCompletado: {
    fontSize: 12,
    color: '#2E7D32',
    fontWeight: '600',
  },
  pasoTextoActivo: {
    fontSize: 12,
    color: colores.azul,
    fontWeight: '700',
  },
  modalValidandoPie: {
    fontSize: 11,
    color: colores.textoSuave,
    textAlign: 'center',
  },

  modalErrorOverlayCompleto: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99999,
    elevation: 9999,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalErrorTarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    gap: 12,
  },
  modalErrorIconoBox: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  modalErrorTitulo: {
    fontSize: 17,
    fontWeight: '800',
    color: colores.texto,
    textAlign: 'center',
  },
  modalErrorMensaje: {
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 19,
  },
  modalErrorBotones: {
    width: '100%',
    gap: 10,
    marginTop: 10,
  },
  modalErrorBotonReintentar: {
    backgroundColor: colores.azul,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radio.boton,
    paddingVertical: 14,
    elevation: 3,
  },
  modalErrorBotonReintentarTexto: {
    color: colores.blanco,
    fontWeight: '800',
    fontSize: 14,
  },
  modalErrorBotonCancelar: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalErrorBotonCancelarTexto: {
    color: colores.textoSuave,
    fontWeight: '700',
    fontSize: 13,
  },
  badgeVigencia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  badgeVigente: {
    backgroundColor: '#E8F5E9',
  },
  badgeVigenteTexto: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1B5E20',
  },
  badgeNoVigente: {
    backgroundColor: '#FFEBEE',
  },
  badgeNoVigenteTexto: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B71C1C',
  },
});
