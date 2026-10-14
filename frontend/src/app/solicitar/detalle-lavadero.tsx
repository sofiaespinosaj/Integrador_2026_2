import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useSeleccionLavado } from '@/features/servicios/application/SeleccionLavadoContext';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { getVehiculosSeleccionables } from '@/features/servicios/infrastructure/servicios.api';
import { getLavaderoPorId, getTiposLavadoPorLavadero } from '@/features/lavaderos/infrastructure/lavaderos.api';
import { formatearCop } from '@/features/servicios/domain/precio';
import { construirSeleccion } from '@/features/servicios/domain/seleccion';
import type { VehiculoSeleccionable } from '@/features/servicios/domain/tipos';
import type { LavaderoSalida, TipoLavadoLavadero } from '@/features/lavaderos/domain/lavadero';
import { VehicleSelector } from '@/features/servicios/presentation/VehicleSelector';
import { PaqueteLavaderoCard } from '@/features/lavaderos/presentation/PaqueteLavaderoCard';

type Fase = 'cargando' | 'error' | 'listo';

export default function DetalleLavaderoScreen() {
  const router = useRouter();
  const { lavaderoId } = useLocalSearchParams<{ lavaderoId?: string }>();
  const { guardar: guardarSeleccion } = useSeleccionLavado();
  const { guardar: guardarLavadero } = useLavaderoAsignado();

  const [fase, setFase] = useState<Fase>('cargando');
  const [mensajeError, setMensajeError] = useState('');
  const [lavadero, setLavadero] = useState<LavaderoSalida | null>(null);
  const [paquetes, setPaquetes] = useState<TipoLavadoLavadero[]>([]);
  const [vehiculos, setVehiculos] = useState<VehiculoSeleccionable[]>([]);
  const [paqueteId, setPaqueteId] = useState<string | null>(null);
  const [vehiculoId, setVehiculoId] = useState<string | null>(null);

  const paqueteElegido = paquetes.find((p) => p.id === paqueteId) ?? null;
  const vehiculoElegido = vehiculos.find((v) => v.id === vehiculoId) ?? null;

  const cargar = useCallback(async () => {
    if (!lavaderoId) {
      router.replace('/solicitar/lavadero' as Href);
      return;
    }

    try {
      setFase('cargando');
      const [lavaderoData, paquetesData, vehiculosData] = await Promise.all([
        getLavaderoPorId(lavaderoId),
        getTiposLavadoPorLavadero(lavaderoId),
        getVehiculosSeleccionables(),
      ]);

      setLavadero(lavaderoData);
      setPaquetes(paquetesData);
      setVehiculos(vehiculosData);

      // Si el cliente tiene un solo vehículo, preseleccionarlo
      if (vehiculosData.length === 1) {
        setVehiculoId(vehiculosData[0].id);
      }

      setFase('listo');
    } catch (e: any) {
      console.error('[DetalleLavaderoScreen] Error cargando datos:', e?.message ?? e);
      setMensajeError('No pudimos cargar los detalles del lavadero. Intenta de nuevo.');
      setFase('error');
    }
  }, [lavaderoId, router]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  const continuar = () => {
    if (!paqueteElegido || !vehiculoElegido || !lavadero) return;

    // 1. Guardar el lavadero en el contexto de asignación
    guardarLavadero(lavadero);

    // 2. Guardar la selección del paquete y vehículo
    guardarSeleccion(
      construirSeleccion(
        {
          id: paqueteElegido.id,
          nombre: paqueteElegido.nombre,
          descripcion: paqueteElegido.descripcion,
          precioBase: paqueteElegido.precioBase,
        },
        vehiculoElegido
      )
    );

    // 3. Pasar a la dirección de recogida en modo manual
    router.push('/solicitar/direccion?modo=manual' as Href);
  };

  const imagenUri =
    lavadero?.fotoUrl ||
    'https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=800&q=80';

  return (
    <FondoLavado
      titulo={lavadero?.nombre || 'Detalle del lavadero'}
      subtitulo="Selecciona tu vehículo y el paquete deseado"
      encabezadoFijo
      sinTarjeta
      onVolver={() => router.back()}
    >
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
          <Text style={styles.textoCargando}>Cargando información del lavadero...</Text>
        </View>
      ) : fase === 'error' ? (
        <View style={styles.centro}>
          <Aviso texto={mensajeError} />
          <Boton texto="Reintentar" onPress={cargar} />
        </View>
      ) : lavadero ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* Cabecera Hero moderna del lavadero */}
          <View style={styles.tarjetaEncabezado}>
            <View style={styles.contenedorFoto}>
              <Image source={{ uri: imagenUri }} style={styles.foto} resizeMode="cover" />
              <View style={styles.badgeAliadoFlotante}>
                <MaterialCommunityIcons name="shield-check" size={15} color={colores.blanco} />
                <Text style={styles.badgeAliadoFlotanteTexto}>Aliado Verificado</Text>
              </View>
            </View>
            <View style={styles.cuerpoEncabezado}>
              <Text style={styles.nombreLavadero}>{lavadero.nombre}</Text>

              {lavadero.direccion ? (
                <View style={styles.filaChip}>
                  <View style={styles.iconoPill}>
                    <MaterialCommunityIcons name="map-marker" size={16} color={colores.azul} />
                  </View>
                  <Text style={styles.textoChipPrincipal}>{lavadero.direccion}</Text>
                </View>
              ) : null}

              <View style={styles.filaChipsSecundarios}>
                {lavadero.horarios ? (
                  <View style={styles.chipSecundario}>
                    <MaterialCommunityIcons name="clock-time-four-outline" size={14} color={colores.azulProfundo} />
                    <Text style={styles.textoChipSecundario}>{lavadero.horarios}</Text>
                  </View>
                ) : null}

                {lavadero.telefono ? (
                  <View style={styles.chipSecundario}>
                    <MaterialCommunityIcons name="phone-outline" size={14} color={colores.azulProfundo} />
                    <Text style={styles.textoChipSecundario}>{lavadero.telefono}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Sección 1: Selección de Vehículo */}
          <View style={styles.filaTituloPaso}>
            <View style={styles.circuloPaso}>
              <Text style={styles.numeroPaso}>1</Text>
            </View>
            <Text style={styles.tituloSeccion}>Selecciona tu vehículo</Text>
          </View>

          {vehiculos.length === 0 ? (
            <View style={styles.cajaVacia}>
              <Aviso tipo="info" texto="Aún no tienes vehículos registrados" />
              <Boton texto="Registrar vehículo" onPress={() => router.push('/escanear-tarjeta' as never)} />
            </View>
          ) : (
            <View style={styles.contenedorSelector}>
              <VehicleSelector
                vehiculos={vehiculos}
                vehiculoSeleccionado={vehiculoElegido}
                onSelect={(v) => setVehiculoId(v.id)}
              />
            </View>
          )}

          {/* Sección 2: Paquetes de lavado del lavadero */}
          <View style={styles.filaTituloPaso}>
            <View style={styles.circuloPaso}>
              <Text style={styles.numeroPaso}>2</Text>
            </View>
            <Text style={styles.tituloSeccion}>Elige el paquete de este lavadero</Text>
          </View>

          {paquetes.length === 0 ? (
            <View style={styles.cajaVacia}>
              <Aviso tipo="info" texto="Este lavadero no tiene paquetes registrados en este momento." />
            </View>
          ) : (
            <View style={styles.contenedorPaquetes}>
              {paquetes.map((p) => (
                <PaqueteLavaderoCard
                  key={p.id}
                  tipo={p}
                  seleccionado={paqueteId === p.id}
                  onSelect={(tipo) => setPaqueteId(tipo.id)}
                />
              ))}
            </View>
          )}

          {/* Botón de acción con precio integrado sutilmente */}
          <View style={styles.contenedorBoton}>
            <Boton
              texto={
                paqueteElegido
                  ? `Continuar · ${formatearCop(paqueteElegido.precioBase)}`
                  : 'Continuar con este paquete'
              }
              deshabilitado={!paqueteElegido || !vehiculoElegido}
              onPress={continuar}
            />
          </View>

          <View style={styles.espacioInferior} />
        </ScrollView>
      ) : null}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 32,
  },
  centro: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  textoCargando: {
    ...tipografia.cuerpoFuerte,
    color: colores.textoSuave,
  },
  tarjetaEncabezado: {
    backgroundColor: colores.blanco,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colores.borde,
    marginBottom: 20,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
  },
  contenedorFoto: {
    width: '100%',
    height: 165,
    backgroundColor: '#E2E8F0',
    position: 'relative',
  },
  foto: {
    width: '100%',
    height: '100%',
  },
  badgeAliadoFlotante: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  badgeAliadoFlotanteTexto: {
    color: colores.blanco,
    fontSize: 12,
    fontWeight: '700',
  },
  cuerpoEncabezado: {
    padding: 16,
    gap: 8,
  },
  nombreLavadero: {
    ...tipografia.seccion,
    fontSize: 21,
    fontWeight: '800',
    color: colores.texto,
    letterSpacing: 0.2,
  },
  filaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  iconoPill: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoChipPrincipal: {
    ...tipografia.cuerpo,
    fontSize: 13,
    color: colores.texto,
    flex: 1,
    fontWeight: '500',
  },
  filaChipsSecundarios: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  chipSecundario: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  textoChipSecundario: {
    ...tipografia.detalle,
    fontSize: 12,
    color: colores.azulProfundo,
    fontWeight: '600',
  },
  filaTituloPaso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    marginBottom: 10,
  },
  circuloPaso: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colores.azul,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numeroPaso: {
    color: colores.blanco,
    fontSize: 14,
    fontWeight: '800',
  },
  tituloSeccion: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 16,
    fontWeight: '700',
  },
  contenedorSelector: {
    marginBottom: 16,
  },
  contenedorPaquetes: {
    marginBottom: 12,
  },
  cajaVacia: {
    marginBottom: 20,
  },
  contenedorBoton: {
    marginTop: 12,
  },
  espacioInferior: {
    height: 36,
  },
});
