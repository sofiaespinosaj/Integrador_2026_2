import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import {
  consultarServicioActivoConductor,
  consultarHistorialConductor,
  type ServicioActivoConductorDetalle,
} from '@/features/didit/infrastructure/didit-licencia-api';
import { TarjetaServicioConductorCompacta } from '@/features/conductor/presentation/TarjetaServicioConductorCompacta';
import type { ServicioOperativoLavadero } from '@/features/lavaderos/domain/lavadero';
import { getServiciosLavadero } from '@/features/lavaderos/infrastructure/lavaderos.api';
import { TarjetaServicioLavadero } from '@/features/lavaderos/presentation/TarjetaServicioLavadero';
import { TOPE_LISTA_SERVICIOS, type FiltroServicios, type ServicioDetalle } from '@/features/servicios/domain/detalle';
import { listarServicios } from '@/features/servicios/infrastructure/servicios.api';
import { TarjetaServicio } from '@/features/servicios/presentation/TarjetaServicio';

const PESTANAS_CLIENTE: { filtro: FiltroServicios; texto: string }[] = [
  { filtro: 'activos', texto: 'Activos' },
  { filtro: 'historial', texto: 'Historial' },
];

const PESTANAS_CONDUCTOR: { filtro: FiltroServicios; texto: string }[] = [
  { filtro: 'activos', texto: 'Asignados' },
  { filtro: 'historial', texto: 'Historial' },
];

const PESTANAS_LAVADERO: { filtro: FiltroServicios; texto: string }[] = [
  { filtro: 'activos', texto: 'Activos' },
  { filtro: 'historial', texto: 'Historial' },
];

const VACIO_CLIENTE: Record<FiltroServicios, string> = {
  activos: 'Aún no tienes servicios activos',
  historial: 'Tu historial está vacío',
};

const VACIO_CONDUCTOR: Record<FiltroServicios, { titulo: string; sub: string }> = {
  activos: {
    titulo: 'No tienes servicios asignados actualmente',
    sub: 'Activa tu disponibilidad en Inicio para recibir nuevas solicitudes de lavado.',
  },
  historial: {
    titulo: 'Tu historial de servicios está vacío',
    sub: 'Los servicios que atiendas y finalices aparecerán aquí.',
  },
};

const VACIO_LAVADERO: Record<FiltroServicios, { titulo: string; sub: string }> = {
  activos: {
    titulo: 'No tienes servicios activos en curso',
    sub: 'Cuando un vehículo sea programado o asignado a tu lavadero, aparecerá aquí.',
  },
  historial: {
    titulo: 'Sin historial de servicios finalizados',
    sub: 'Los servicios completados exitosamente se archivarán en esta pestaña.',
  },
};

