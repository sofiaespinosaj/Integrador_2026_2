import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { mensajeDeError } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { CampoTelefonoPerfil } from '@/features/auth/presentation/CampoTelefonoPerfil';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores } from '@/core/ui/tema';
import { BotonVerificacionDidit } from '@/features/didit/presentation/BotonVerificacionDidit';
import { AvatarPerfil } from '@/features/perfil-foto/presentation/AvatarPerfil';
import { EnlaceEliminarCuenta } from '@/features/cuenta/presentation/EnlaceEliminarCuenta';
import { EnlaceRevocarBiometria } from '@/features/cuenta/presentation/EnlaceRevocarBiometria';
import { ConAutorizacionBiometrica } from '@/features/legal/ConAutorizacionBiometrica';
import { obtenerMisVehiculos, eliminarVehiculo } from '@/features/vehiculos/infrastructure/vehiculosApi';
import type { VehiculoRegistrado } from '@/features/vehiculos/domain/tipos';
import {
  consultarDetalleLicencia,
  type ConductorLicenciaDetalleResponse,
} from '@/features/didit/infrastructure/didit-licencia-api';
import { TarjetaDatosBancarios } from '@/features/cuenta/presentation/TarjetaDatosBancarios';
import { getMisDatosBancarios } from '@/features/cuenta/infrastructure/datosBancariosApi';
import { abrirCanalDatosBancarios } from '@/features/cuenta/infrastructure/canalDatosBancarios';
import type { DatosBancariosRespuesta } from '@/features/cuenta/domain/datosBancarios';
import {
  obtenerPreferenciaRecordatorios,
  actualizarPreferenciaRecordatorios,
} from '@/features/recordatorios/infrastructure/recordatoriosApi';
import { alternarPreferenciaRecordatorio } from '@/features/recordatorios/application/controladorPreferencia';
import { TarjetaMisDevoluciones } from '@/features/servicios/presentation/TarjetaMisDevoluciones';


type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

function ItemPerfil({ icono, etiqueta, valor }: { icono: Icono; etiqueta: string; valor?: string }) {
  if (!valor) return null;
  return (
    <View style={styles.itemPerfil}>
      <View style={styles.itemIcono}>
        <MaterialCommunityIcons name={icono} size={20} color={colores.azul} />
      </View>
      <View style={styles.itemInfo}>
        <Text style={styles.itemEtiqueta}>{etiqueta}</Text>
        <Text style={styles.itemValor}>{valor}</Text>
      </View>
    </View>
  );
}

