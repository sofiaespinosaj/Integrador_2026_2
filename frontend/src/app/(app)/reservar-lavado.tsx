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
    <FondoLavado titulo="Reservar lavado" subtitulo="Elige tu vehículo y el tipo de lavado" encabezadoFijo onVolver={volver}>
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
              <MaterialCommunityIcons name="lightning-bolt" size={20} color="#0284C7" />
              <Text style={styles.bannerModoTextoExpress}>
                Modo Express: Selecciona tu vehículo y tipo de lavado. Asignaremos el lavadero aliado más cercano automáticamente.
              </Text>
            </View>
          ) : (
            <View style={styles.bannerModoManual}>
              <MaterialCommunityIcons name="storefront-outline" size={20} color={colores.azul} />
              <Text style={styles.bannerModoTextoManual}>
                Modo Personalizado: Selecciona tu vehículo y tipo de lavado. En el próximo paso podrás escoger tu lavadero favorito.
              </Text>
            </View>
          )}

          <Text style={styles.seccion}>1. Selecciona tu vehículo</Text>
          {vehiculos.length === 0 ? (
            <View style={styles.vacio}>
              <Aviso tipo="info" texto="Aún no tienes vehículos registrados" />
              <Boton texto="Registrar vehículo" onPress={() => router.push('/escanear-tarjeta' as never)} />
            </View>
          ) : (
            <VehicleSelector vehiculos={vehiculos} vehiculoSeleccionado={vehiculoElegido} onSelect={elegirVehiculo} />
          )}

          <Text style={styles.seccion}>2. Elige el tipo de lavado</Text>
          {tipos.length === 0 ? (
            <View style={styles.vacio}>
              <Aviso tipo="info" texto="Por ahora no hay tipos de lavado disponibles" />
              <Boton texto="Reintentar" variante="secundario" onPress={reintentar} />
            </View>
          ) : (
            tipos.map((tipo) => (
              <WashTypeCard key={tipo.id} tipo={tipo} selected={tipoElegido?.id === tipo.id} onSelect={elegirTipo} />
            ))
          )}

          {tipoElegido && vehiculoElegido ? (
            <View style={styles.resumen}>
              <Text style={styles.resumenTitulo}>Resumen</Text>
              <Text style={styles.resumenTexto} numberOfLines={2} ellipsizeMode="tail">{tipoElegido.nombre}</Text>
              <Text style={styles.resumenPrecio}>{formatearCop(tipoElegido.precioBase)}</Text>
              <Text style={styles.resumenTexto} numberOfLines={2} ellipsizeMode="tail">
                {construirSeleccion(tipoElegido, vehiculoElegido).resumen.vehiculoEtiqueta}
              </Text>
            </View>
          ) : null}

          <View style={styles.pie}>
            <Boton texto="Continuar" onPress={continuar} deshabilitado={!tipoElegido || !vehiculoElegido} />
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
  seccion: { ...tipografia.seccion, color: colores.texto, marginTop: 10, marginBottom: 15 },
  vacio: { marginBottom: 20 },
  resumen: {
    backgroundColor: colores.espuma,
    borderRadius: radio.campo,
    padding: 16,
    marginTop: 4,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  resumenTitulo: { ...tipografia.etiqueta, color: colores.textoSuave, marginBottom: 6 },
  resumenTexto: { ...tipografia.cuerpo, color: colores.texto },
  resumenPrecio: { ...tipografia.seccion, color: colores.azulProfundo, marginVertical: 2 },
  pie: { marginTop: 20 },
  espacioInferior: { height: 72 },
  bannerModoExpress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: radio.campo,
    padding: 12,
    marginBottom: 10,
  },
  bannerModoTextoExpress: {
    ...tipografia.detalle,
    color: '#0369A1',
    flex: 1,
    lineHeight: 18,
  },
  bannerModoManual: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colores.espuma,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: radio.campo,
    padding: 12,
    marginBottom: 10,
  },
  bannerModoTextoManual: {
    ...tipografia.detalle,
    color: colores.azulProfundo,
    flex: 1,
    lineHeight: 18,
  },
});
