import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { mensajeDeError } from '@/core/api/client';
import { useSolicitud } from '@/features/servicios/application/SolicitudContext';
import { useExigirSeleccion } from '@/features/servicios/application/useExigirSeleccion';
import { diasConFranjas, esFranjaValida, formatearFechaHora } from '@/features/servicios/domain/horario';
import type { ReglasSolicitud } from '@/features/servicios/domain/solicitud';
import { getReglas } from '@/features/servicios/infrastructure/servicios.api';
import { SelectorFechaHora } from '@/features/servicios/presentation/SelectorFechaHora';

type Fase = 'cargando' | 'error' | 'listo';

// Paso 2 de la solicitud (HU06): día y hora de recogida. Solo se ofrecen franjas válidas, calculadas con las
// reglas y la hora del servidor (no con el reloj del celular). Todas las horas son de Colombia.
export default function FechaHoraScreen() {
  const router = useRouter();
  const seleccion = useExigirSeleccion();
  const { datos, actualizar } = useSolicitud();
  const [fase, setFase] = useState<Fase>('cargando');
  const [mensajeError, setMensajeError] = useState('');
  const [reglas, setReglas] = useState<ReglasSolicitud | null>(null);
  const [claveDia, setClaveDia] = useState<string | null>(null);
  // Falló una recarga (p. ej. sin red) pero ya hay horarios en pantalla: se avisa sin taparlos.
  const [recargaFallida, setRecargaFallida] = useState(false);
  const hayDatos = useRef(false);

  const cargar = useCallback(async () => {
    try {
      setReglas(await getReglas());
      hayDatos.current = true;
      setRecargaFallida(false);
      setFase('listo');
    } catch (error) {
      if (hayDatos.current) {
        // Ya hay horarios en pantalla: se conservan (el servidor valida de nuevo al confirmar).
        setRecargaFallida(true);
      } else {
        setMensajeError(mensajeDeError(error));
        setFase('error');
      }
    }
  }, []);

  // Al abrir y al volver desde el resumen: pide las reglas otra vez (hora vigente del servidor).
  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  const dias = useMemo(() => (reglas ? diasConFranjas(reglas) : []), [reglas]);

  if (!seleccion) return null; // useExigirSeleccion ya lleva a elegir tipo de lavado y vehículo

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/solicitar/direccion' as Href));
  const reintentar = () => {
    if (!hayDatos.current) setFase('cargando');
    void cargar();
  };

  // La hora elegida antes (o devuelta desde el resumen) puede haber dejado de valer con la hora del servidor:
  // se comprueba en cada pintado, sin efectos. Si ya no vale, se avisa y no cuenta como elegida.
  const horaElegida =
    datos.fechaHoraRecogida && reglas && esFranjaValida(datos.fechaHoraRecogida, reglas.ahoraUtc, reglas)
      ? datos.fechaHoraRecogida
      : null;
  const horaVencida = Boolean(datos.fechaHoraRecogida && reglas && !horaElegida);

  // Día mostrado: el que tocó la persona, el de la hora ya elegida o el primero disponible.
  const diaDeLaHora = dias.find((d) => d.franjas.includes(horaElegida ?? ''))?.clave ?? null;
  const diaElegido = claveDia && dias.some((d) => d.clave === claveDia) ? claveDia : (diaDeLaHora ?? dias[0]?.clave ?? null);

  const elegirDia = (clave: string) => {
    setClaveDia(clave);
    // Al cambiar de día la hora elegida (de otro día) ya no aplica.
    const dia = dias.find((d) => d.clave === clave);
    if (datos.fechaHoraRecogida && !dia?.franjas.includes(datos.fechaHoraRecogida)) {
      actualizar({ fechaHoraRecogida: null });
    }
  };

  const elegirFranja = (franjaUtc: string) => actualizar({ fechaHoraRecogida: franjaUtc });

  return (
    <FondoLavado
      titulo="Fecha y hora"
      subtitulo="Elige cuándo recogemos tu vehículo"
      encabezadoFijo
      sinTarjeta
      onVolver={volver}
    >
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : fase === 'error' ? (
        <View>
          <Aviso texto={mensajeError} />
          <Boton texto="Reintentar" onPress={reintentar} />
        </View>
      ) : reglas && dias.length === 0 ? (
        <View>
          <Aviso tipo="info" texto="Por ahora no hay horarios disponibles. Inténtalo de nuevo más tarde" />
          <Boton texto="Reintentar" variante="secundario" onPress={reintentar} />
        </View>
      ) : reglas ? (
        <>
          {recargaFallida ? <Aviso tipo="info" texto="No pudimos actualizar los horarios. Revisa tu conexión; te mostramos los últimos que conocíamos" /> : null}
          {horaVencida ? <Aviso texto="La hora que habías elegido ya no está disponible. Elige otra" /> : null}
          <SelectorFechaHora
            dias={dias}
            diaElegido={diaElegido}
            franjaElegida={horaElegida}
            utcOffsetMinutos={reglas.utcOffsetMinutos}
            onElegirDia={elegirDia}
            onElegirFranja={elegirFranja}
          />
          <Text style={styles.nota}>Las horas son de Colombia. Recogemos de lunes a sábado.</Text>
          {horaElegida ? (
            <Text style={styles.elegida} numberOfLines={2}>
              Elegiste: {formatearFechaHora(horaElegida, reglas.utcOffsetMinutos)}
            </Text>
          ) : null}
          <Boton
            texto="Continuar"
            onPress={() => router.push('/solicitar/resumen' as Href)}
            deshabilitado={!horaElegida}
          />
        </>
      ) : null}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center' },
  nota: { ...tipografia.ayuda, color: colores.textoSuave, marginBottom: 12 },
  elegida: { ...tipografia.etiqueta, color: colores.azulProfundo, marginBottom: 16 },
});