function TarjetaVehiculo({
  vehiculo,
  expandido,
  onToggleDetalles,
  onEliminar,
  eliminando,
}: {
  vehiculo: VehiculoRegistrado;
  expandido: boolean;
  onToggleDetalles: () => void;
  onEliminar: (vehiculoId: string, placa: string) => void;
  eliminando: boolean;
}) {
  return (
    <View style={styles.tarjetaVehiculo}>
      {/* Encabezado: Placa estilo colombiano + Marca/Línea/Modelo */}
      <View style={styles.vehiculoEncabezado}>
        <View style={styles.placaContenedor}>
          <Text style={styles.placaTexto}>{vehiculo.placa}</Text>
          <Text style={styles.placaPais}>COLOMBIA</Text>
        </View>
        <View style={styles.vehiculoInfoPrincipal}>
          <Text style={styles.vehiculoTitulo} numberOfLines={1}>
            {[vehiculo.marca, vehiculo.linea].filter(Boolean).join(' ') || 'Vehículo'}
          </Text>
          <Text style={styles.vehiculoSubtitulo} numberOfLines={1}>
            {vehiculo.modelo ? `Mod. ${vehiculo.modelo}` : ''}
            {vehiculo.modelo && vehiculo.color ? ' • ' : ''}
            {vehiculo.color ? vehiculo.color : ''}
          </Text>
        </View>
      </View>

      {/* Chips con datos destacados */}
      <View style={styles.vehiculoChips}>
        {vehiculo.claseVehiculo ? (
          <View style={styles.chip}>
            <MaterialCommunityIcons name="car-info" size={13} color={colores.azul} />
            <Text style={styles.chipTexto}>{vehiculo.claseVehiculo}</Text>
          </View>
        ) : null}
        {vehiculo.combustible ? (
          <View style={styles.chip}>
            <MaterialCommunityIcons name="gas-station" size={13} color={colores.azul} />
            <Text style={styles.chipTexto}>{vehiculo.combustible}</Text>
          </View>
        ) : null}
        {vehiculo.cilindraje ? (
          <View style={styles.chip}>
            <MaterialCommunityIcons name="engine" size={13} color={colores.azul} />
            <Text style={styles.chipTexto}>{vehiculo.cilindraje} cc</Text>
          </View>
        ) : null}
        {vehiculo.servicio ? (
          <View style={styles.chip}>
            <MaterialCommunityIcons name="shield-car" size={13} color={colores.azul} />
            <Text style={styles.chipTexto}>{vehiculo.servicio}</Text>
          </View>
        ) : null}

        {/* Chip SOAT Vigencia */}
        <View
          style={[
            styles.chip,
            vehiculo.soatInfo?.estado === 'VIGENTE'
              ? { backgroundColor: '#E8F5E9' }
              : { backgroundColor: '#FFEBEE' },
          ]}
        >
          <MaterialCommunityIcons
            name={vehiculo.soatInfo?.estado === 'VIGENTE' ? 'shield-check' : 'shield-alert'}
            size={13}
            color={vehiculo.soatInfo?.estado === 'VIGENTE' ? '#1B5E20' : '#B71C1C'}
          />
          <Text
            style={[
              styles.chipTexto,
              {
                color: vehiculo.soatInfo?.estado === 'VIGENTE' ? '#1B5E20' : '#B71C1C',
                fontWeight: '700',
              },
            ]}
          >
            SOAT {vehiculo.soatInfo?.estado === 'VIGENTE' ? 'Vigente' : 'No Vigente'}
          </Text>
        </View>

        {/* Chip Tecnomecánica Vigencia */}
        {vehiculo.rtmInfo && (
          <View
            style={[
              styles.chip,
              vehiculo.rtmInfo?.vigente?.toUpperCase() === 'SI'
                ? { backgroundColor: '#E8F5E9' }
                : { backgroundColor: '#FFEBEE' },
            ]}
          >
            <MaterialCommunityIcons
              name={
                vehiculo.rtmInfo?.vigente?.toUpperCase() === 'SI'
                  ? 'check-decagram'
                  : 'alert-decagram'
              }
              size={13}
              color={
                vehiculo.rtmInfo?.vigente?.toUpperCase() === 'SI' ? '#1B5E20' : '#B71C1C'
              }
            />
            <Text
              style={[
                styles.chipTexto,
                {
                  color:
                    vehiculo.rtmInfo?.vigente?.toUpperCase() === 'SI'
                      ? '#1B5E20'
                      : '#B71C1C',
                  fontWeight: '700',
                },
              ]}
            >
              RTM {vehiculo.rtmInfo?.vigente?.toUpperCase() === 'SI' ? 'Vigente' : 'No Vigente'}
            </Text>
          </View>
        )}
      </View>

      {/* Botón para alternar ficha técnica detallada */}
      <Pressable
        style={styles.botonDetalles}
        onPress={onToggleDetalles}
        accessibilityRole="button"
      >
        <Text style={styles.botonDetallesTexto}>
          {expandido ? 'Ocultar ficha técnica' : 'Ver ficha técnica completa'}
        </Text>
        <MaterialCommunityIcons
          name={expandido ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colores.azul}
        />
      </Pressable>

      {expandido && (
        <View style={styles.detallesTecnicos}>
          {/* Documentos RUNT: SOAT y Tecnomecánica */}
          <ItemPerfil
            icono="shield-check-outline"
            etiqueta="Póliza SOAT"
            valor={
              vehiculo.soatInfo?.estado === 'VIGENTE'
                ? `Vigente (Vence: ${vehiculo.soatInfo?.fecha_fin_vigencia || 'N/A'})`
                : (vehiculo.soatInfo?.estado ? `No Vigente (Venció: ${vehiculo.soatInfo?.fecha_fin_vigencia || 'N/A'})` : 'No Registrado')
            }
          />
          <ItemPerfil
            icono="wrench-check-outline"
            etiqueta="Revisión Técnico Mecánica (RTM)"
            valor={
              vehiculo.rtmInfo?.vigente?.toUpperCase() === 'SI'
                ? `Vigente (Vence: ${vehiculo.rtmInfo?.fecha_vigencia || 'N/A'})`
                : (vehiculo.rtmInfo ? `No Vigente (Venció: ${vehiculo.rtmInfo?.fecha_vigencia || 'N/A'})` : 'No Registrado')
            }
          />

          <ItemPerfil icono="car-side" etiqueta="Tipo de carrocería" valor={vehiculo.tipoCarroceria ?? undefined} />
          <ItemPerfil icono="engine-outline" etiqueta="Número de motor" valor={vehiculo.numeroMotor ?? undefined} />
          <ItemPerfil icono="barcode" etiqueta="VIN / Chasis" valor={vehiculo.vin || vehiculo.chasis || undefined} />
          <ItemPerfil icono="card-text-outline" etiqueta="Licencia de tránsito" valor={vehiculo.licenciaTransito ?? undefined} />
          <ItemPerfil icono="car-door" etiqueta="Puertas" valor={vehiculo.puertas ? `${vehiculo.puertas}` : undefined} />
          <ItemPerfil icono="account-tie" etiqueta="Propietario" valor={vehiculo.propietarioNombres ?? undefined} />
          <ItemPerfil icono="card-account-details-outline" etiqueta="Cédula propietario" valor={vehiculo.cedulaPropietario ?? undefined} />
          <ItemPerfil icono="bank" etiqueta="Autoridad de tránsito" valor={vehiculo.autoridadTransito ?? undefined} />
          <ItemPerfil icono="calendar-range" etiqueta="Fecha de matrícula" valor={vehiculo.fechaMatricula ?? undefined} />
          <ItemPerfil icono="calendar-check" etiqueta="Fecha de expedición" valor={vehiculo.fechaExpedicion ?? undefined} />

          {/* Botones de acción del vehículo */}
          <View style={styles.accionesVehiculoFila}>
            <Pressable
              style={styles.botonReescanearVehiculo}
              onPress={() =>
                router.push({
                  pathname: '/escanear-tarjeta',
                  params: {
                    vehiculoId: vehiculo.id,
                    placaEsperada: vehiculo.placa,
                  },
                } as never)
              }
              accessibilityRole="button"
              accessibilityLabel={`Volver a escanear tarjeta de este vehículo ${vehiculo.placa}`}
            >
              <MaterialCommunityIcons name="camera-retake-outline" size={17} color={colores.azul} />
              <Text style={styles.botonReescanearVehiculoTexto}>Re-escanear</Text>
            </Pressable>

            <Pressable
              style={styles.botonEliminarVehiculo}
              onPress={() => onEliminar(vehiculo.id, vehiculo.placa)}
              disabled={eliminando}
              accessibilityRole="button"
              accessibilityLabel={`Eliminar vehículo ${vehiculo.placa}`}
            >
              {eliminando ? (
                <ActivityIndicator size="small" color={colores.error} />
              ) : (
                <>
                  <MaterialCommunityIcons name="trash-can-outline" size={17} color={colores.error} />
                  <Text style={styles.botonEliminarVehiculoTexto}>Eliminar</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

export default function PerfilScreen() {
  const { user, updateProfile, logout, refrescarUsuario } = useAuth();
  const esConductor = user?.role === 'conductor';
  const esLavadero = user?.role === 'lavadero';
  const { seccion } = useLocalSearchParams<{ seccion?: string }>();

  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  // Estados de los desplegables del perfil (cerrados por defecto tanto para cliente como para conductor)
  const [seccionPersonalAbierta, setSeccionPersonalAbierta] = useState(false);
  const [seccionVehiculosAbierta, setSeccionVehiculosAbierta] = useState(false);
  const [seccionLicenciaAbierta, setSeccionLicenciaAbierta] = useState(seccion === 'licencia');

  useEffect(() => {
    if (seccion === 'licencia') {
      const t = setTimeout(() => setSeccionLicenciaAbierta(true), 0);
      return () => clearTimeout(t);
    }
  }, [seccion]);
  const [vehiculos, setVehiculos] = useState<VehiculoRegistrado[]>([]);
  const [cargandoVehiculos, setCargandoVehiculos] = useState(false);
  const [errorVehiculos, setErrorVehiculos] = useState<string | null>(null);
  const [vehiculoDetalleExpandido, setVehiculoDetalleExpandido] = useState<string | null>(null);
  const [eliminandoVehiculoId, setEliminandoVehiculoId] = useState<string | null>(null);

  // HU04: Estados de licencia para el conductor
  const [detalleLicencia, setDetalleLicencia] = useState<ConductorLicenciaDetalleResponse | null>(null);
  const [cargandoLicencia, setCargandoLicencia] = useState(false);
  const [, setErrorLicencia] = useState<string | null>(null);

  // Campos para el modo de completar perfil (onboarding inicial)
  const [numeroCedula, setNumeroCedula] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [tipoSangre, setTipoSangre] = useState('');
  const [fechaExpedicion, setFechaExpedicion] = useState('');
  const [lugarExpedicion, setLugarExpedicion] = useState('');
  const [genero, setGenero] = useState('');
  const [autocompletado, setAutocompletado] = useState(false);

  const cargarVehiculos = useCallback(async () => {
    setCargandoVehiculos(true);
    setErrorVehiculos(null);
    try {
      const data = await obtenerMisVehiculos();
      setVehiculos(data);
    } catch (e) {
      console.warn('Error al cargar vehículos:', e);
      setErrorVehiculos(mensajeDeError(e));
    } finally {
      setCargandoVehiculos(false);
    }
  }, []);

  const handleEliminarVehiculo = useCallback(
    (vehiculoId: string, placa: string) => {
      Alert.alert(
        '¿Eliminar vehículo?',
        `¿Estás seguro de que deseas eliminar el vehículo con placa ${placa}? Esta acción borrará el vehículo de la base de datos y no se puede deshacer.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Eliminar',
            style: 'destructive',
            onPress: async () => {
              try {
                setEliminandoVehiculoId(vehiculoId);
                await eliminarVehiculo(vehiculoId);
                Alert.alert('Vehículo eliminado', `El vehículo ${placa} ha sido eliminado correctamente.`);
                await cargarVehiculos();
              } catch (err) {
                Alert.alert('Error', mensajeDeError(err) || 'No se pudo eliminar el vehículo.');
              } finally {
                setEliminandoVehiculoId(null);
              }
            },
          },
        ]
      );
    },
    [cargarVehiculos]
  );

  const cargarDetalleLicencia = useCallback(async () => {
    if (!esConductor) return;
    setCargandoLicencia(true);
    setErrorLicencia(null);
    try {
      const data = await consultarDetalleLicencia();
      setDetalleLicencia(data);
    } catch (e) {
      console.warn('Error al cargar detalle de licencia:', e);
      setErrorLicencia(mensajeDeError(e));
    } finally {
      setCargandoLicencia(false);
    }
  }, [esConductor]);

  const [datosBancarios, setDatosBancarios] = useState<DatosBancariosRespuesta | null>(null);
  const [cargandoBancarios, setCargandoBancarios] = useState(false);

  const cargarDatosBancarios = useCallback(async () => {
    if (!esConductor && !esLavadero) return;
    setCargandoBancarios(true);
    try {
      const data = await getMisDatosBancarios();
      setDatosBancarios(data);
    } catch {
      // Silencioso
    } finally {
      setCargandoBancarios(false);
    }
  }, [esConductor, esLavadero]);

  useFocusEffect(
    useCallback(() => {
      if (user?.profileCompleted) {
        if (esConductor) {
          cargarDetalleLicencia();
          cargarDatosBancarios();
        } else if (esLavadero) {
          cargarDatosBancarios();
        } else {
          cargarVehiculos();
        }
      }
    }, [user?.profileCompleted, esConductor, esLavadero, cargarDetalleLicencia, cargarDatosBancarios, cargarVehiculos])
  );

  // Escuchar en tiempo real cambios de aprobación/estado en datos_bancarios (HU40)
  useEffect(() => {
    if (!user?.id || (!esConductor && !esLavadero)) return;
    let activo = true;
    let canalRef: { cerrar: () => void } | null = null;

    abrirCanalDatosBancarios(user.id, () => {
      if (activo) {
        void cargarDatosBancarios();
      }
    }).then((canal) => {
      if (activo) {
        canalRef = canal;
      } else {
        canal.cerrar();
      }
    });

    return () => {
      activo = false;
      canalRef?.cerrar();
    };
  }, [user?.id, esConductor, esLavadero, cargarDatosBancarios]);

  const valido = numeroCedula.length > 5 && nombres.length > 2 && apellidos.length > 2;

  const continuar = async () => {
    setEnviando(true);
    setError(null);
    try {
      await updateProfile({
        names: nombres.trim(),
        lastNames: apellidos.trim(),
        documentNumber: numeroCedula.trim(),
        birthDate: fechaNacimiento.trim() || undefined,
        bloodType: tipoSangre.trim() || undefined,
        expeditionDate: fechaExpedicion.trim() || undefined,
        expeditionPlace: lugarExpedicion.trim() || undefined,
        gender: genero.trim() || undefined,
      });
      router.replace('/');
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  // HU39: Preferencia de Recordatorios Predictivos de Lavado
  const [recibirRecordatorios, setRecibirRecordatorios] = useState<boolean | null>(null);
  const [guardandoRecordatorios, setGuardandoRecordatorios] = useState(false);
  const [errorCargarRecordatorios, setErrorCargarRecordatorios] = useState(false);

  useEffect(() => {
    if (user?.id && user?.profileCompleted && !esConductor && !esLavadero) {
      let activoLocal = true;
      obtenerPreferenciaRecordatorios()
        .then((activo) => {
          if (activoLocal) {
            setRecibirRecordatorios(activo);
            setErrorCargarRecordatorios(false);
          }
        })
        .catch(() => {
          if (activoLocal) {
            setErrorCargarRecordatorios(true);
            Alert.alert(
              'Error de conexión',
              'No se pudo consultar tu preferencia de recordatorios de lavado. Revisa tu conexión a internet.',
            );
          }
        });
      return () => {
        activoLocal = false;
      };
    }
  }, [user?.id, user?.profileCompleted, esConductor, esLavadero]);

  const handleCambiarRecordatorios = async (nuevoValor: boolean) => {
    if (!user?.id) return;
    const valorActual = recibirRecordatorios ?? true;
    await alternarPreferenciaRecordatorio(
      nuevoValor,
      valorActual,
      actualizarPreferenciaRecordatorios,
      {
        setValor: setRecibirRecordatorios,
        setGuardando: setGuardandoRecordatorios,
        notificarError: (mensaje) => Alert.alert('Error', mensaje),
      },
    );
  };

  // MODO 1: Perfil ya completado -> Vista con Desplegables de Información Personal y Vehículos
  if (user?.profileCompleted) {
    const textoGenero =
      user.gender === 'F' ? 'Femenino (F)' : user.gender === 'M' ? 'Masculino (M)' : user.gender;

    return (
      <FondoLavado
        titulo="Mi Perfil"
        subtitulo={
          user.identidadVerificada
            ? esConductor
              ? 'Información verificada del conductor'
              : esLavadero
                ? 'Información de tu establecimiento'
                : 'Información verificada y vehículos'
            : 'Información de tu cuenta'
        }
      >
        {/* HU44: foto de perfil (solo cliente y conductor) */}
        {user.role === 'cliente' || esConductor ? <AvatarPerfil nombres={user.names} apellidos={user.lastNames} permiteQuitar={!esConductor} /> : null}

        {/* DESPLEGABLE 1: INFORMACIÓN PERSONAL */}
        <View style={styles.desplegableContenedor}>
          <Pressable
            style={[
              styles.desplegableEncabezado,
              seccionPersonalAbierta && styles.desplegableEncabezadoAbierto,
            ]}
            onPress={() => setSeccionPersonalAbierta((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel="Alternar desplegable de información personal"
          >
            <View style={styles.desplegableIcono}>
              <MaterialCommunityIcons name="account-circle-outline" size={24} color={colores.azul} />
            </View>
            <View style={styles.desplegableTexto}>
              <Text style={styles.desplegableTitulo}>Información Personal</Text>
              <Text style={styles.desplegableSubtitulo}>
                {user.names ? `${user.names} ${user.lastNames ?? ''}`.trim() : 'Datos registrados'}
              </Text>
            </View>
            <MaterialCommunityIcons
              name={seccionPersonalAbierta ? 'chevron-up' : 'chevron-down'}
              size={24}
              color={colores.textoSuave}
            />
          </Pressable>

          {seccionPersonalAbierta && (
            <View style={styles.desplegableCuerpo}>
              {user.identidadVerificada ? (
                <View style={styles.badgeVerificado}>
                  <MaterialCommunityIcons name="shield-check" size={22} color="#2E7D32" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.badgeTitulo}>Identidad Verificada</Text>
                    <Text style={styles.badgeSubtitulo}>Documento oficial registrado en LavaCarTi</Text>
                  </View>
                </View>
              ) : (
                <Aviso tipo="info" texto="Tu identidad todavía no está verificada." />
              )}

              <View style={styles.seccionDatos}>
                <ItemPerfil icono="card-account-details" etiqueta="Número de documento" valor={user.documentNumber} />
                <ItemPerfil icono="account" etiqueta="Nombres" valor={user.names} />
                <ItemPerfil icono="account-outline" etiqueta="Apellidos" valor={user.lastNames} />
                <ItemPerfil icono="email-outline" etiqueta="Correo electrónico" valor={user.email} />
                <ItemPerfil icono="account-badge" etiqueta="Rol de cuenta" valor={user.role ?? undefined} />
                <ItemPerfil icono="calendar" etiqueta="Fecha de Nacimiento" valor={user.birthDate} />
                <ItemPerfil icono="water-outline" etiqueta="Tipo de Sangre" valor={user.bloodType} />
                <ItemPerfil icono="calendar-check" etiqueta="Fecha de Expedición" valor={user.expeditionDate} />
                <ItemPerfil icono="map-marker-outline" etiqueta="Lugar de Expedición" valor={user.expeditionPlace} />
                <ItemPerfil icono="gender-male-female" etiqueta="Sexo" valor={textoGenero} />
              </View>

              {user.role === 'cliente' || user.role === 'conductor' ? (
                <CampoTelefonoPerfil key={user.telefono ?? ''} actual={user.telefono} alGuardar={refrescarUsuario} />
              ) : null}

              <Text style={styles.avisoBloqueado}>
                <MaterialCommunityIcons name="lock-outline" size={14} color={colores.textoSuave} /> Los datos oficiales de identidad no pueden ser modificados.
              </Text>
            </View>
          )}
        </View>

        {/* DESPLEGABLE 2: CONDUCTOR -> LICENCIA DE CONDUCCIÓN | CLIENTE -> VEHÍCULOS REGISTRADOS */}
        {esConductor ? (
          <View style={[styles.desplegableContenedor, styles.desplegableEspacio]}>
            <Pressable
              style={[
                styles.desplegableEncabezado,
                seccionLicenciaAbierta && styles.desplegableEncabezadoAbierto,
              ]}
              onPress={() => setSeccionLicenciaAbierta((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel="Alternar desplegable de licencia de conducción"
            >
              <View style={[styles.desplegableIcono, { backgroundColor: '#EDE7F6' }]}>
                <MaterialCommunityIcons name="card-account-details-outline" size={24} color="#5E35B1" />
              </View>
              <View style={styles.desplegableTexto}>
                <Text style={styles.desplegableTitulo}>Licencia de Conducción</Text>
                <Text style={styles.desplegableSubtitulo}>
                  {detalleLicencia?.licencia?.numero_licencia
                    ? `No. ${detalleLicencia.licencia.numero_licencia}`
                    : 'Requisito para operar'}
                </Text>
                {/* Badge dinámico de estado en la parte inferior de la tarjeta */}
                <View style={styles.contenedorBadgeInferior}>
                  {(() => {
                    const lic = detalleLicencia?.licencia;
                    const tieneLic = Boolean(lic);
                    const estVerif = detalleLicencia?.estado_verificacion || user.estadoVerificacion;
                    if (!tieneLic || estVerif === 'sin_registrar') {
                      return (
                        <View style={[styles.badgeContador, { backgroundColor: '#7E57C2' }]}>
                          <Text style={styles.badgeContadorTexto}>Sin registrar</Text>
                        </View>
                      );
                    }
                    if (
                      estVerif === 'aprobado' ||
                      estVerif === 'verificado' ||
                      lic?.estado === 'aprobada' ||
                      lic?.estado === 'verificado'
                    ) {
                      return (
                        <View style={[styles.badgeContador, { backgroundColor: '#2E7D32' }]}>
                          <Text style={styles.badgeContadorTexto}>Verificado</Text>
                        </View>
                      );
                    }
                    if (estVerif === 'rechazado' || lic?.estado === 'rechazada') {
                      return (
                        <View style={[styles.badgeContador, { backgroundColor: '#C62828' }]}>
                          <Text style={styles.badgeContadorTexto}>Rechazada</Text>
                        </View>
                      );
                    }
                    return (
                      <View style={[styles.badgeContador, { backgroundColor: '#F57F17' }]}>
                        <Text style={styles.badgeContadorTexto}>En revisión</Text>
                      </View>
                    );
                  })()}
                </View>
              </View>
              <MaterialCommunityIcons
                name={seccionLicenciaAbierta ? 'chevron-up' : 'chevron-down'}
                size={24}
                color={colores.textoSuave}
              />
            </Pressable>

            {seccionLicenciaAbierta && (
              <View style={styles.desplegableCuerpo}>
                {cargandoLicencia ? (
                  <View style={styles.cargandoContenedor}>
                    <ActivityIndicator size="small" color="#5E35B1" />
                    <Text style={styles.cargandoTexto}>Cargando información de licencia...</Text>
                  </View>
                ) : (
                  <View style={{ gap: 14 }}>
                    {/* TARJETA DE DISPONIBILIDAD OPERATIVA (HU04 / PASO 6) */}
                    <Pressable
                      style={styles.cardDisponibilidad}
                      onPress={() => {
                        const estVerif = detalleLicencia?.estado_verificacion || user.estadoVerificacion;
                        const esVerificado = estVerif === 'aprobado' || estVerif === 'verificado';
                        if (!esVerificado) {
                          Alert.alert(
                            'Disponibilidad Bloqueada',
                            'Solo podrás activarte para recibir servicios cuando tu licencia y antecedentes hayan sido aprobados (HU04 / HU27).',
                            [{ text: 'Entendido' }],
                          );
                        }
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Disponibilidad Operativa"
                    >
                      <View style={styles.disponibilidadInfo}>
                        <View style={styles.disponibilidadHeader}>
                          {(() => {
                            const estVerif = detalleLicencia?.estado_verificacion || user.estadoVerificacion;
                            const esVerificado = estVerif === 'aprobado' || estVerif === 'verificado';
                            return (
                              <MaterialCommunityIcons
                                name={esVerificado ? 'check-circle' : 'lock'}
                                size={18}
                                color={esVerificado ? '#2E7D32' : '#757575'}
                              />
                            );
                          })()}
                          <Text style={styles.disponibilidadTitulo}>Disponibilidad Operativa</Text>
                        </View>
                        <Text style={styles.disponibilidadSubtexto}>
                          {(() => {
                            const estVerif = detalleLicencia?.estado_verificacion || user.estadoVerificacion;
                            return estVerif === 'aprobado' || estVerif === 'verificado'
                              ? 'Autorizado para recibir solicitudes de lavado'
                              : 'Bloqueada hasta verificar antecedentes';
                          })()}
                        </Text>
                      </View>

                      {(() => {
                        const estVerif = detalleLicencia?.estado_verificacion || user.estadoVerificacion;
                        const esVerificado = estVerif === 'aprobado' || estVerif === 'verificado';
                        return (
                          <View
                            style={[
                              styles.badgeDisponibilidad,
                              esVerificado ? styles.badgeDisponible : styles.badgeBloqueado,
                            ]}
                          >
                            <MaterialCommunityIcons
                              name={esVerificado ? 'radiobox-marked' : 'lock-outline'}
                              size={13}
                              color={esVerificado ? '#2E7D32' : '#757575'}
                            />
                            <Text
                              style={[
                                styles.textoBadgeDisponibilidad,
                                esVerificado ? styles.textoDisponible : styles.textoBloqueado,
                              ]}
                            >
                              {esVerificado ? 'Disponible' : 'Bloqueado'}
                            </Text>
                          </View>
                        );
                      })()}
                    </Pressable>

                    {/* DETALLE SEGÚN ESTADO DE LA LICENCIA */}
                    {(() => {
                      const lic = detalleLicencia?.licencia;
                      const estVerif = detalleLicencia?.estado_verificacion || user.estadoVerificacion;
                      const tieneLic = Boolean(lic);

                      // CASO 1: Sin licencia registrada
                      if (!tieneLic || estVerif === 'sin_registrar') {
                        return (
                          <View style={styles.cajaLicenciaVacia}>
                            <View style={styles.iconoLicenciaVacia}>
                              <MaterialCommunityIcons
                                name="card-account-details-outline"
                                size={38}
                                color="#5E35B1"
                              />
                            </View>
                            <Text style={styles.tituloLicenciaVacia}>
                              Registra tu Licencia de Conducción
                            </Text>
                            <Text style={styles.textoLicenciaVacia}>
                              Para poder recibir servicios de lavado y conducir vehículos en LavaCarTi,
                              debes escanear y validar tu licencia física oficial mediante Didit.
                            </Text>
                            <Pressable
                              style={styles.botonEscanearLicencia}
                              onPress={() => router.push('/conductor/registrar-licencia' as never)}
                              accessibilityRole="button"
                              accessibilityLabel="Escanea tu licencia"
                            >
                              <MaterialCommunityIcons
                                name="camera-account"
                                size={20}
                                color={colores.blanco}
                              />
                              <Text style={styles.botonEscanearLicenciaTexto}>
                                Escanea tu licencia
                              </Text>
                            </Pressable>
                          </View>
                        );
                      }

                      // CASO 2: En revisión / Pendiente (HU27 antecedentes en curso)
                      if (estVerif === 'pendiente' || lic?.estado === 'pendiente') {
                        return (
                          <View style={styles.contenedorLicenciaRegistrada}>
                            <View style={styles.bannerRevision}>
                              <MaterialCommunityIcons name="clock-outline" size={22} color="#F57F17" />
                              <View style={{ flex: 1 }}>
                                <Text style={styles.bannerRevisionTitulo}>
                                  Licencia en Verificación de Antecedentes
                                </Text>
                                <Text style={styles.bannerRevisionTexto}>
                                  Tu documento fue validado por Didit. En este momento se encuentra en
                                  consulta automática de antecedentes ante las entidades de tránsito (HU27).
                                </Text>
                              </View>
                            </View>

                            <View style={styles.fichaTecnicaLicencia}>
                              <ItemPerfil
                                icono="card-bulleted-outline"
                                etiqueta="Número de Licencia"
                                valor={lic?.numero_licencia || user.numeroLicencia}
                              />
                              <ItemPerfil
                                icono="calendar-clock"
                                etiqueta="Vencimiento Oficial"
                                valor={lic?.fecha_vencimiento || user.vencimientoLicencia}
                              />
                              {lic?.fecha_expedicion && (
                                <ItemPerfil
                                  icono="calendar-check"
                                  etiqueta="Fecha de Expedición"
                                  valor={lic.fecha_expedicion}
                                />
                              )}

                              {lic?.categorias && lic.categorias.length > 0 && (
                                <View style={styles.filaCategorias}>
                                  <Text style={styles.etiquetaCategorias}>Categorías Autorizadas:</Text>
                                  <View style={styles.contenedorChipsCategorias}>
                                    {lic.categorias.map((c) => (
                                      <View
                                        key={c.codigo}
                                        style={[
                                          styles.chipCategoria,
                                          c.es_apta_automovil
                                            ? styles.chipCategoriaApta
                                            : styles.chipCategoriaMoto,
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.textoChipCategoria,
                                            c.es_apta_automovil
                                              ? styles.textoChipApta
                                              : styles.textoChipMoto,
                                          ]}
                                        >
                                          {c.codigo} ({c.servicio})
                                        </Text>
                                      </View>
                                    ))}
                                  </View>
                                </View>
                              )}
                            </View>

                            <Pressable
                              style={styles.botonActualizarLicencia}
                              onPress={cargarDetalleLicencia}
                            >
                              <MaterialCommunityIcons name="refresh" size={18} color="#5E35B1" />
                              <Text style={styles.textoBotonActualizar}>Actualizar estado</Text>
                            </Pressable>
                          </View>
                        );
                      }

                      // CASO 3: Aprobada
                      if (estVerif === 'aprobado' || lic?.estado === 'aprobada') {
                        return (
                          <View style={styles.contenedorLicenciaRegistrada}>
                            <View style={styles.bannerAprobado}>
                              <MaterialCommunityIcons name="shield-check" size={22} color="#2E7D32" />
                              <View style={{ flex: 1 }}>
                                <Text style={styles.bannerAprobadoTitulo}>
                                  Licencia y Antecedentes Aprobados
                                </Text>
                                <Text style={styles.bannerAprobadoTexto}>
                                  Tu cuenta está plenamente autorizada para prestar servicios de conducción en
                                  LavaCarTi.
                                </Text>
                              </View>
                            </View>

                            <View style={styles.fichaTecnicaLicencia}>
                              <ItemPerfil
                                icono="card-bulleted-outline"
                                etiqueta="Número de Licencia"
                                valor={lic?.numero_licencia || user.numeroLicencia}
                              />
                              <ItemPerfil
                                icono="calendar-clock"
                                etiqueta="Vencimiento Oficial"
                                valor={lic?.fecha_vencimiento || user.vencimientoLicencia}
                              />
                              {lic?.categorias && lic.categorias.length > 0 && (
                                <View style={styles.filaCategorias}>
                                  <Text style={styles.etiquetaCategorias}>Categorías Autorizadas:</Text>
                                  <View style={styles.contenedorChipsCategorias}>
                                    {lic.categorias.map((c) => (
                                      <View
                                        key={c.codigo}
                                        style={[styles.chipCategoria, styles.chipCategoriaApta]}
                                      >
                                        <Text style={[styles.textoChipCategoria, styles.textoChipApta]}>
                                          {c.codigo} - {c.nombre}
                                        </Text>
                                      </View>
                                    ))}
                                  </View>
                                </View>
                              )}
                            </View>
                          </View>
                        );
                      }

                      // CASO 4: Rechazada
                      return (
                        <View style={styles.contenedorLicenciaRegistrada}>
                          <View style={styles.bannerRechazado}>
                            <MaterialCommunityIcons
                              name="alert-circle-outline"
                              size={22}
                              color="#C62828"
                            />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.bannerRechazadoTitulo}>Licencia Rechazada</Text>
                              <Text style={styles.bannerRechazadoTexto}>
                                {lic?.motivo_rechazo ||
                                  'Tu licencia no pudo ser validada. Se requiere un nuevo escaneo con fotos nítidas.'}
                              </Text>
                            </View>
                          </View>

                          <Pressable
                            style={styles.botonEscanearLicencia}
                            onPress={() => router.push('/conductor/registrar-licencia' as never)}
                          >
                            <MaterialCommunityIcons
                              name="camera-account"
                              size={20}
                              color={colores.blanco}
                            />
                            <Text style={styles.botonEscanearLicenciaTexto}>
                              Volver a escanear licencia con Didit
                            </Text>
                          </Pressable>
                        </View>
                      );
                    })()}
                  </View>
                )}
              </View>
            )}
          </View>
        ) : !esLavadero ? (
          <View style={[styles.desplegableContenedor, styles.desplegableEspacio]}>
            <Pressable
              style={[
                styles.desplegableEncabezado,
                seccionVehiculosAbierta && styles.desplegableEncabezadoAbierto,
              ]}
              onPress={() => setSeccionVehiculosAbierta((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel="Alternar desplegable de vehículos"
            >
              <View style={[styles.desplegableIcono, { backgroundColor: '#E8F5E9' }]}>
                <MaterialCommunityIcons name="car-multiple" size={24} color="#2E7D32" />
              </View>
              <View style={styles.desplegableTexto}>
                <View style={styles.desplegableFilaTitulo}>
                  <Text style={styles.desplegableTitulo}>Vehículos Registrados</Text>
                  <View style={styles.badgeContador}>
                    <Text style={styles.badgeContadorTexto}>{vehiculos.length}</Text>
                  </View>
                </View>
                <Text style={styles.desplegableSubtitulo}>
                  {vehiculos.length === 0
                    ? 'Sin vehículos registrados'
                    : `${vehiculos.length} vehículo${vehiculos.length === 1 ? '' : 's'} disponible${vehiculos.length === 1 ? '' : 's'}`}
                </Text>
              </View>
              <MaterialCommunityIcons
                name={seccionVehiculosAbierta ? 'chevron-up' : 'chevron-down'}
                size={24}
                color={colores.textoSuave}
              />
            </Pressable>

            {seccionVehiculosAbierta && (
              <View style={styles.desplegableCuerpo}>
                {cargandoVehiculos ? (
                  <View style={styles.cargandoContenedor}>
                    <ActivityIndicator size="small" color={colores.azul} />
                    <Text style={styles.cargandoTexto}>Cargando información de vehículos...</Text>
                  </View>
                ) : errorVehiculos ? (
                  <View style={{ gap: 8 }}>
                    <Aviso tipo="error" texto={errorVehiculos} />
                    <Boton texto="Reintentar" variante="secundario" onPress={cargarVehiculos} />
                  </View>
                ) : vehiculos.length === 0 ? (
                  /* Estado vacío: Sin vehículos registrados */
                  <View style={styles.vehiculosVacio}>
                    <View style={styles.vehiculosVacioIcono}>
                      <MaterialCommunityIcons name="car-outline" size={42} color={colores.azul} />
                    </View>
                    <Text style={styles.vehiculosVacioTitulo}>No tienes vehículos registrados</Text>
                    <Text style={styles.vehiculosVacioTexto}>
                      Registra tu vehículo escaneando la tarjeta de propiedad oficial para poder solicitar servicios de lavado.
                    </Text>
                    <Pressable
                      style={styles.botonAgregarVehiculo}
                      onPress={() => router.push('/escanear-tarjeta' as never)}
                      accessibilityRole="button"
                      accessibilityLabel="Agregar vehículo"
                    >
                      <MaterialCommunityIcons name="plus-circle-outline" size={22} color={colores.blanco} />
                      <Text style={styles.botonAgregarVehiculoTexto}>Agregar vehículo</Text>
                    </Pressable>
                  </View>
                ) : (
                  /* Ya tiene uno o más vehículos registrados */
                  <View style={styles.listaVehiculos}>
                    {vehiculos.map((v) => (
                      <TarjetaVehiculo
                        key={v.id}
                        vehiculo={v}
                        expandido={vehiculoDetalleExpandido === v.id}
                        onToggleDetalles={() =>
                          setVehiculoDetalleExpandido((prev) => (prev === v.id ? null : v.id))
                        }
                        onEliminar={handleEliminarVehiculo}
                        eliminando={eliminandoVehiculoId === v.id}
                      />
                    ))}

                    {/* Botón para agregar otro vehículo */}
                    <Pressable
                      style={styles.botonAgregarOtroVehiculo}
                      onPress={() => router.push('/escanear-tarjeta' as never)}
                      accessibilityRole="button"
                      accessibilityLabel="Agregar otro vehículo"
                    >
                      <MaterialCommunityIcons name="plus-circle-outline" size={20} color={colores.azul} />
                      <Text style={styles.botonAgregarOtroVehiculoTexto}>Agregar otro vehículo</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </View>
        ) : null}

        {/* SECCIÓN PQRS: Soporte y Atención */}
        <View style={[styles.desplegableContenedor, styles.desplegableEspacio]}>
          <Pressable
            style={styles.desplegableEncabezado}
            onPress={() => router.push('/pqrs' as Href)}
            accessibilityRole="button"
            accessibilityLabel="Ir a PQRS y Soporte"
          >
            <View style={[styles.desplegableIcono, { backgroundColor: '#E0F2FE' }]}>
              <MaterialCommunityIcons name="message-alert-outline" size={24} color="#0284C7" />
            </View>
            <View style={styles.desplegableTexto}>
              <Text style={styles.desplegableTitulo}>PQRS y Soporte</Text>
              <Text style={styles.desplegableSubtitulo}>Peticiones, quejas, reclamos o sugerencias</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={24} color={colores.textoSuave} />
          </Pressable>
        </View>

        {/* HU39: Recordatorios Predictivos de Lavado (Cliente) */}
        {!esConductor && !esLavadero && (
          <View style={[styles.desplegableContenedor, styles.desplegableEspacio]}>
            <View style={styles.tarjetaPreferenciaRecordatorio}>
              <View style={styles.filaPreferenciaRecordatorio}>
                <View style={[styles.desplegableIcono, { backgroundColor: '#FEF3C7' }]}>
                  <MaterialCommunityIcons name="weather-sunny" size={24} color="#D97706" />
                </View>
                <View style={styles.desplegableTexto}>
                  <Text style={styles.desplegableTitulo}>Recordatorios de Lavado</Text>
                  <Text style={styles.desplegableSubtitulo}>
                    Sugerencias predictivas según tu uso y clima local
                  </Text>
                </View>
                <Switch
                  value={recibirRecordatorios ?? false}
                  onValueChange={handleCambiarRecordatorios}
                  disabled={guardandoRecordatorios || recibirRecordatorios === null}
                  trackColor={{ false: '#D1D5DB', true: '#93C5FD' }}
                  thumbColor={recibirRecordatorios ? colores.azul : '#F3F4F6'}
                  accessibilityLabel="Activar o desactivar recordatorios predictivos de lavado"
                />
              </View>
              <Text style={styles.textoExplicacionRecordatorio}>
                {errorCargarRecordatorios
                  ? 'No se pudo consultar tu preferencia de recordatorios. Revisa tu conexión a internet.'
                  : recibirRecordatorios === null
                  ? 'Cargando preferencia de recordatorios…'
                  : recibirRecordatorios
                  ? 'Activo: Te notificaremos cuando se aproxime tu fecha estimada de lavado y el clima en tu zona sea soleado y sin lluvias.'
                  : 'Desactivado: No recibirás recordatorios automáticos ni sugerencias de lavado.'}
              </Text>
            </View>
          </View>
        )}
        {(esConductor || esLavadero) && (
          <TarjetaDatosBancarios datos={datosBancarios} cargando={cargandoBancarios} />
        )}
        {!esConductor && !esLavadero && (
          <TarjetaMisDevoluciones />
        )}

        <View style={styles.botones}>
          <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} />
          <EnlaceRevocarBiometria />
          <EnlaceEliminarCuenta />
        </View>
      </FondoLavado>
    );
  }

  // MODO 2: Completar perfil (Onboarding inicial por cédula)
  return (
    <FondoLavado titulo="Completa tu perfil" subtitulo="Necesitamos tus datos para continuar">
      <Text style={styles.hola}>
        Tu rol actual: <Text style={styles.rol}>{user?.role}</Text>
      </Text>
      {error ? <Aviso texto={error} tipo="error" /> : null}

      {/* Banner de autocompletado exitoso */}
      {autocompletado && (
        <View style={styles.bannerExito}>
          <MaterialCommunityIcons name="check-circle" size={18} color="#2E7D32" />
          <Text style={styles.bannerTexto}>¡Datos de cédula extraídos! Revisa y confirma.</Text>
        </View>
      )}

      {/* Botón de verificación de identidad biométrica con Didit */}
      <ConAutorizacionBiometrica>
        <BotonVerificacionDidit
          texto="Verificar identidad con Didit"
          onVerificacionExitosa={async (res) => {
            if (res.datos_actualizados?.cedula) setNumeroCedula(res.datos_actualizados.cedula);
            if (res.datos_actualizados?.nombre) setNombres(res.datos_actualizados.nombre);
            if (res.datos_actualizados?.apellido) setApellidos(res.datos_actualizados.apellido);
            setAutocompletado(true);
            try {
              await refrescarUsuario();
              router.replace('/');
            } catch {
              // Continuar si la sesión se refresca más adelante
            }
          }}
        />
      </ConAutorizacionBiometrica>

      {/* Campos de identidad */}
      {numeroCedula || nombres || apellidos ? (
        <>
          <CampoTexto
            etiqueta="Número de cédula"
            icono="card-account-details"
            placeholder="Ej: 1032456789"
            value={numeroCedula}
            onChangeText={setNumeroCedula}
            keyboardType="numeric"
            editable={false}
          />
          <CampoTexto
            etiqueta="Nombres"
            icono="account-outline"
            placeholder="Ej: JUAN CARLOS"
            value={nombres}
            onChangeText={setNombres}
            autoCapitalize="characters"
            editable={false}
          />
          <CampoTexto
            etiqueta="Apellidos"
            icono="account-outline"
            placeholder="Ej: PEREZ GOMEZ"
            value={apellidos}
            onChangeText={setApellidos}
            autoCapitalize="characters"
            editable={false}
          />
          {fechaNacimiento ? (
            <CampoTexto
              etiqueta="Fecha de Nacimiento"
              icono="calendar"
              placeholder="Ej: 12-DIC-1995"
              value={fechaNacimiento}
              onChangeText={setFechaNacimiento}
              editable={false}
            />
          ) : null}
          {tipoSangre ? (
            <CampoTexto
              etiqueta="Tipo de Sangre"
              icono="water-outline"
              placeholder="Ej: O+"
              value={tipoSangre}
              onChangeText={setTipoSangre}
              editable={false}
            />
          ) : null}
          {fechaExpedicion ? (
            <CampoTexto
              etiqueta="Fecha de Expedición"
              icono="calendar-check"
              placeholder="Ej: 05-ENE-2015"
              value={fechaExpedicion}
              onChangeText={setFechaExpedicion}
              editable={false}
            />
          ) : null}
          {lugarExpedicion ? (
            <CampoTexto
              etiqueta="Lugar de Expedición"
              icono="map-marker-outline"
              placeholder="Ej: BOGOTA D.C."
              value={lugarExpedicion}
              onChangeText={setLugarExpedicion}
              editable={false}
            />
          ) : null}
          {genero ? (
            <CampoTexto
              etiqueta="Sexo"
              icono="gender-male-female"
              placeholder="Ej: F o M"
              value={genero === 'F' ? 'Femenino (F)' : genero === 'M' ? 'Masculino (M)' : genero}
              onChangeText={setGenero}
              editable={false}
            />
          ) : null}
        </>
      ) : null}

      <View style={styles.botones}>
        <Boton texto="Guardar perfil" onPress={continuar} cargando={enviando} deshabilitado={!valido || saliendo} />
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  hola: { marginTop: -8, marginBottom: 18, fontSize: 15, color: colores.textoSuave },
  rol: { fontWeight: '700', color: colores.texto, textTransform: 'capitalize' },
  botones: { marginTop: 20, gap: 12 },

  bannerExito: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  bannerTexto: { flex: 1, fontSize: 13, color: '#1B5E20', fontWeight: '500' },

  badgeVerificado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#E8F5E9',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  badgeTitulo: { fontSize: 13, fontWeight: '700', color: '#1B5E20' },
  badgeSubtitulo: { fontSize: 11, color: '#2E7D32', marginTop: 2 },

  // Estilos de los Acordeones / Desplegables
  tarjetaPreferenciaRecordatorio: {
    padding: 16,
    backgroundColor: colores.blanco,
    gap: 10,
  },
  filaPreferenciaRecordatorio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  textoExplicacionRecordatorio: {
    fontSize: 12,
    color: colores.textoSuave,
    lineHeight: 18,
    marginTop: 2,
  },
  desplegableContenedor: {
    backgroundColor: colores.blanco,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colores.borde,
    overflow: 'hidden',
  },
  desplegableEspacio: {
    marginTop: 14,
  },
  desplegableEncabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: colores.fondo,
    gap: 12,
  },
  desplegableEncabezadoAbierto: {
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  desplegableIcono: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desplegableTexto: {
    flex: 1,
  },
  desplegableFilaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  desplegableTitulo: {
    fontSize: 16,
    fontWeight: '700',
    color: colores.texto,
  },
  desplegableSubtitulo: {
    fontSize: 12,
    color: colores.textoSuave,
    marginTop: 2,
  },
  badgeContador: {
    backgroundColor: colores.azul,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeContadorTexto: {
    color: colores.blanco,
    fontSize: 11,
    fontWeight: '800',
  },
  contenedorBadgeInferior: {
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  desplegableCuerpo: {
    padding: 14,
    backgroundColor: colores.blanco,
  },

  // Datos personales de solo lectura
  seccionDatos: {
    gap: 6,
    backgroundColor: colores.fondo,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  itemPerfil: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colores.borde,
  },
  itemIcono: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInfo: { flex: 1 },
  itemEtiqueta: { fontSize: 10, color: colores.textoSuave, textTransform: 'uppercase', fontWeight: '600', letterSpacing: 0.3 },
  itemValor: { fontSize: 14, fontWeight: '600', color: colores.texto, marginTop: 1 },

  avisoBloqueado: {
    fontSize: 11,
    color: colores.textoSuave,
    marginTop: 12,
    textAlign: 'center',
  },

  // Cargando vehículos
  cargandoContenedor: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 20,
  },
  cargandoTexto: {
    fontSize: 13,
    color: colores.textoSuave,
    fontWeight: '500',
  },

  // Estado vacío: Sin vehículos
  vehiculosVacio: {
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 12,
  },
  vehiculosVacioIcono: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  vehiculosVacioTitulo: {
    fontSize: 16,
    fontWeight: '700',
    color: colores.texto,
    textAlign: 'center',
    marginBottom: 6,
  },
  vehiculosVacioTexto: {
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },

  // Botón para agregar vehículo
  botonAgregarVehiculo: {
    backgroundColor: colores.azulMedio,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 16,
    width: '100%',
    elevation: 3,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  botonAgregarVehiculoTexto: {
    color: colores.blanco,
    fontWeight: '800',
    fontSize: 15,
  },

  // Lista de vehículos
  listaVehiculos: {
    gap: 14,
  },
  tarjetaVehiculo: {
    backgroundColor: colores.fondo,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colores.borde,
    padding: 14,
  },
  vehiculoEncabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  placaContenedor: {
    backgroundColor: '#FFD100',
    borderWidth: 2,
    borderColor: '#111111',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 84,
  },
  placaTexto: {
    color: '#111111',
    fontWeight: '900',
    fontSize: 16,
    letterSpacing: 1.5,
  },
  placaPais: {
    color: '#111111',
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: -2,
  },
  vehiculoInfoPrincipal: {
    flex: 1,
  },
  vehiculoTitulo: {
    fontSize: 16,
    fontWeight: '800',
    color: colores.texto,
    textTransform: 'uppercase',
  },
  vehiculoSubtitulo: {
    fontSize: 12,
    color: colores.textoSuave,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  vehiculoChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colores.blanco,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipTexto: {
    fontSize: 11,
    fontWeight: '600',
    color: colores.azulProfundo,
    textTransform: 'uppercase',
  },
  botonDetalles: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colores.borde,
    marginTop: 4,
  },
  botonDetallesTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: colores.azul,
  },
  detallesTecnicos: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
  },

  // Botón Agregar Otro Vehículo
  botonAgregarOtroVehiculo: {
    backgroundColor: colores.blanco,
    borderWidth: 1.5,
    borderColor: colores.azul,
    borderStyle: 'dashed',
    borderRadius: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  botonAgregarOtroVehiculoTexto: {
    color: colores.azul,
    fontWeight: '700',
    fontSize: 14,
  },
  accionesVehiculoFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  botonReescanearVehiculo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colores.blanco,
    borderWidth: 1.5,
    borderColor: colores.azul,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  botonReescanearVehiculoTexto: {
    color: colores.azul,
    fontWeight: '700',
    fontSize: 13,
  },
  botonEliminarVehiculo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFEBEE',
    borderWidth: 1.5,
    borderColor: '#FFCDD2',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  botonEliminarVehiculoTexto: {
    color: colores.error,
    fontWeight: '700',
    fontSize: 13,
  },

  // HU04: Sección de Licencia de Conducción y Disponibilidad Operativa
  cardDisponibilidad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 14,
    padding: 14,
    elevation: 1,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  disponibilidadInfo: {
    flex: 1,
    marginRight: 10,
  },
  disponibilidadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  disponibilidadTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.texto,
  },
  disponibilidadSubtexto: {
    fontSize: 11,
    lineHeight: 16,
    color: colores.textoSuave,
  },
  badgeDisponibilidad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  badgeDisponible: {
    backgroundColor: '#E8F5E9',
    borderColor: '#C8E6C9',
    borderWidth: 1,
  },
  badgeBloqueado: {
    backgroundColor: '#F5F5F5',
    borderColor: '#E0E0E0',
    borderWidth: 1,
  },
  textoBadgeDisponibilidad: {
    fontSize: 12,
    fontWeight: '700',
  },
  textoDisponible: {
    color: '#2E7D32',
  },
  textoBloqueado: {
    color: '#757575',
  },
  cajaLicenciaVacia: {
    alignItems: 'center',
    paddingVertical: 22,
    paddingHorizontal: 16,
    backgroundColor: '#FAF7FD',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E1BEE7',
    gap: 6,
  },
  iconoLicenciaVacia: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#EDE7F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  tituloLicenciaVacia: {
    fontSize: 16,
    fontWeight: '700',
    color: '#4A148C',
    textAlign: 'center',
  },
  textoLicenciaVacia: {
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 8,
  },
  botonEscanearLicencia: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#5E35B1',
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 20,
    elevation: 2,
    shadowColor: '#5E35B1',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  botonEscanearLicenciaTexto: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  contenedorLicenciaRegistrada: {
    gap: 12,
  },
  bannerRevision: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFE082',
    borderRadius: 14,
    padding: 14,
  },
  bannerRevisionTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: '#E65100',
  },
  bannerRevisionTexto: {
    fontSize: 12,
    lineHeight: 17,
    color: '#9E6700',
    marginTop: 2,
  },
  bannerAprobado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#E8F5E9',
    borderWidth: 1,
    borderColor: '#C8E6C9',
    borderRadius: 14,
    padding: 14,
  },
  bannerAprobadoTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2E7D32',
  },
  bannerAprobadoTexto: {
    fontSize: 12,
    lineHeight: 17,
    color: '#1B5E20',
    marginTop: 2,
  },
  bannerRechazado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFEBEE',
    borderWidth: 1,
    borderColor: '#FFCDD2',
    borderRadius: 14,
    padding: 14,
  },
  bannerRechazadoTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62828',
  },
  bannerRechazadoTexto: {
    fontSize: 12,
    lineHeight: 17,
    color: '#B71C1C',
    marginTop: 2,
  },
  fichaTecnicaLicencia: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colores.borde,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  filaCategorias: {
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
    gap: 8,
  },
  etiquetaCategorias: {
    fontSize: 12,
    fontWeight: '600',
    color: colores.textoSuave,
  },
  contenedorChipsCategorias: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipCategoria: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  chipCategoriaApta: {
    backgroundColor: '#E3F2FD',
    borderColor: '#90CAF9',
  },
  chipCategoriaMoto: {
    backgroundColor: '#FFF3E0',
    borderColor: '#FFE0B2',
  },
  textoChipCategoria: {
    fontSize: 12,
    fontWeight: '700',
  },
  textoChipApta: {
    color: '#1565C0',
  },
  textoChipMoto: {
    color: '#E65100',
  },
  botonActualizarLicencia: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  textoBotonActualizar: {
    color: '#5E35B1',
    fontSize: 13,
    fontWeight: '700',
  },
});