export default function MisServiciosScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const esConductor = user?.role === 'conductor';
  const esLavadero = user?.role === 'lavadero';

  const [filtro, setFiltro] = useState<FiltroServicios>('activos');

  // Estado para Cliente
  const [listas, setListas] = useState<Partial<Record<FiltroServicios, ServicioDetalle[]>>>({});
  const [cargandoCliente, setCargandoCliente] = useState(true);
  const [errorCargaCliente, setErrorCargaCliente] = useState<string | null>(null);
  const ultima = useRef<Record<FiltroServicios, number>>({ activos: 0, historial: 0 });

  // Estado para Conductor
  const [servicioConductor, setServicioConductor] = useState<ServicioActivoConductorDetalle | null>(null);
  const [historialConductor, setHistorialConductor] = useState<ServicioActivoConductorDetalle[]>([]);
  const [cargandoConductor, setCargandoConductor] = useState(true);
  const [errorCargaConductor, setErrorCargaConductor] = useState<string | null>(null);

  // Estado para Lavadero
  const [serviciosLavadero, setServiciosLavadero] = useState<Partial<Record<FiltroServicios, ServicioOperativoLavadero[]>>>({});
  const [cargandoLavadero, setCargandoLavadero] = useState(true);
  const [errorCargaLavadero, setErrorCargaLavadero] = useState<string | null>(null);

  const cargarCliente = useCallback(async (cual: FiltroServicios) => {
    const numero = ++ultima.current[cual];
    setCargandoCliente(true);
    setErrorCargaCliente(null);
    try {
      const lista = await listarServicios(cual);
      if (numero !== ultima.current[cual]) return;
      setListas((previas) => ({ ...previas, [cual]: lista }));
    } catch (error) {
      if (numero !== ultima.current[cual]) return;
      setErrorCargaCliente(mensajeDeError(error));
    } finally {
      if (numero === ultima.current[cual]) setCargandoCliente(false);
    }
  }, []);

  const cargarConductor = useCallback(async (cual: FiltroServicios) => {
    setCargandoConductor(true);
    setErrorCargaConductor(null);
    try {
      if (cual === 'activos') {
        const resp = await consultarServicioActivoConductor();
        setServicioConductor(resp.servicio);
      } else {
        const resp = await consultarHistorialConductor();
        setHistorialConductor(resp.servicios);
      }
    } catch (error) {
      setErrorCargaConductor(mensajeDeError(error));
    } finally {
      setCargandoConductor(false);
    }
  }, []);

  const cargarLavadero = useCallback(async (cual: FiltroServicios) => {
    setCargandoLavadero(true);
    setErrorCargaLavadero(null);
    try {
      const data = await getServiciosLavadero(cual);
      setServiciosLavadero((prev) => ({ ...prev, [cual]: data }));
    } catch (error) {
      setErrorCargaLavadero(mensajeDeError(error));
    } finally {
      setCargandoLavadero(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (esConductor) {
        void cargarConductor(filtro);
      } else if (esLavadero) {
        void cargarLavadero(filtro);
      } else {
        void cargarCliente(filtro);
      }
    }, [esConductor, esLavadero, cargarConductor, cargarLavadero, cargarCliente, filtro]),
  );

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));
  const abrir = (id: string) => router.push(`/servicios/${encodeURIComponent(id)}` as Href);

  const pestanas = esConductor ? PESTANAS_CONDUCTOR : esLavadero ? PESTANAS_LAVADERO : PESTANAS_CLIENTE;

  // Render para Conductor
  if (esConductor) {
    const vacioInfo = VACIO_CONDUCTOR[filtro];

    return (
      <FondoLavado titulo="Mis servicios" subtitulo="Tus servicios asignados e historial" encabezadoFijo onVolver={volver}>
        <View style={styles.pestanas} accessibilityRole="tablist">
          {pestanas.map((p) => {
            const elegida = p.filtro === filtro;
            return (
              <Pressable
                key={p.filtro}
                onPress={() => setFiltro(p.filtro)}
                accessibilityRole="tab"
                accessibilityState={{ selected: elegida }}
                style={[styles.pestana, elegida && styles.pestanaElegida]}
              >
                <Text style={[styles.pestanaTexto, elegida && styles.pestanaTextoElegida]} numberOfLines={1}>
                  {p.texto}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {cargandoConductor ? (
          <View style={styles.centro}>
            <ActivityIndicator size="large" color={colores.azulMedio} />
          </View>
        ) : errorCargaConductor ? (
          <View>
            <Aviso texto={errorCargaConductor} />
            <Boton texto="Reintentar" onPress={() => void cargarConductor(filtro)} />
          </View>
        ) : filtro === 'activos' ? (
          servicioConductor ? (
            <View>
              <TarjetaServicioConductorCompacta
                servicio={servicioConductor}
                onPress={() => abrir(servicioConductor.id)}
              />
            </View>
          ) : (
            <View style={styles.centroVacio}>
              <Text style={styles.vacio}>{vacioInfo.titulo}</Text>
              <Text style={styles.subvacio}>{vacioInfo.sub}</Text>
            </View>
          )
        ) : (
          historialConductor.length > 0 ? (
            <View>
              {historialConductor.map((svc) => (
                <TarjetaServicioConductorCompacta
                  key={svc.id}
                  servicio={svc}
                  onPress={() => abrir(svc.id)}
                />
              ))}
            </View>
          ) : (
            <View style={styles.centroVacio}>
              <Text style={styles.vacio}>{vacioInfo.titulo}</Text>
              <Text style={styles.subvacio}>{vacioInfo.sub}</Text>
            </View>
          )
        )}
      </FondoLavado>
    );
  }

  // Render para Lavadero
  if (esLavadero) {
    const listaLavadero = serviciosLavadero[filtro];
    const vacioInfo = VACIO_LAVADERO[filtro];

    return (
      <FondoLavado titulo="Servicios Asignados" subtitulo="Operación y control del establecimiento" encabezadoFijo onVolver={volver}>
        <View style={styles.pestanas} accessibilityRole="tablist">
          {pestanas.map((p) => {
            const elegida = p.filtro === filtro;
            return (
              <Pressable
                key={p.filtro}
                onPress={() => setFiltro(p.filtro)}
                accessibilityRole="tab"
                accessibilityState={{ selected: elegida }}
                style={[styles.pestana, elegida && styles.pestanaElegida]}
              >
                <Text style={[styles.pestanaTexto, elegida && styles.pestanaTextoElegida]} numberOfLines={1}>
                  {p.texto}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {cargandoLavadero && !listaLavadero ? (
          <View style={styles.centro}>
            <ActivityIndicator size="large" color={colores.azulMedio} />
          </View>
        ) : errorCargaLavadero && !listaLavadero ? (
          <View>
            <Aviso texto={errorCargaLavadero} />
            <Boton texto="Reintentar" onPress={() => void cargarLavadero(filtro)} />
          </View>
        ) : listaLavadero && listaLavadero.length === 0 ? (
          <View style={styles.centroVacio}>
            <MaterialCommunityIcons
              name={filtro === 'activos' ? 'clock-outline' : 'check-all'}
              size={36}
              color={colores.textoSuave}
            />
            <Text style={styles.vacio}>{vacioInfo.titulo}</Text>
            <Text style={styles.subvacio}>{vacioInfo.sub}</Text>
          </View>
        ) : listaLavadero ? (
          <View>
            {listaLavadero.map((s) => (
              <TarjetaServicioLavadero key={s.id} servicio={s} />
            ))}
            {errorCargaLavadero ? (
              <Boton texto="Reintentar" variante="secundario" onPress={() => void cargarLavadero(filtro)} />
            ) : null}
          </View>
        ) : null}
      </FondoLavado>
    );
  }

  // Render para Cliente
  const lista = listas[filtro];
  const topeAlcanzado = filtro === 'historial' && (lista?.length ?? 0) >= TOPE_LISTA_SERVICIOS;

  return (
    <FondoLavado titulo="Mis servicios" subtitulo="Tus reservas de lavado" encabezadoFijo onVolver={volver}>
      <View style={styles.pestanas} accessibilityRole="tablist">
        {pestanas.map((p) => {
          const elegida = p.filtro === filtro;
          return (
            <Pressable
              key={p.filtro}
              onPress={() => setFiltro(p.filtro)}
              accessibilityRole="tab"
              accessibilityState={{ selected: elegida }}
              style={[styles.pestana, elegida && styles.pestanaElegida]}
            >
              <Text style={[styles.pestanaTexto, elegida && styles.pestanaTextoElegida]} numberOfLines={1}>
                {p.texto}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {errorCargaCliente && lista ? (
        <Aviso tipo="info" texto="No pudimos actualizar la lista. Revisa tu conexión; te mostramos lo último que conocíamos" />
      ) : null}

      {!lista && cargandoCliente ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : !lista && errorCargaCliente ? (
        <View>
          <Aviso texto={errorCargaCliente} />
          <Boton texto="Reintentar" onPress={() => void cargarCliente(filtro)} />
        </View>
      ) : lista && lista.length === 0 ? (
        <Text style={styles.vacio}>{VACIO_CLIENTE[filtro]}</Text>
      ) : lista ? (
        <View>
          {lista.map((servicio) => (
            <TarjetaServicio key={servicio.id} servicio={servicio} onPress={() => abrir(servicio.id)} />
          ))}
          {topeAlcanzado ? <Text style={styles.tope}>Mostrando los últimos {TOPE_LISTA_SERVICIOS}</Text> : null}
          {errorCargaCliente ? <Boton texto="Reintentar" variante="secundario" onPress={() => void cargarCliente(filtro)} /> : null}
        </View>
      ) : null}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  pestanas: {
    flexDirection: 'row',
    backgroundColor: colores.espuma,
    borderRadius: radio.campo,
    padding: 4,
    marginBottom: 16,
  },
  pestana: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radio.campo - 4 },
  pestanaElegida: { backgroundColor: colores.blanco },
  pestanaTexto: { ...tipografia.etiqueta, color: colores.textoSuave },
  pestanaTextoElegida: { color: colores.azulProfundo },
  centro: { paddingVertical: 32, alignItems: 'center' },
  centroVacio: { paddingVertical: 40, alignItems: 'center', gap: 8 },
  vacio: { ...tipografia.cuerpoFuerte, color: colores.texto, textAlign: 'center' },
  subvacio: { ...tipografia.etiqueta, color: colores.textoSuave, textAlign: 'center', maxWidth: 280 },
  tope: { ...tipografia.ayuda, color: colores.textoSuave, textAlign: 'center', marginBottom: 12 },
});
