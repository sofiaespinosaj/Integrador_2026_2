import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, ScrollView } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as Location from 'expo-location';
import { MaterialIcons } from '@expo/vector-icons';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { mensajeDeError } from '@/core/api/client';
import { LavaderoCard } from '@/features/lavaderos/presentation/LavaderoCard';
import { getCatalogoLavaderos, asignarLavadero } from '@/features/lavaderos/infrastructure/lavaderos.api';
import type { LavaderoSalida } from '@/features/lavaderos/domain/lavadero';

type Fase = 'cargando' | 'error' | 'listo' | 'procesando';

export default function SeleccionarLavaderoScreen() {
  const router = useRouter();
  const [fase, setFase] = useState<Fase>('cargando');
  const [mensajeError, setMensajeError] = useState('');
  const [lavaderos, setLavaderos] = useState<LavaderoSalida[]>([]);
  const [lavaderoSeleccionado, setLavaderoSeleccionado] = useState<LavaderoSalida | null>(null);

  const cargar = useCallback(async () => {
    try {
      setFase('cargando');
      const data = await getCatalogoLavaderos();
      setLavaderos(data);
      setFase('listo');
    } catch (error) {
      setMensajeError(mensajeDeError(error));
      setFase('error');
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const reintentar = () => {
    void cargar();
  };

  const procesarEleccion = async (lavaderoRetornado: LavaderoSalida) => {
    // Aquí el estado global de la app guardaría lavaderoRetornado
    // Luego avanzaría al resumen. 
    router.push('/solicitar/resumen' as Href);
  };

  const confirmarSeleccionManual = async () => {
    if (!lavaderoSeleccionado) return;
    try {
      setFase('procesando');
      const resultado = await asignarLavadero({ lavaderoId: lavaderoSeleccionado.id });
      await procesarEleccion(resultado);
    } catch (error) {
      setMensajeError(mensajeDeError(error));
      setFase('error');
    }
  };

  const asignarAutomaticamente = async () => {
    try {
      setFase('procesando');
      // 1. Pedir permisos
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        throw new Error('Necesitamos permisos de ubicación para asignarte el lavadero más cercano.');
      }

      // 2. Obtener GPS
      const location = await Location.getCurrentPositionAsync({});
      
      // 3. Consultar backend para cálculo Haversine
      const resultado = await asignarLavadero({
        latitud: location.coords.latitude,
        longitud: location.coords.longitude,
      });

      // 4. Continuar al resumen
      await procesarEleccion(resultado);
    } catch (error) {
      setMensajeError(mensajeDeError(error));
      setFase('error');
    }
  };

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <FondoLavado titulo="Elegir Lavadero" subtitulo="Selecciona del catálogo o busca el más cercano" encabezadoFijo onVolver={volver}>
      {fase === 'cargando' || fase === 'procesando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
          {fase === 'procesando' && <Text style={styles.textoCarga}>Calculando asignación...</Text>}
        </View>
      ) : fase === 'error' ? (
        <View>
          <Aviso texto={mensajeError} />
          <Boton texto="Reintentar" onPress={reintentar} />
        </View>
      ) : (
        <ScrollView style={styles.contenido} showsVerticalScrollIndicator={false}>
          <View style={styles.tarjetaAutomatica}>
            <MaterialIcons name="my-location" size={32} color={colores.azulMedio} style={styles.iconoLocalizacion} />
            <Text style={styles.tituloAutomatico}>Asignación Automática</Text>
            <Text style={styles.textoAutomatico}>Encontraremos el lavadero más cercano a tu ubicación actual usando GPS.</Text>
            <Boton texto="Asignar por Cercanía" onPress={asignarAutomaticamente} />
          </View>

          <Text style={styles.seccion}>O elige uno del catálogo</Text>

          {lavaderos.length === 0 ? (
            <View style={styles.vacio}>
              <Aviso tipo="info" texto="Por ahora no hay lavaderos disponibles." />
            </View>
          ) : (
            lavaderos.map((l) => (
              <LavaderoCard 
                key={l.id} 
                lavadero={l} 
                selected={lavaderoSeleccionado?.id === l.id} 
                onSelect={setLavaderoSeleccionado} 
              />
            ))
          )}

          {lavaderoSeleccionado && (
            <View style={styles.pie}>
              <Boton texto="Confirmar Lavadero" onPress={confirmarSeleccionManual} />
            </View>
          )}

          <View style={styles.espacioInferior} />
        </ScrollView>
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center' },
  textoCarga: { ...tipografia.cuerpo, color: colores.textoSuave, marginTop: 12 },
  contenido: { flex: 1 },
  seccion: { ...tipografia.seccion, color: colores.texto, marginTop: 24, marginBottom: 15 },
  vacio: { marginBottom: 20 },
  tarjetaAutomatica: {
    backgroundColor: colores.fondo,
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  iconoLocalizacion: { marginBottom: 8 },
  tituloAutomatico: { ...tipografia.subtitulo, color: colores.texto, marginBottom: 8 },
  textoAutomatico: { ...tipografia.cuerpoOpcion, color: colores.textoSecundario, textAlign: 'center', marginBottom: 16 },
  pie: { marginTop: 20 },
  espacioInferior: { height: 72 },
});
