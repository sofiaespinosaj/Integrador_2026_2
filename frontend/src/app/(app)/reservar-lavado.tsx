import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter, useLocalSearchParams, type Href } from 'expo-router';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { mensajeDeError } from '@/core/api/client';
import { WashTypeCard } from '@/features/servicios/presentation/WashTypeCard';
import { VehicleSelector } from '@/features/servicios/presentation/VehicleSelector';
import { getCatalogo, getVehiculosSeleccionables } from '@/features/servicios/infrastructure/servicios.api';
import { useSeleccionLavado } from '@/features/servicios/application/SeleccionLavadoContext';
import { formatearCop } from '@/features/servicios/domain/precio';
import { construirSeleccion, tipoSeleccionable } from '@/features/servicios/domain/seleccion';
import type { TipoLavado, VehiculoSeleccionable } from '@/features/servicios/domain/tipos';

type Fase = 'cargando' | 'error' | 'listo';

export default function ReservarLavadoScreen() {
  const router = useRouter();
  const { modo, tipoLavadoId: expressTipoId } = useLocalSearchParams<{ modo?: string; tipoLavadoId?: string }>();
  const { guardar, limpiar } = useSeleccionLavado();
  const [fase, setFase] = useState<Fase>('cargando');
  const [mensajeError, setMensajeError] = useState('');
  const [tipos, setTipos] = useState<TipoLavado[]>([]);
  const [vehiculos, setVehiculos] = useState<VehiculoSeleccionable[]>([]);
  // Se guardan los IDs elegidos: si tras recargar ya no existen, la selección se descarta sola (abajo).
  const [tipoId, setTipoId] = useState<string | null>(expressTipoId || null);
  const [vehiculoId, setVehiculoId] = useState<string | null>(null);
  const hayDatos = useRef(false);

  // Un tipo sin precio válido nunca queda elegido (la tarjeta tampoco deja tocarlo).
  const tipoElegido = tipos.find((t) => t.id === tipoId && tipoSeleccionable(t)) ?? null;
  const vehiculoElegido = vehiculos.find((v) => v.id === vehiculoId) ?? null;

  const cargar = useCallback(async () => {
    try {
      // En paralelo: el catálogo y mis vehículos.
      const [nuevosTipos, nuevosVehiculos] = await Promise.all([getCatalogo(), getVehiculosSeleccionables()]);
      setTipos(nuevosTipos);
      setVehiculos(nuevosVehiculos);
      hayDatos.current = true;
      setFase('listo');
    } catch (error) {
      // Las elecciones ya hechas se conservan: viven en esta pantalla, que sigue montada.
      setMensajeError(mensajeDeError(error));
      setFase('error');
    }
  }, []);

  // Al abrir y al volver de «Registrar vehículo»: recarga (sin spinner si ya hay datos).
  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  const reintentar = () => {
    if (!hayDatos.current) setFase('cargando');
    void cargar();
  };

  const elegirTipo = (tipo: TipoLavado) => {
    if (!tipoSeleccionable(tipo)) return;
    setTipoId(tipo.id);
    limpiar();
  };

  const elegirVehiculo = (vehiculo: VehiculoSeleccionable) => {
    setVehiculoId(vehiculo.id);
    limpiar();
  };

  // Aquí no se crea nada: se deja la selección y se sigue al paso de dirección (HU06).
  const continuar = () => {
    if (!tipoElegido || !vehiculoElegido) return;
    guardar(construirSeleccion(tipoElegido, vehiculoElegido));
    router.push(`/solicitar/direccion?modo=${modo || 'manual'}` as Href);
  };

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Misma pantalla de la app (safe area incluida), con la barra superior fija y flecha para volver.
  return (
    <FondoLavado titulo="Reservar lavado" subtitulo="Elige tu vehículo y el tipo de lavado" encabezadoFijo sinTarjeta onVolver={volver}>
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : fase === 'error' ? (
        <View>
          <Aviso texto={mensajeError} />
          <Boton texto="Reintentar" onPress={reintentar} />
        </View>
      ) : (
        <>
          {modo === 'express' ? (
            <View style={styles.bannerModoExpress}>
              <View style={styles.iconoPillExpress}>
                <MaterialCommunityIcons name="lightning-bolt" size={18} color="#0284C7" />
              </View>
              <Text style={styles.bannerModoTextoExpress}>
                <Text style={styles.bannerTextoFuerte}>Lavado Express: </Text>
                Asignaremos automáticamente el lavadero aliado más cercano a tu dirección.
              </Text>
            </View>
          ) : (
            <View style={styles.bannerModoManual}>
              <View style={styles.iconoPillManual}>
                <MaterialCommunityIcons name="storefront-outline" size={18} color={colores.azul} />
              </View>
              <Text style={styles.bannerModoTextoManual}>
                <Text style={styles.bannerTextoFuerte}>Modo Personalizado: </Text>
                En el siguiente paso podrás escoger tu lavadero favorito.
              </Text>
            </View>
          )}

          {/* Sección 1: Selección de Vehículo */}
          <View style={styles.filaTituloPaso}>
            <View style={styles.circuloPaso}>
              <Text style={styles.numeroPaso}>1</Text>
            </View>
            <Text style={styles.tituloSeccion}>Selecciona tu vehículo</Text>
          </View>

          {vehiculos.length === 0 ? (
            <View style={styles.vacio}>
              <Aviso tipo="info" texto="Aún no tienes vehículos registrados" />
              <Boton texto="Registrar vehículo" onPress={() => router.push('/escanear-tarjeta' as never)} />
            </View>
          ) : (
            <View style={styles.contenedorSelector}>
              <VehicleSelector vehiculos={vehiculos} vehiculoSeleccionado={vehiculoElegido} onSelect={elegirVehiculo} />
            </View>
          )}

          {/* Sección 2: Elige el tipo de lavado */}
          <View style={styles.filaTituloPaso}>
            <View style={styles.circuloPaso}>
              <Text style={styles.numeroPaso}>2</Text>
            </View>
            <Text style={styles.tituloSeccion}>Elige el tipo de lavado</Text>
          </View>

          {tipos.length === 0 ? (
            <View style={styles.vacio}>
              <Aviso tipo="info" texto="Por ahora no hay tipos de lavado disponibles" />
              <Boton texto="Reintentar" variante="secundario" onPress={reintentar} />
            </View>
          ) : (
            <View style={styles.contenedorTipos}>
              {tipos.map((tipo) => (
                <WashTypeCard key={tipo.id} tipo={tipo} selected={tipoElegido?.id === tipo.id} onSelect={elegirTipo} />
              ))}
            </View>
          )}

          <View style={styles.pie}>
            <Boton
              texto={
                tipoElegido
                  ? `Continuar · ${formatearCop(tipoElegido.precioBase)}`
                  : 'Continuar'
              }
              onPress={continuar}
              deshabilitado={!tipoElegido || !vehiculoElegido}
            />
          </View>

          {/* Espacio para que la barra de pestañas y los botones flotantes no tapen el último botón. */}
          <View style={styles.espacioInferior} />
        </>
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center' },
  vacio: { marginBottom: 20 },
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
  contenedorTipos: {
    marginBottom: 12,
  },
  pie: { marginTop: 16 },
  espacioInferior: { height: 72 },
  bannerModoExpress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0F9FF',
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  iconoPillExpress: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerModoTextoExpress: {
    ...tipografia.detalle,
    color: '#0369A1',
    flex: 1,
    lineHeight: 18,
    fontSize: 13,
  },
  bannerTextoFuerte: {
    fontWeight: '700',
    color: '#075985',
  },
  bannerModoManual: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  iconoPillManual: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerModoTextoManual: {
    ...tipografia.detalle,
    color: colores.azulProfundo,
    flex: 1,
    lineHeight: 18,
    fontSize: 13,
  },
});
