import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback, useState, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { getMisDatosBancarios } from '@/features/cuenta/infrastructure/datosBancariosApi';
import { abrirCanalDatosBancarios } from '@/features/cuenta/infrastructure/canalDatosBancarios';
import type { DatosBancariosRespuesta } from '@/features/cuenta/domain/datosBancarios';
import type {
  LavaderoSalida,
  ServicioOperativoLavadero,
  TipoLavadoLavadero,
} from '../domain/lavadero';
import {
  actualizarEstadoLavadero,
  getMiLavadero,
  getServiciosLavadero,
  getTiposLavadoPorLavadero,
} from '../infrastructure/lavaderos.api';
import { formatearCop } from '@/features/servicios/domain/precio';
import { formatearDuracionMinutos } from '../domain/catalogo';
import { mensajeDeError } from '@/core/api/client';

export function PanelLavadero() {
  const router = useRouter();
  const { user, logout } = useAuth();

  const [lavadero, setLavadero] = useState<LavaderoSalida | null>(null);
  const [servicios, setServicios] = useState<TipoLavadoLavadero[]>([]);
  const [serviciosActivos, setServiciosActivos] = useState<ServicioOperativoLavadero[]>([]);
  const [serviciosHistorial, setServiciosHistorial] = useState<ServicioOperativoLavadero[]>([]);
  const [tabServicios, setTabServicios] = useState<'activos' | 'historial'>('activos');
  const [datosBancarios, setDatosBancarios] = useState<DatosBancariosRespuesta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [cambiandoEstado, setCambiandoEstado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorBancarios, setErrorBancarios] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  const cargarDatos = useCallback(async () => {
    try {
      let bancarios: DatosBancariosRespuesta | null = null;
      try {
        setErrorBancarios(false);
        bancarios = await getMisDatosBancarios();
      } catch {
        setErrorBancarios(true);
      }

      const miLavadero = await getMiLavadero();
      setLavadero(miLavadero);
      setDatosBancarios(bancarios);
      if (miLavadero) {
        const [misServicios, activos, historial] = await Promise.all([
          getTiposLavadoPorLavadero(miLavadero.id),
          getServiciosLavadero('activos').catch(() => []),
          getServiciosLavadero('historial').catch(() => []),
        ]);
        setServicios(misServicios);
        setServiciosActivos(activos);
        setServiciosHistorial(historial);
      }
    } catch (e: any) {
      setError(mensajeDeError(e));
    } finally {
      setCargando(false);
      setRefrescando(false);
    }
  }, []);


  useFocusEffect(
    useCallback(() => {
      void cargarDatos();
    }, [cargarDatos])
  );

  // Escuchar en tiempo real cambios de aprobación/estado en datos_bancarios (HU40)
  useEffect(() => {
    if (!user?.id) return;
    let activo = true;
    let canalRef: { cerrar: () => void } | null = null;

    abrirCanalDatosBancarios(user.id, () => {
      if (activo) {
        void cargarDatos();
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
  }, [user?.id, cargarDatos]);

  const onRefresh = () => {
    setError(null);
    setRefrescando(true);
    void cargarDatos();
  };

  const toggleVisibilidad = async () => {
    if (!lavadero) return;
    setCambiandoEstado(true);
    setError(null);

    const nuevoEstado = lavadero.estado === 'activo' ? 'inactivo' : 'activo';
    const nuevaVisibilidad = nuevoEstado === 'activo';

    if (nuevoEstado === 'activo') {
      const tieneServiciosActivos = servicios.some((s) => s.activo !== false);
      if (!tieneServiciosActivos) {
        setCambiandoEstado(false);
        Alert.alert(
          'Catálogo sin servicios',
          'Debes configurar al menos un servicio activo en tu catálogo antes de activar tu lavadero en la app.',
          [
            { text: 'Configurar servicios', onPress: irAConfigurarServicios },
            { text: 'Cancelar', style: 'cancel' },
          ],
        );
        return;
      }

      if (errorBancarios) {
        setCambiandoEstado(false);
        Alert.alert(
          'Error de verificación bancaria',
          'No pudimos verificar la información bancaria del establecimiento debido a un problema de conexión. Revisa tu red e intenta de nuevo.',
          [{ text: 'Entendido', style: 'default' }],
        );
        return;
      }

      if (!datosBancarios || !datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar') {
        setCambiandoEstado(false);
        Alert.alert(
          'Cuenta bancaria requerida',
          'Debes registrar la información bancaria y certificación del lavadero para poder activar el establecimiento y recibir pagos por nómina.',
          [
            { text: 'Registrar ahora', onPress: () => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any)) },
            { text: 'Cancelar', style: 'cancel' },
          ],
        );
        return;
      }

      if (datosBancarios.estado_verificacion === 'pendiente') {
        setCambiandoEstado(false);
        Alert.alert(
          'Cuenta bancaria en revisión',
          'Tus datos bancarios y certificación están en proceso de verificación por la administración. Podrás activar el establecimiento una vez sean aprobados.',
          [{ text: 'Entendido', style: 'default' }],
        );
        return;
      }

      if (datosBancarios.estado_verificacion !== 'aprobado') {
        setCambiandoEstado(false);
        Alert.alert(
          'Cuenta bancaria no aprobada',
          'Tus datos bancarios no han sido aprobados por la administración. Corrige la información para poder activar el establecimiento.',
          [
            { text: 'Revisar datos', onPress: () => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any)) },
            { text: 'Cancelar', style: 'cancel' },
          ],
        );
        return;
      }
    }

    try {
      const actualizado = await actualizarEstadoLavadero(lavadero.id, {
        estado: nuevoEstado,
        visibleEnCatalogo: nuevaVisibilidad,
      });
      setLavadero(actualizado);
    } catch (e: any) {
      setError(mensajeDeError(e));
    } finally {
      setCambiandoEstado(false);
    }
  };

  const irAConfigurarServicios = () => {
    if (!lavadero) return;
    router.push({
      pathname: '/lavadero/tipos-lavado',
      params: {
        lavaderoId: lavadero.id,
        nombre: lavadero.nombre,
      },
    } as any);
  };

  const irARegistro = () => {
    router.push('/lavadero/registro' as any);
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  if (cargando) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
        <Text style={styles.textoCargando}>Cargando panel de lavadero aliado...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.contenedor}
      contentContainerStyle={styles.contenido}
      refreshControl={<RefreshControl refreshing={refrescando} onRefresh={onRefresh} />}
    >
      {error ? <Aviso tipo="error" texto={error} /> : null}


      {!lavadero ? (
        <View style={styles.tarjetaAlerta}>
          <View style={styles.iconoAlerta}>
            <MaterialCommunityIcons name="store-alert-outline" size={40} color="#D97706" />
          </View>
          <Text style={styles.tituloAlerta}>Aún no has registrado tu establecimiento</Text>
          <Text style={styles.detalleAlerta}>
            Completa la información operativa de tu lavadero para que los clientes puedan encontrarte en la app.
          </Text>
          <Boton texto="Registrar establecimiento ahora" onPress={irARegistro} />
        </View>
      ) : (
        <>
          {/* Tarjeta de Resumen del Lavadero */}
          <View style={styles.tarjetaPrincipal}>
            {lavadero.fotoUrl ? (
              <Image source={{ uri: lavadero.fotoUrl }} style={styles.fotoPortada} resizeMode="cover" />
            ) : null}

            <View style={styles.cuerpoTarjeta}>
              <View style={styles.filaEncabezado}>
                <Text style={styles.nombreLavadero} numberOfLines={1}>
                  {lavadero.nombre}
                </Text>
              </View>

              <View style={styles.filaBadgesLavadero}>
                <View
                  style={[
                    styles.badgeEstado,
                    lavadero.estado === 'activo' ? styles.badgeActivo : styles.badgeInactivo,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={lavadero.estado === 'activo' ? 'check-circle' : 'alert-circle-outline'}
                    size={14}
                    color={lavadero.estado === 'activo' ? '#03543F' : '#92400E'}
                  />
                  <Text
                    style={[
                      styles.badgeTexto,
                      lavadero.estado === 'activo' ? styles.badgeTextoActivo : styles.badgeTextoInactivo,
                    ]}
                  >
                    {lavadero.estado === 'activo' ? 'Activo en catálogo' : 'Inactivo · Oculto'}
                  </Text>
                </View>

                {datosBancarios !== null ? (() => {
                  const esAprobado = datosBancarios?.registrado && datosBancarios.estado_verificacion === 'aprobado';
                  const esPendiente = datosBancarios?.registrado && datosBancarios.estado_verificacion === 'pendiente';

                  let badgeEstilo = styles.badgeInactivo;
                  let textoEstilo = styles.badgeTextoInactivo;
                  let icono: 'bank-check' | 'bank-outline' | 'clock-outline' = 'bank-outline';
                  let colorIcono = '#92400E';
                  let texto = 'Cuenta pendiente';

                  if (esAprobado) {
                    badgeEstilo = styles.badgeActivo;
                    textoEstilo = styles.badgeTextoActivo;
                    icono = 'bank-check';
                    colorIcono = '#03543F';
                    texto = 'Cuenta aprobada';
                  } else if (esPendiente) {
                    badgeEstilo = styles.badgeInactivo;
                    textoEstilo = styles.badgeTextoInactivo;
                    icono = 'clock-outline';
                    colorIcono = '#92400E';
                    texto = 'Cuenta en revisión';
                  }

                  return (
                    <Pressable
                      style={[styles.badgeEstado, badgeEstilo]}
                      onPress={() => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any))}
                      accessibilityRole="button"
                      accessibilityLabel="Estado de cuenta bancaria"
                    >
                      <MaterialCommunityIcons
                        name={icono}
                        size={14}
                        color={colorIcono}
                      />
                      <Text style={[styles.badgeTexto, textoEstilo]}>
                        {texto}
                      </Text>
                    </Pressable>
                  );
                })() : null}
              </View>

              {lavadero.nit ? (
                <Text style={styles.datoSecundario}>NIT: {lavadero.nit}</Text>
              ) : null}

              {lavadero.direccion ? (
                <View style={styles.filaDato}>
                  <MaterialCommunityIcons name="map-marker-outline" size={16} color={colores.azul} />
                  <Text style={styles.datoTexto} numberOfLines={2}>
                    {lavadero.direccion}
                  </Text>
                </View>
              ) : null}

              {lavadero.horarios ? (
                <View style={styles.filaDato}>
                  <MaterialCommunityIcons name="clock-time-four-outline" size={16} color={colores.textoSuave} />
                  <Text style={styles.datoTexto} numberOfLines={1}>
                    {lavadero.horarios}
                  </Text>
                </View>
              ) : null}

              {lavadero.telefono ? (
                <View style={styles.filaDato}>
                  <MaterialCommunityIcons name="phone-outline" size={16} color={colores.textoSuave} />
                  <Text style={styles.datoTexto}>{lavadero.telefono}</Text>
                </View>
              ) : null}

              <View style={styles.separador} />

              <View style={styles.accionesFila}>
                <Boton
                  texto={lavadero.estado === 'activo' ? 'Pausar visibilidad' : 'Activar en catálogo'}
                  variante="secundario"
                  icono={lavadero.estado === 'activo' ? 'eye-off-outline' : 'eye-outline'}
                  onPress={() => void toggleVisibilidad()}
                  cargando={cambiandoEstado}
                />
                <View style={{ marginTop: 10 }}>
                  <Boton
                    texto="Editar información del establecimiento"
                    variante="secundario"
                    icono="store-edit-outline"
                    onPress={() => router.push('/lavadero/editar' as any)}
                  />
                </View>
              </View>
            </View>
          </View>

          {/* Banner de datos bancarios pendientes de aprobación o registro (HU40) */}
          {datosBancarios && (!datosBancarios.registrado || datosBancarios.estado_verificacion !== 'aprobado') ? (
            <Pressable
              style={styles.bannerBancario}
              onPress={() => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any))}
              accessibilityRole="button"
              accessibilityLabel="Información bancaria"
            >
              <View style={styles.bannerBancarioIcono}>
                <MaterialCommunityIcons
                  name={!datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar' ? 'bank-outline' : 'clock-outline'}
                  size={24}
                  color="#D97706"
                />
              </View>
              <View style={styles.bannerBancarioTexto}>
                <Text style={styles.bannerBancarioTitulo}>
                  {!datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar'
                    ? 'Información bancaria requerida'
                    : 'Cuenta bancaria en revisión'}
                </Text>
                <Text style={styles.bannerBancarioDesc}>
                  {!datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar'
                    ? 'Registra los datos bancarios y certificación para activar el local y recibir pagos de nómina.'
                    : 'Tus datos y certificación están siendo revisados por el administrador. Podrás activar el local cuando sean aprobados.'}
                </Text>
              </View>
              <MaterialCommunityIcons
                name="chevron-right"
                size={24}
                color="#D97706"
              />
            </Pressable>
          ) : null}

          {/* Sección de Servicios Operativos (HU24: Criterio 3) */}
          <View style={styles.seccionServicios}>
            <View style={styles.encabezadoSeccion}>
              <Text style={styles.seccionTitulo}>Servicios Asignados</Text>
            </View>

            {/* Selector de pestañas: Activos vs Historial */}
            <View style={styles.contenedorPestanas}>
              <TouchableOpacity
                style={[
                  styles.botonPestana,
                  tabServicios === 'activos' && styles.botonPestanaActiva,
                ]}
                onPress={() => setTabServicios('activos')}
              >
                <MaterialCommunityIcons
                  name="progress-clock"
                  size={16}
                  color={tabServicios === 'activos' ? colores.blanco : colores.textoSuave}
                />
                <Text
                  style={[
                    styles.textoPestana,
                    tabServicios === 'activos' && styles.textoPestanaActiva,
                  ]}
                >
                  Activos ({serviciosActivos.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.botonPestana,
                  tabServicios === 'historial' && styles.botonPestanaActiva,
                ]}
                onPress={() => setTabServicios('historial')}
              >
                <MaterialCommunityIcons
                  name="history"
                  size={16}
                  color={tabServicios === 'historial' ? colores.blanco : colores.textoSuave}
                />
                <Text
                  style={[
                    styles.textoPestana,
                    tabServicios === 'historial' && styles.textoPestanaActiva,
                  ]}
                >
                  Historial ({serviciosHistorial.length})
                </Text>
              </TouchableOpacity>
            </View>

            {/* Listado de servicios según pestaña activa */}
            {tabServicios === 'activos' ? (
              serviciosActivos.length === 0 ? (
                <View style={styles.tarjetaVacia}>
                  <MaterialCommunityIcons name="clock-outline" size={30} color={colores.textoSuave} />
                  <Text style={styles.textoVacio}>No tienes servicios activos en curso</Text>
                  <Text style={styles.subtextoVacio}>
                    Cuando un vehículo sea programado o asignado a tu lavadero, aparecerá aquí.
                  </Text>
                </View>
              ) : (
                <View style={styles.listaServicios}>
                  {serviciosActivos.map((s) => (
                    <View key={s.id} style={styles.tarjetaServicioOperativo}>
                      <View style={styles.filaHeaderOperativo}>
                        <View style={styles.badgePlaca}>
                          <MaterialCommunityIcons name="car" size={16} color={colores.azulProfundo} />
                          <Text style={styles.textoPlaca}>{s.placaVehiculo || 'SIN-PLACA'}</Text>
                        </View>
                        <View style={[styles.badgeEstadoServicio, styles.badgeEstadoEnProceso]}>
                          <Text style={styles.textoEstadoEnProceso}>
                            {s.estado.replace(/_/g, ' ')}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.filaInfoOperativa}>
                        <View style={styles.columnaInfo}>
                          <Text style={styles.labelOperativo}>Tipo de lavado</Text>
                          <Text style={styles.valorOperativo}>{s.tipoLavado?.nombre || 'General'}</Text>
                        </View>
                        <View style={styles.columnaInfo}>
                          <Text style={styles.labelOperativo}>Tarifa</Text>
                          <Text style={styles.valorPrecioOperativo}>{formatearCop(s.precio)}</Text>
                        </View>
                      </View>

                      <View style={styles.filaFechaOperativa}>
                        <MaterialCommunityIcons name="calendar-clock" size={14} color={colores.textoSuave} />
                        <Text style={styles.textoFechaOperativa}>
                          {s.fechaHora ? new Date(s.fechaHora).toLocaleString('es-CO', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }) : 'Fecha no especificada'}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )
            ) : (
              serviciosHistorial.length === 0 ? (
                <View style={styles.tarjetaVacia}>
                  <MaterialCommunityIcons name="check-all" size={30} color={colores.textoSuave} />
                  <Text style={styles.textoVacio}>Sin historial de servicios finalizados</Text>
                  <Text style={styles.subtextoVacio}>
                    Los servicios completados exitosamente se archivarán en esta pestaña.
                  </Text>
                </View>
              ) : (
                <View style={styles.listaServicios}>
                  {serviciosHistorial.map((s) => (
                    <View key={s.id} style={styles.tarjetaServicioOperativo}>
                      <View style={styles.filaHeaderOperativo}>
                        <View style={styles.badgePlaca}>
                          <MaterialCommunityIcons name="car" size={16} color={colores.azulProfundo} />
                          <Text style={styles.textoPlaca}>{s.placaVehiculo || 'SIN-PLACA'}</Text>
                        </View>
                        <View style={[styles.badgeEstadoServicio, styles.badgeEstadoFinalizado]}>
                          <MaterialCommunityIcons name="check-circle" size={13} color="#03543F" />
                          <Text style={styles.textoEstadoFinalizado}>Finalizado</Text>
                        </View>
                      </View>

                      <View style={styles.filaInfoOperativa}>
                        <View style={styles.columnaInfo}>
                          <Text style={styles.labelOperativo}>Tipo de lavado</Text>
                          <Text style={styles.valorOperativo}>{s.tipoLavado?.nombre || 'General'}</Text>
                        </View>
                        <View style={styles.columnaInfo}>
                          <Text style={styles.labelOperativo}>Cobrado</Text>
                          <Text style={styles.valorPrecioOperativo}>{formatearCop(s.precio)}</Text>
                        </View>
                      </View>

                      <View style={styles.filaFechaOperativa}>
                        <MaterialCommunityIcons name="calendar-check" size={14} color={colores.textoSuave} />
                        <Text style={styles.textoFechaOperativa}>
                          {s.fechaHora ? new Date(s.fechaHora).toLocaleString('es-CO', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }) : 'Fecha no especificada'}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )
            )}
          </View>


          {/* Sección de Catálogo de Servicios */}
          <View style={styles.seccionServicios}>
            <View style={styles.encabezadoSeccion}>
              <Text style={styles.seccionTitulo}>Servicios del Catálogo ({servicios.length})</Text>
              <TouchableOpacity onPress={irAConfigurarServicios} style={styles.enlaceGestionar}>
                <Text style={styles.enlaceTexto}>Administrar</Text>
                <MaterialCommunityIcons name="chevron-right" size={18} color={colores.azul} />
              </TouchableOpacity>
            </View>

            {servicios.length === 0 ? (
              <View style={styles.tarjetaVacia}>
                <MaterialCommunityIcons name="water-pump" size={32} color={colores.textoSuave} />
                <Text style={styles.textoVacio}>No has configurado servicios todavía.</Text>
                <Text style={styles.subtextoVacio}>
                  Tu lavadero permanecerá inactivo hasta que agregues al menos un servicio.
                </Text>
                <Boton
                  texto="Configurar servicios ahora"
                  onPress={irAConfigurarServicios}
                  variante="secundario"
                />
              </View>
            ) : (
              <View style={styles.listaServicios}>
                {servicios.map((s, index) => (
                  <View key={s.id || index} style={styles.itemServicio}>
                    <View style={styles.infoServicio}>
                      <Text style={styles.nombreItemServicio}>{s.nombre}</Text>
                      {s.descripcion ? (
                        <Text style={styles.descItemServicio} numberOfLines={1}>
                          {s.descripcion}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.metaServicio}>
                      <Text style={styles.precioItemServicio}>{formatearCop(s.precioBase)}</Text>
                      <Text style={styles.duracionItemServicio}>
                        {formatearDuracionMinutos(s.duracionMinutos)}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </>
      )}

      {/* Cerrar sesión */}
      <View style={styles.bloqueLogout}>
        <Boton
          texto="Cerrar sesión"
          variante="secundario"
          onPress={() => void cerrarSesion()}
          cargando={saliendo}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, paddingBottom: 40 },
  centrado: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: colores.fondo,
  },
  textoCargando: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    marginTop: 12,
  },
  tarjetaAlerta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginTop: 10,
  },
  iconoAlerta: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  tituloAlerta: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 18,
    textAlign: 'center',
    marginBottom: 8,
  },
  detalleAlerta: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  tarjetaPrincipal: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colores.borde,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
    marginBottom: 20,
  },
  fotoPortada: {
    width: '100%',
    height: 160,
    backgroundColor: '#E2E8F0',
  },
  cuerpoTarjeta: {
    padding: 18,
  },
  filaEncabezado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  filaBadgesLavadero: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  nombreLavadero: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 20,
    flex: 1,
    marginRight: 8,
  },
  badgeEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeActivo: {
    backgroundColor: '#DEF7EC',
  },
  badgeInactivo: {
    backgroundColor: '#FEF3C7',
  },
  badgeTexto: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgeTextoActivo: {
    color: '#03543F',
  },
  badgeTextoInactivo: {
    color: '#92400E',
  },
  datoSecundario: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    marginBottom: 10,
  },
  filaDato: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  datoTexto: {
    ...tipografia.cuerpo,
    color: colores.texto,
    fontSize: 14,
    flex: 1,
  },
  separador: {
    height: 1,
    backgroundColor: colores.borde,
    marginVertical: 14,
  },
  accionesFila: {
    marginTop: 4,
  },
  seccionServicios: {
    marginBottom: 24,
  },
  encabezadoSeccion: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  seccionTitulo: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 17,
  },
  enlaceGestionar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  enlaceTexto: {
    ...tipografia.cuerpoFuerte,
    color: colores.azul,
    fontSize: 14,
  },
  tarjetaVacia: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colores.borde,
    gap: 8,
  },
  textoVacio: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 15,
    textAlign: 'center',
  },
  subtextoVacio: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    textAlign: 'center',
    marginBottom: 8,
  },
  listaServicios: {
    gap: 10,
  },
  itemServicio: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colores.borde,
  },
  infoServicio: {
    flex: 1,
    marginRight: 10,
  },
  nombreItemServicio: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 15,
  },
  descItemServicio: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 12,
    marginTop: 2,
  },
  metaServicio: {
    alignItems: 'flex-end',
  },
  precioItemServicio: {
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontSize: 14,
  },
  duracionItemServicio: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 12,
  },
  bloqueLogout: {
    marginTop: 10,
    marginBottom: 20,
  },
  bannerBancario: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  bannerBancarioIcono: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  bannerBancarioTexto: {
    flex: 1,
  },
  bannerBancarioTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: '#92400E',
  },
  bannerBancarioDesc: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 16,
  },
  contenedorPestanas: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    gap: 4,
  },
  botonPestana: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    gap: 6,
  },
  botonPestanaActiva: {
    backgroundColor: colores.azul,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  textoPestana: {
    ...tipografia.cuerpoFuerte,
    fontSize: 13,
    color: colores.textoSuave,
  },
  textoPestanaActiva: {
    color: colores.blanco,
    fontWeight: '700',
  },
  tarjetaServicioOperativo: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 16,
    borderWidth: 1.5,
    borderColor: colores.borde,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  filaHeaderOperativo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badgePlaca: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 6,
  },
  textoPlaca: {
    ...tipografia.cuerpoFuerte,
    fontFamily: 'monospace',
    fontSize: 14,
    color: colores.azulProfundo,
    letterSpacing: 0.5,
  },
  badgeEstadoServicio: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  badgeEstadoEnProceso: {
    backgroundColor: '#E0F2FE',
  },
  badgeEstadoFinalizado: {
    backgroundColor: '#DEF7EC',
  },
  textoEstadoEnProceso: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0369A1',
    textTransform: 'capitalize',
  },
  textoEstadoFinalizado: {
    fontSize: 12,
    fontWeight: '700',
    color: '#03543F',
  },
  filaInfoOperativa: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  columnaInfo: {
    gap: 2,
  },
  labelOperativo: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 11,
    textTransform: 'uppercase',
  },
  valorOperativo: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 14,
  },
  valorPrecioOperativo: {
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontSize: 15,
  },
  filaFechaOperativa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  textoFechaOperativa: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 12,
  },
});

