import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import type { LavaderoSalida, TipoLavadoLavadero } from '../domain/lavadero';
import {
  actualizarEstadoLavadero,
  getMiLavadero,
  getTiposLavadoPorLavadero,
} from '../infrastructure/lavaderos.api';
import { formatearCop } from '@/features/servicios/domain/precio';
import { formatearDuracionMinutos } from '../domain/catalogo';
import { mensajeDeError } from '@/core/api/client';

export function PanelLavadero() {
  const router = useRouter();
  const { logout } = useAuth();

  const [lavadero, setLavadero] = useState<LavaderoSalida | null>(null);
  const [servicios, setServicios] = useState<TipoLavadoLavadero[]>([]);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [cambiandoEstado, setCambiandoEstado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saliendo, setSaliendo] = useState(false);

  const cargarDatos = useCallback(async () => {
    try {
      const miLavadero = await getMiLavadero();
      setLavadero(miLavadero);
      if (miLavadero) {
        const misServicios = await getTiposLavadoPorLavadero(miLavadero.id);
        setServicios(misServicios);
      }
    } catch (e: any) {
      setError(mensajeDeError(e));
    } finally {
      setCargando(false);
      setRefrescando(false);
    }
  }, []);

  useEffect(() => {
    let vigente = true;
    getMiLavadero()
      .then(async (miLavadero) => {
        if (!vigente) return;
        setLavadero(miLavadero);
        if (miLavadero) {
          const misServicios = await getTiposLavadoPorLavadero(miLavadero.id);
          if (vigente) setServicios(misServicios);
        }
      })
      .catch((e: unknown) => {
        if (vigente) setError(mensajeDeError(e));
      })
      .finally(() => {
        if (vigente) {
          setCargando(false);
          setRefrescando(false);
        }
      });
    return () => {
      vigente = false;
    };
  }, []);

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
              </View>
            </View>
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
});
