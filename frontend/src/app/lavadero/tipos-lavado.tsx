import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import type { TipoLavadoLavadero } from '@/features/lavaderos/domain/lavadero';
import {
  actualizarEstadoLavadero,
  actualizarTipoLavado,
  crearTipoLavado,
  eliminarTipoLavado,
  getTiposLavadoPorLavadero,
} from '@/features/lavaderos/infrastructure/lavaderos.api';
import { formatearCop } from '@/features/servicios/domain/precio';
import { formatearDuracionMinutos } from '@/features/lavaderos/domain/catalogo';
import { mensajeDeError } from '@/core/api/client';

export default function TiposLavadoLavaderoScreen() {
  const router = useRouter();
  const { refrescarUsuario } = useAuth();
  const { lavaderoId, nombre: nombreLavadero } = useLocalSearchParams<{
    lavaderoId: string;
    nombre?: string;
  }>();

  const [servicios, setServicios] = useState<TipoLavadoLavadero[]>([]);
  const [cargandoLista, setCargandoLista] = useState(Boolean(lavaderoId));

  // Modal para agregar o editar paquete
  const [modalVisible, setModalVisible] = useState(false);
  const [servicioEditando, setServicioEditando] = useState<TipoLavadoLavadero | null>(null);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevaDescripcion, setNuevaDescripcion] = useState('');
  const [nuevoPrecio, setNuevoPrecio] = useState('');
  const [nuevaDuracion, setNuevaDuracion] = useState('45');
  const [nuevoActivo, setNuevoActivo] = useState(true);
  const [guardandoServicio, setGuardandoServicio] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [errorModal, setErrorModal] = useState<string | null>(null);

  // Modal de advertencia para "Configurar después"
  const [modalAdvertenciaVisible, setModalAdvertenciaVisible] = useState(false);

  // Estados de acción final
  const [procesandoFinal, setProcesandoFinal] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  useEffect(() => {
    if (!lavaderoId) return;
    let vigente = true;
    getTiposLavadoPorLavadero(lavaderoId)
      .then((data) => {
        if (vigente) setServicios(data);
      })
      .catch(() => {
        // Si aún no tiene paquetes creados, la lista permanece vacía
      })
      .finally(() => {
        if (vigente) setCargandoLista(false);
      });
    return () => {
      vigente = false;
    };
  }, [lavaderoId]);

  // Limpiar campos para nuevo servicio
  const abrirModalNuevo = () => {
    setServicioEditando(null);
    setNuevoNombre('');
    setNuevaDescripcion('');
    setNuevoPrecio('');
    setNuevaDuracion('45');
    setNuevoActivo(true);
    setErrorModal(null);
    setModalVisible(true);
  };

  // Abrir modal para editar servicio existente
  const abrirModalEditar = (item: TipoLavadoLavadero) => {
    setServicioEditando(item);
    setNuevoNombre(item.nombre);
    setNuevaDescripcion(item.descripcion || '');
    setNuevoPrecio(String(item.precioBase));
    setNuevaDuracion(String(item.duracionMinutos));
    setNuevoActivo(item.activo !== false);
    setErrorModal(null);
    setModalVisible(true);
  };

  // Confirmar y eliminar servicio del catálogo
  const confirmarEliminar = (item: TipoLavadoLavadero) => {
    if (!lavaderoId) return;

    Alert.alert(
      'Eliminar servicio',
      `¿Estás seguro de que deseas eliminar «${item.nombre}» de tu catálogo?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            setEliminandoId(item.id);
            setErrorGeneral(null);
            try {
              await eliminarTipoLavado(lavaderoId, item.id);
              setServicios((prev) => prev.filter((s) => s.id !== item.id));
            } catch (e: any) {
              setErrorGeneral(mensajeDeError(e));
            } finally {
              setEliminandoId(null);
            }
          },
        },
      ],
    );
  };

  // Validar y registrar o actualizar paquete de lavado
  const guardarServicio = async () => {
    if (!lavaderoId) return;

    if (nuevoNombre.trim().length < 3) {
      setErrorModal('El nombre del servicio debe tener al menos 3 caracteres.');
      return;
    }

    const precioNumero = Number(nuevoPrecio.replace(/[^0-9]/g, ''));
    if (isNaN(precioNumero) || precioNumero <= 0) {
      setErrorModal('Ingresa un precio base válido en pesos.');
      return;
    }

    const duracionNumero = Number(nuevaDuracion);
    if (isNaN(duracionNumero) || duracionNumero < 5) {
      setErrorModal('La duración estimada debe ser de al menos 5 minutos.');
      return;
    }

    setGuardandoServicio(true);
    setErrorModal(null);

    try {
      if (servicioEditando) {
        const actualizado = await actualizarTipoLavado(lavaderoId, servicioEditando.id, {
          nombre: nuevoNombre.trim(),
          descripcion: nuevaDescripcion.trim(),
          precioBase: precioNumero,
          duracionMinutos: duracionNumero,
          activo: nuevoActivo,
        });

        setServicios((actuales) =>
          actuales.map((s) => (s.id === servicioEditando.id ? actualizado : s)),
        );
      } else {
        const servicioCreado = await crearTipoLavado(lavaderoId, {
          nombre: nuevoNombre.trim(),
          descripcion: nuevaDescripcion.trim(),
          precioBase: precioNumero,
          duracionMinutos: duracionNumero,
          activo: nuevoActivo,
        });

        setServicios((actuales) => [...actuales, servicioCreado]);
      }
      setModalVisible(false);
    } catch (e: any) {
      setErrorModal(mensajeDeError(e));
    } finally {
      setGuardandoServicio(false);
    }
  };


  // Opción 1: "Guardar y continuar" (Configurar ahora)
  const finalizarConfigurarAhora = async () => {
    if (!lavaderoId) return;

    if (servicios.length === 0) {
      setErrorGeneral(
        'Debes registrar al menos un tipo de lavado en tu catálogo. De lo contrario, puedes presionar "Configurar después".',
      );
      return;
    }

    setProcesandoFinal(true);
    setErrorGeneral(null);

    try {
      // No activar visibilidad automáticamente; el aliado la activará manualmente desde su panel
      // una vez sus datos bancarios y certificación estén aprobados por el administrador.
      await refrescarUsuario().catch(() => {});
      router.replace('/(app)');
    } catch (e: any) {
      setErrorGeneral(mensajeDeError(e));
    } finally {
      setProcesandoFinal(false);
    }
  };

  // Opción 2: "Configurar después" (Abre advertencia estricta)
  const tocarConfigurarDespues = () => {
    setModalAdvertenciaVisible(true);
  };

  // Confirmar "Configurar después" tras advertencia
  const confirmarConfigurarDespues = async () => {
    if (!lavaderoId) return;

    setModalAdvertenciaVisible(false);
    setProcesandoFinal(true);
    setErrorGeneral(null);

    try {
      await actualizarEstadoLavadero(lavaderoId, {
        estado: 'inactivo',
        visibleEnCatalogo: false,
      });
      await refrescarUsuario().catch(() => {});
      router.replace('/(app)');
    } catch (e: any) {
      setErrorGeneral(mensajeDeError(e));
    } finally {
      setProcesandoFinal(false);
    }
  };

  return (
    <FondoLavado
      titulo="Catálogo de Servicios"
      subtitulo={nombreLavadero ? `Configura los paquetes de ${nombreLavadero}` : 'Configura los paquetes de tu lavadero'}
      encabezadoFijo
      sinTarjeta
    >
      {errorGeneral ? <Aviso tipo="error" texto={errorGeneral} /> : null}

      <View style={styles.bannerInfo}>
        <MaterialCommunityIcons name="information-outline" size={20} color={colores.azul} />
        <Text style={styles.bannerInfoTexto}>
          Registra los servicios que ofrecerás a los clientes (ej. Básico, Premium, Chasis & Grafito).
          Puedes configurar más servicios en cualquier momento desde tu panel.
        </Text>
      </View>

      <View style={styles.encabezadoLista}>
        <Text style={styles.tituloLista}>Paquetes registrados ({servicios.length})</Text>
        <TouchableOpacity
          style={styles.botonAgregar}
          onPress={abrirModalNuevo}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="plus" size={18} color={colores.blanco} />
          <Text style={styles.botonAgregarTexto}>Nuevo paquete</Text>
        </TouchableOpacity>
      </View>

      {cargandoLista ? (
        <ActivityIndicator color={colores.azul} style={styles.spinner} />
      ) : servicios.length === 0 ? (
        <View style={styles.vacioContenedor}>
          <MaterialCommunityIcons name="car-wash" size={48} color={colores.borde} />
          <Text style={styles.vacioTitulo}>Aún no tienes paquetes agregados</Text>
          <Text style={styles.vacioDetalle}>
            Toca el botón «Nuevo paquete» para añadir tu primer servicio de lavado o elige «Configurar después».
          </Text>
        </View>
      ) : (
        <View style={styles.listaServicios}>
          {servicios.map((item, index) => (
            <View key={item.id || index} style={styles.tarjetaServicio}>
              <View style={styles.filaSuperiorTarjeta}>
                <Text style={styles.nombreServicio} numberOfLines={1}>
                  {item.nombre}
                </Text>
                <View
                  style={[
                    styles.tagEstado,
                    item.activo !== false ? styles.tagActivo : styles.tagInactivo,
                  ]}
                >
                  <Text
                    style={[
                      styles.tagTexto,
                      item.activo !== false ? styles.tagTextoActivo : styles.tagTextoInactivo,
                    ]}
                  >
                    {item.activo !== false ? 'Activo' : 'Inactivo'}
                  </Text>
                </View>
              </View>

              {item.descripcion ? (
                <Text style={styles.descripcionServicio} numberOfLines={2}>
                  {item.descripcion}
                </Text>
              ) : null}

              <View style={styles.detallesFila}>
                <View style={styles.detalleDato}>
                  <MaterialCommunityIcons name="tag-outline" size={15} color={colores.azul} />
                  <Text style={styles.precioTexto}>{formatearCop(item.precioBase)}</Text>
                </View>
                <View style={styles.detalleDato}>
                  <MaterialCommunityIcons name="clock-outline" size={15} color={colores.textoSuave} />
                  <Text style={styles.duracionTexto}>
                    {formatearDuracionMinutos(item.duracionMinutos)}
                  </Text>
                </View>
              </View>

              <View style={styles.filaAccionesCard}>
                <TouchableOpacity
                  style={styles.botonAccionCard}
                  onPress={() => abrirModalEditar(item)}
                >
                  <MaterialCommunityIcons name="pencil-outline" size={16} color={colores.azul} />
                  <Text style={styles.textoAccionEditar}>Editar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.botonAccionCard}
                  onPress={() => confirmarEliminar(item)}
                  disabled={eliminandoId === item.id}
                >
                  {eliminandoId === item.id ? (
                    <ActivityIndicator size="small" color="#DC2626" />
                  ) : (
                    <>
                      <MaterialCommunityIcons name="trash-can-outline" size={16} color="#DC2626" />
                      <Text style={styles.textoAccionEliminar}>Eliminar</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Botones de Decisión Crítica */}
      <View style={styles.bloqueAcciones}>
        <Boton
          texto="Guardar y continuar"
          onPress={() => void finalizarConfigurarAhora()}
          deshabilitado={procesandoFinal || servicios.length === 0}
          cargando={procesandoFinal}
        />

        <Boton
          texto="Configurar después"
          variante="secundario"
          onPress={tocarConfigurarDespues}
          deshabilitado={procesandoFinal}
        />
      </View>

      {/* Modal para Crear / Editar Paquete */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContenido}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitulo}>
                {servicioEditando ? 'Editar Paquete de Lavado' : 'Nuevo Paquete de Lavado'}
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <MaterialCommunityIcons name="close" size={24} color={colores.textoSuave} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalFormulario}>
              {errorModal ? <Aviso tipo="error" texto={errorModal} /> : null}

              <CampoTexto
                etiqueta="Nombre del servicio"
                icono="tag-outline"
                placeholder="Ej.: Básico, Premium, Chasis & Grafito"
                value={nuevoNombre}
                onChangeText={setNuevoNombre}
                autoCapitalize="words"
              />

              <CampoTexto
                etiqueta="Descripción del servicio"
                icono="text-box-outline"
                placeholder="Detalla qué incluye el lavado (espuma, rines, cera...)"
                value={nuevaDescripcion}
                onChangeText={setNuevaDescripcion}
                lineas={3}
              />

              <CampoTexto
                etiqueta="Precio base (COP)"
                icono="currency-usd"
                placeholder="Ej.: 35000"
                value={nuevoPrecio}
                onChangeText={setNuevoPrecio}
                keyboardType="numeric"
              />

              <CampoTexto
                etiqueta="Duración estimada (minutos)"
                icono="clock-outline"
                placeholder="Ej.: 45"
                value={nuevaDuracion}
                onChangeText={setNuevaDuracion}
                keyboardType="numeric"
              />

              <View style={styles.filaSwitch}>
                <Text style={styles.labelSwitch}>Servicio activo en el catálogo</Text>
                <Switch
                  value={nuevoActivo}
                  onValueChange={setNuevoActivo}
                  trackColor={{ false: '#CBD5E1', true: colores.azulMedio }}
                  thumbColor={nuevoActivo ? colores.azul : '#F8FAFC'}
                />
              </View>

              <View style={styles.modalBotones}>
                <Boton
                  texto={servicioEditando ? 'Guardar cambios' : 'Crear paquete'}
                  onPress={() => void guardarServicio()}
                  cargando={guardandoServicio}
                />
                <Boton
                  texto="Cancelar"
                  variante="secundario"
                  onPress={() => setModalVisible(false)}
                  deshabilitado={guardandoServicio}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal Informativo / Advertencia Estricta para "Configurar después" */}
      <Modal
        visible={modalAdvertenciaVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setModalAdvertenciaVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.dialogoAdvertencia}>
            <View style={styles.iconoAdvertenciaContenedor}>
              <MaterialCommunityIcons name="alert-circle-outline" size={42} color="#D97706" />
            </View>
            <Text style={styles.dialogoTitulo}>Información Importante</Text>
            <Text style={styles.dialogoMensaje}>
              Tu lavadero ha sido creado con éxito, pero permanecerá inactivo y no estará visible para los clientes hasta que configures tus servicios.
            </Text>

            <View style={styles.dialogoBotones}>
              <Boton
                texto="Entendido, configurar después"
                onPress={() => void confirmarConfigurarDespues()}
                cargando={procesandoFinal}
              />
              <Boton
                texto="Volver y configurar ahora"
                variante="secundario"
                onPress={() => setModalAdvertenciaVisible(false)}
                deshabilitado={procesandoFinal}
              />
            </View>
          </View>
        </View>
      </Modal>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  bannerInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colores.espuma,
    padding: 14,
    borderRadius: radio.tarjeta,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  bannerInfoTexto: {
    ...tipografia.detalle,
    color: colores.azulProfundo,
    flex: 1,
    lineHeight: 18,
  },
  encabezadoLista: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  tituloLista: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 17,
  },
  botonAgregar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colores.azul,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radio.boton,
  },
  botonAgregarTexto: {
    color: colores.blanco,
    fontSize: 13,
    fontWeight: '700',
  },
  spinner: {
    marginVertical: 30,
  },
  vacioContenedor: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    borderWidth: 1.5,
    borderColor: colores.borde,
    marginBottom: 24,
  },
  vacioTitulo: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 16,
    marginTop: 12,
    marginBottom: 6,
  },
  vacioDetalle: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 18,
  },
  listaServicios: {
    gap: 12,
    marginBottom: 24,
  },
  tarjetaServicio: {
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
  filaSuperiorTarjeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  nombreServicio: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 16,
    flex: 1,
    marginRight: 8,
  },
  tagEstado: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagActivo: {
    backgroundColor: '#DEF7EC',
  },
  tagInactivo: {
    backgroundColor: '#F3F4F6',
  },
  tagTexto: {
    fontSize: 11,
    fontWeight: '700',
  },
  tagTextoActivo: {
    color: '#03543F',
  },
  tagTextoInactivo: {
    color: '#6B7280',
  },
  descripcionServicio: {
    ...tipografia.cuerpo,
    fontSize: 13,
    color: colores.textoSuave,
    marginBottom: 10,
    lineHeight: 18,
  },
  detallesFila: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'center',
  },
  detalleDato: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  precioTexto: {
    ...tipografia.cuerpoFuerte,
    color: colores.azulProfundo,
    fontSize: 14,
  },
  duracionTexto: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 13,
  },
  bloqueAcciones: {
    gap: 12,
    marginTop: 8,
    marginBottom: 36,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContenido: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  modalTitulo: {
    ...tipografia.seccion,
    fontSize: 18,
    color: colores.texto,
  },
  modalFormulario: {
    padding: 20,
    gap: 6,
  },
  filaSwitch: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 12,
    paddingVertical: 4,
  },
  labelSwitch: {
    ...tipografia.etiqueta,
    color: colores.texto,
    fontSize: 14,
  },
  modalBotones: {
    gap: 10,
    marginTop: 14,
  },
  dialogoAdvertencia: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 24,
    alignItems: 'center',
  },
  iconoAdvertenciaContenedor: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  dialogoTitulo: {
    ...tipografia.seccion,
    fontSize: 18,
    color: colores.texto,
    textAlign: 'center',
    marginBottom: 10,
  },
  dialogoMensaje: {
    ...tipografia.cuerpo,
    fontSize: 14,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  dialogoBotones: {
    width: '100%',
    gap: 10,
  },
  filaAccionesCard: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
  },
  botonAccionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  textoAccionEditar: {
    ...tipografia.etiqueta,
    color: colores.azul,
    fontSize: 13,
  },
  textoAccionEliminar: {
    ...tipografia.etiqueta,
    color: '#DC2626',
    fontSize: 13,
  },
});

