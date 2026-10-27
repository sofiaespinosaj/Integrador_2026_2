import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { Boton } from '@/core/ui/Boton';
import { Aviso } from '@/core/ui/Aviso';
import { colores } from '@/core/ui/tema';
import { pqrsApi } from '@/features/pqrs/infrastructure/pqrsApi';
import {
  ETIQUETAS_TIPO_PQRS,
  type ServicioAsociable,
  type TipoPqrs,
} from '@/features/pqrs/domain/tipos';

const TIPOS_DISPONIBLES: TipoPqrs[] = ['peticion', 'queja', 'reclamo', 'sugerencia'];

export default function NuevaPqrsScreen() {
  const router = useRouter();

  const [tipo, setTipo] = useState<TipoPqrs>('peticion');
  const [asunto, setAsunto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [servicioId, setServicioId] = useState<string | undefined>(undefined);

  const [servicios, setServicios] = useState<ServicioAsociable[]>([]);
  const [cargandoServicios, setCargandoServicios] = useState(true);
  const [modalServiciosAbierto, setModalServiciosAbierto] = useState(false);

  const [radicando, setRadicando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modal de éxito tras radicar
  const [radicadoExitoso, setRadicadoExitoso] = useState<number | null>(null);

  useEffect(() => {
    pqrsApi
      .serviciosAsociables()
      .then((res) => setServicios(res))
      .catch(() => setServicios([]))
      .finally(() => setCargandoServicios(false));
  }, []);

  const servicioSeleccionado = servicios.find((s) => s.id === servicioId);

  const esValido = asunto.trim().length >= 3 && descripcion.trim().length >= 10;

  const handleRadicar = async () => {
    if (!asunto.trim()) {
      setError('Por favor ingresa el asunto de tu solicitud.');
      return;
    }
    if (asunto.trim().length < 3) {
      setError('El asunto debe tener al menos 3 caracteres.');
      return;
    }
    if (!descripcion.trim()) {
      setError('Por favor explica los hechos en la descripción.');
      return;
    }
    if (descripcion.trim().length < 10) {
      setError('La descripción debe tener al menos 10 caracteres.');
      return;
    }
    if (radicando) return;

    try {
      setRadicando(true);
      setError(null);

      const res = await pqrsApi.crear({
        tipo,
        asunto: asunto.trim(),
        descripcion: descripcion.trim(),
        servicio_id: servicioId,
      });

      setRadicadoExitoso(res.radicado);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Error al radicar la PQRS');
    } finally {
      setRadicando(false);
    }
  };

  const handleCerrarExito = () => {
    setRadicadoExitoso(null);
    setAsunto('');
    setDescripcion('');
    setServicioId(undefined);
    setTipo('peticion');
    setError(null);
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/pqrs' as Href);
    }
  };

  return (
    <FondoLavado
      titulo="Nueva Radicación"
      subtitulo="Formulario oficial de PQRS"
      onVolver={() => router.back()}
      encabezadoFijo
    >
      {error && (
        <View style={styles.espacioAbajo}>
          <Aviso tipo="error" texto={error} />
        </View>
      )}

      {/* 1. Selector de Tipo */}
      <Text style={styles.etiquetaCampo}>Tipo de Solicitud *</Text>
      <View style={styles.gridTipos}>
        {TIPOS_DISPONIBLES.map((t) => {
          const info = ETIQUETAS_TIPO_PQRS[t];
          const seleccionado = tipo === t;
          return (
            <Pressable
              key={t}
              style={[
                styles.tarjetaTipo,
                seleccionado && { borderColor: info.color, backgroundColor: '#F0F9FF' },
              ]}
              onPress={() => setTipo(t)}
            >
              <View style={styles.filaTipoHeader}>
                <Text
                  style={[
                    styles.tituloTipo,
                    seleccionado ? { color: info.color, fontWeight: '800' } : { color: colores.texto },
                  ]}
                >
                  {info.titulo}
                </Text>
                {seleccionado && (
                  <MaterialCommunityIcons name="check-circle" size={18} color={info.color} />
                )}
              </View>
              <Text style={styles.descTipo} numberOfLines={2}>
                {info.descripcion}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* 2. Asunto */}
      <Text style={styles.etiquetaCampo}>Asunto *</Text>
      <TextInput
        style={styles.inputTexto}
        placeholder="Ej: Inconformidad con el secado exterior"
        placeholderTextColor={colores.textoSuave}
        value={asunto}
        onChangeText={(val) => {
          setAsunto(val);
          if (error) setError(null);
        }}
        maxLength={120}
      />
      {asunto.length > 0 && asunto.trim().length < 3 && (
        <Text style={styles.textoValidacion}>Mínimo 3 caracteres (llevas {asunto.trim().length})</Text>
      )}

      {/* 3. Servicio Asociado (Opcional) */}
      <Text style={styles.etiquetaCampo}>Servicio Relacionado (Opcional)</Text>
      <Pressable
        style={styles.selectorServicio}
        onPress={() => setModalServiciosAbierto(true)}
      >
        <View style={{ flex: 1 }}>
          {servicioSeleccionado ? (
            <View>
              <Text style={styles.servicioTextoPlaca}>
                Servicio #{servicioSeleccionado.id.slice(0, 8)} • {servicioSeleccionado.placa || 'Vehículo'}
              </Text>
              <Text style={styles.servicioTextoDetalle}>
                {servicioSeleccionado.tipoLavado || 'Lavado'} • {new Date(servicioSeleccionado.fecha).toLocaleDateString()}
              </Text>
            </View>
          ) : (
            <Text style={styles.servicioPlaceholder}>
              {cargandoServicios ? 'Cargando servicios...' : 'Ningún servicio vinculado (Toca para seleccionar)'}
            </Text>
          )}
        </View>
        <MaterialCommunityIcons name="menu-down" size={24} color={colores.azul} />
      </Pressable>

      {servicioSeleccionado && (
        <Pressable style={styles.botonQuitarServicio} onPress={() => setServicioId(undefined)}>
          <MaterialCommunityIcons name="close-circle-outline" size={16} color={colores.textoSuave} />
          <Text style={styles.textoQuitarServicio}>Desvincular servicio</Text>
        </Pressable>
      )}

      {/* 4. Descripción */}
      <Text style={styles.etiquetaCampo}>Descripción Detallada *</Text>
      <TextInput
        style={[styles.inputTexto, styles.inputArea]}
        placeholder="Explica detalladamente lo sucedido o los hechos que fundamentan tu solicitud..."
        placeholderTextColor={colores.textoSuave}
        value={descripcion}
        onChangeText={(val) => {
          setDescripcion(val);
          if (error) setError(null);
        }}
        multiline
        numberOfLines={6}
        textAlignVertical="top"
        maxLength={2000}
      />
      <View style={styles.filaContador}>
        {descripcion.length > 0 && descripcion.trim().length < 10 ? (
          <Text style={styles.textoValidacion}>Mínimo 10 caracteres (faltan {10 - descripcion.trim().length})</Text>
        ) : (
          <View />
        )}
        <Text style={styles.contadorCaracteres}>{descripcion.length}/2000</Text>
      </View>

      {/* Botón de Enviar */}
      <View style={styles.contenedorBoton}>
        <Boton
          texto="Radicar PQRS"
          onPress={handleRadicar}
          cargando={radicando}
          deshabilitado={!esValido || radicando}
        />
      </View>

      {/* MODAL SELECTOR DE SERVICIO */}
      <Modal
        visible={modalServiciosAbierto}
        transparent
        animationType="slide"
        onRequestClose={() => setModalServiciosAbierto(false)}
      >
        <View style={styles.modalFondo}>
          <View style={styles.modalCaja}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitulo}>Selecciona un servicio</Text>
              <Pressable onPress={() => setModalServiciosAbierto(false)}>
                <MaterialCommunityIcons name="close" size={24} color={colores.texto} />
              </Pressable>
            </View>

            <ScrollView style={styles.modalLista}>
              <Pressable
                style={[styles.itemModalServicio, !servicioId && styles.itemModalSeleccionado]}
                onPress={() => {
                  setServicioId(undefined);
                  setModalServiciosAbierto(false);
                }}
              >
                <Text style={styles.itemModalTexto}>Ningún servicio en específico</Text>
              </Pressable>

              {servicios.map((s) => (
                <Pressable
                  key={s.id}
                  style={[styles.itemModalServicio, servicioId === s.id && styles.itemModalSeleccionado]}
                  onPress={() => {
                    setServicioId(s.id);
                    setModalServiciosAbierto(false);
                  }}
                >
                  <Text style={styles.itemModalPlaca}>{s.placa ? `Placa: ${s.placa}` : 'Servicio general'}</Text>
                  <Text style={styles.itemModalSub}>
                    {s.tipoLavado || 'Lavado'} • {new Date(s.fecha).toLocaleDateString()} • {s.estado}
                  </Text>
                </Pressable>
              ))}

              {servicios.length === 0 && !cargandoServicios && (
                <Text style={styles.sinServiciosModal}>No se encontraron servicios recientes</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* MODAL DE ÉXITO TRAS RADICAR */}
      <Modal visible={radicadoExitoso !== null} transparent animationType="fade">
        <View style={styles.modalFondo}>
          <View style={[styles.modalCaja, { alignItems: 'center', paddingVertical: 28 }]}>
            <View style={styles.circuloExito}>
              <MaterialCommunityIcons name="check" size={38} color={colores.blanco} />
            </View>

            <Text style={styles.exitoTitulo}>¡PQRS Radicada con Éxito!</Text>
            <Text style={styles.exitoSub}>Tu solicitud ha ingresado a nuestra bandeja de atención.</Text>

            <View style={styles.tarjetaRadicadoNumero}>
              <Text style={styles.etiquetaRadicado}>Número de Radicado:</Text>
              <Text style={styles.numeroRadicadoGrande}>#{radicadoExitoso}</Text>
            </View>

            <Text style={styles.exitoAvisoLegal}>
              Guarda este número para realizar el seguimiento. Recibirás respuesta por este mismo medio.
            </Text>

            <View style={{ width: '100%', marginTop: 20 }}>
              <Boton texto="Entendido, ver mis PQRS" onPress={handleCerrarExito} />
            </View>
          </View>
        </View>
      </Modal>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  espacioAbajo: {
    marginBottom: 16,
  },
  etiquetaCampo: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.texto,
    marginBottom: 8,
    marginTop: 12,
  },
  gridTipos: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  tarjetaTipo: {
    width: '48.5%',
    backgroundColor: colores.blanco,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colores.borde,
    padding: 12,
  },
  filaTipoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  tituloTipo: {
    fontSize: 14,
    fontWeight: '700',
  },
  descTipo: {
    fontSize: 11,
    color: colores.textoSuave,
    lineHeight: 15,
  },
  inputTexto: {
    backgroundColor: colores.blanco,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colores.borde,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colores.texto,
  },
  inputArea: {
    minHeight: 130,
  },
  textoValidacion: {
    fontSize: 11,
    color: '#d97706',
    fontWeight: '600',
    marginTop: 4,
  },
  filaContador: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 10,
  },
  contadorCaracteres: {
    fontSize: 11,
    color: colores.textoSuave,
  },
  selectorServicio: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colores.blanco,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colores.borde,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  servicioPlaceholder: {
    fontSize: 13,
    color: colores.textoSuave,
  },
  servicioTextoPlaca: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.azulProfundo,
  },
  servicioTextoDetalle: {
    fontSize: 12,
    color: colores.textoSuave,
    marginTop: 2,
  },
  botonQuitarServicio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  textoQuitarServicio: {
    fontSize: 12,
    color: colores.textoSuave,
  },
  contenedorBoton: {
    marginTop: 20,
    marginBottom: 40,
  },

  // Modal selector servicio
  modalFondo: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCaja: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '75%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitulo: {
    fontSize: 17,
    fontWeight: '700',
    color: colores.texto,
  },
  modalLista: {
    marginBottom: 16,
  },
  itemModalServicio: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginBottom: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colores.borde,
  },
  itemModalSeleccionado: {
    backgroundColor: '#EFF6FF',
    borderColor: colores.azul,
  },
  itemModalTexto: {
    fontSize: 14,
    fontWeight: '600',
    color: colores.texto,
  },
  itemModalPlaca: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.azulProfundo,
  },
  itemModalSub: {
    fontSize: 12,
    color: colores.textoSuave,
    marginTop: 2,
  },
  sinServiciosModal: {
    textAlign: 'center',
    color: colores.textoSuave,
    paddingVertical: 20,
    fontSize: 13,
  },

  // Modal éxito
  circuloExito: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  exitoTitulo: {
    fontSize: 20,
    fontWeight: '800',
    color: colores.texto,
    textAlign: 'center',
    marginBottom: 6,
  },
  exitoSub: {
    fontSize: 14,
    color: colores.textoSuave,
    textAlign: 'center',
    marginBottom: 20,
    paddingHorizontal: 10,
  },
  tarjetaRadicadoNumero: {
    backgroundColor: '#F0F9FF',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: 'center',
    marginBottom: 16,
    width: '90%',
  },
  etiquetaRadicado: {
    fontSize: 12,
    fontWeight: '600',
    color: colores.azulProfundo,
    textTransform: 'uppercase',
  },
  numeroRadicadoGrande: {
    fontSize: 28,
    fontWeight: '900',
    color: colores.azulProfundo,
    marginTop: 4,
  },
  exitoAvisoLegal: {
    fontSize: 12,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 12,
  },
});
