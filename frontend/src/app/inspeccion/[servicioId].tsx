import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useInspeccion } from '@/features/inspeccion/application/useInspeccion';
import { useOrientacionCaptura } from '@/features/inspeccion/application/useOrientacionCaptura';
import { useSubirToma } from '@/features/inspeccion/application/useSubirToma';
import { ErrorInspeccionApp } from '@/features/inspeccion/domain/errores';
import type { AnguloVista, TomaVista } from '@/features/inspeccion/domain/tipos';
import { inspeccionApi } from '@/features/inspeccion/infrastructure/inspeccionApi';
import { CapturaAngulo } from '@/features/inspeccion/presentation/CapturaAngulo';
import { ListaAngulos } from '@/features/inspeccion/presentation/ListaAngulos';
import { ResumenInspeccion } from '@/features/inspeccion/presentation/ResumenInspeccion';
import { RevisionToma } from '@/features/inspeccion/presentation/RevisionToma';

// HU13 · T49 — Inspección fotográfica guiada del conductor (RF-06, RF-08, RF-42): lista de ángulos → captura → revisión → lista →
// cierre. El avance vive en la base: al reabrir la pantalla se retoma sin duplicar tomas (RF-32). El parámetro `estado` (el del
// servicio, que manda el panel) solo decide si se ofrece «Iniciar inspección» (en_camino_recogida → inspeccion_inicial, HU09).
type Pantalla = 'lista' | 'captura' | 'revision';

// La toma de una foto ya subida pero sin confirmar, reconstruida de lo que ya sabe la lista (para retomar sin volver a subir).
function tomaDeAngulo(a: AnguloVista): TomaVista | null {
  if (!a.fotoId) return null;
  return {
    id: a.fotoId,
    angulo: a.id,
    intento: a.intento ?? 1,
    estado: 'subida',
    aceptable: a.aceptable,
    problemas: a.problemas,
    conAdvertencias: a.conAdvertencias,
    repetida: false,
  };
}

export default function InspeccionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { servicioId, estado: estadoServicio } = useLocalSearchParams<{ servicioId: string; estado?: string }>();
  const id = String(servicioId);

  const carga = useInspeccion(id);
  const subida = useSubirToma(id);
  const [pantalla, setPantalla] = useState<Pantalla>('lista');
  const [anguloId, setAnguloId] = useState<string | null>(null);
  const [retomada, setRetomada] = useState<TomaVista | null>(null);
  const [iniciando, setIniciando] = useState(false);
  const [yaIniciada, setYaIniciada] = useState(false);
  const [errorInicio, setErrorInicio] = useState<string | null>(null);
  const iniciandoRef = useRef(false);

  // Solo al capturar o revisar una foto la pantalla puede girar; la lista es siempre vertical.
  useOrientacionCaptura(pantalla !== 'lista');

  const angulo = carga.vista?.angulos.find((a) => a.id === anguloId) ?? null;

  const volverALista = useCallback(() => {
    subida.reiniciar();
    setRetomada(null);
    setPantalla('lista');
  }, [subida]);

  // El botón de atrás del sistema vuelve primero a la lista; solo desde la lista sale de la inspección.
  useEffect(() => {
    const suscripcion = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pantalla === 'lista') return false;
      volverALista();
      return true;
    });
    return () => suscripcion.remove();
  }, [pantalla, volverALista]);

  const iniciar = async () => {
    if (iniciandoRef.current) return;
    iniciandoRef.current = true;
    setIniciando(true);
    setErrorInicio(null);
    try {
      await inspeccionApi.iniciar(id);
      setYaIniciada(true);
      await carga.recargar();
    } catch (e) {
      setErrorInicio(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos iniciar la inspección. Intenta de nuevo.');
    } finally {
      iniciandoRef.current = false;
      setIniciando(false);
    }
  };

  const elegir = (a: AnguloVista) => {
    subida.reiniciar();
    setAnguloId(a.id);
    const toma = a.estado === 'tomada' ? tomaDeAngulo(a) : null;
    setRetomada(toma);
    setPantalla(toma ? 'revision' : 'captura');
  };

  // HU15: tras cerrar la inspección se pide el reporte de estado inicial (la pantalla del reporte lo crea o lo retoma, idempotente).
  const abrirReporte = useCallback(() => {
    router.push(`/reporte-inicial/${encodeURIComponent(id)}` as Href);
  }, [router, id]);

  // Repetir una foto ya confirmada: deliberado (botón «Repetir»); la nueva toma reemplaza a la anterior.
  const repetirConfirmada = (a: AnguloVista) => {
    subida.reiniciar();
    setAnguloId(a.id);
    setRetomada(null);
    setPantalla('captura');
  };

  // ---- Carga y error
  if (carga.estado === 'cargando' && !carga.vista) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
        <Text style={styles.ayuda}>Cargando la inspección…</Text>
      </View>
    );
  }
  if (carga.estado === 'error' && !carga.vista) {
    return (
      <View style={[styles.centrado, { paddingTop: insets.top + 16 }]}>
        <View style={styles.bloque}>
          <Aviso tipo="error" texto={carga.error ?? 'No pudimos cargar la inspección.'} />
          <Boton texto="Reintentar" onPress={() => void carga.recargar()} icono="reload" />
          <Boton texto="Volver" variante="secundario" onPress={() => router.back()} />
        </View>
      </View>
    );
  }
  const vista = carga.vista;
  if (!vista) return null;

  // ---- Ofrecer iniciar: el servicio aún está en camino a recoger y la inspección no se puede abrir todavía.
  const puedeIniciar = estadoServicio === 'en_camino_recogida' && !yaIniciada && carga.soloLectura && !vista.iniciada;
  if (puedeIniciar) {
    return (
      <View style={[styles.centrado, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.bloque}>
          <Text style={styles.titulo}>Inspección inicial</Text>
          <Text style={styles.ayuda}>
            Cuando estés junto al vehículo, inicia la inspección: tomarás fotos guiadas de cada ángulo antes de moverlo.
          </Text>
          {errorInicio ? <Aviso tipo="error" texto={errorInicio} /> : null}
          <Boton texto="Iniciar inspección" onPress={() => void iniciar()} cargando={iniciando} icono="clipboard-check-outline" />
          <Boton texto="Volver" variante="secundario" onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  // ---- Captura: al terminar de subir, pasa sola a la revisión (derivado, sin efectos).
  if (pantalla === 'captura' && angulo && subida.estado.fase === 'lista' && subida.estado.toma) {
    return (
      <RevisionToma
        servicioId={id}
        angulo={angulo}
        toma={subida.estado.toma}
        uriLocal={subida.estado.foto?.uri ?? null}
        onConfirmada={() => {
          volverALista();
          void carga.recargar();
        }}
        onRepetir={() => subida.reiniciar()}
        onVolver={volverALista}
      />
    );
  }

  if (pantalla === 'captura' && angulo) {
    return (
      <CapturaAngulo
        angulo={angulo}
        estado={subida.estado}
        onCapturada={(foto) => void subida.capturar({ ...foto, angulo: angulo.id })}
        onReintentar={() => void subida.reintentar()}
        onTomarOtra={() => subida.reiniciar()}
        onVolver={volverALista}
      />
    );
  }

  if (pantalla === 'revision' && angulo && retomada) {
    return (
      <RevisionToma
        servicioId={id}
        angulo={angulo}
        toma={retomada}
        uriLocal={null}
        onConfirmada={() => {
          volverALista();
          void carga.recargar();
        }}
        onRepetir={() => {
          subida.reiniciar();
          setRetomada(null);
          setPantalla('captura');
        }}
        onVolver={volverALista}
      />
    );
  }

  // ---- Lista de ángulos y resumen
  return (
    <FondoLavado
      titulo="Inspección inicial"
      subtitulo="Toma una foto de cada ángulo antes de mover el vehículo. Revisaremos la calidad y tú confirmas que se ven claras."
      encabezadoFijo
      sinTarjeta
      onVolver={() => router.back()}
    >
      <View style={styles.pila}>
      {carga.error ? <Aviso tipo="error" texto={carga.error} /> : null}
      {carga.soloLectura && !vista.cerrada ? (
        <Aviso tipo="info" texto="El servicio ya no está en inspección inicial: solo puedes consultar las fotos." />
      ) : null}

      <ListaAngulos vista={vista} soloLectura={carga.soloLectura} onElegir={elegir} onRepetir={repetirConfirmada} />

      <ResumenInspeccion
        servicioId={id}
        vista={vista}
        onCerrada={() => {
          void carga.recargar();
          abrirReporte();
        }}
        onAbrirReporte={abrirReporte}
      />

      <View style={styles.pie}>
        <Boton texto="Salir" variante="secundario" onPress={() => router.back()} />
      </View>
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centrado: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colores.fondo },
  // Ocupa todo el ancho: los botones no se encogen al texto y no se cortan.
  bloque: { alignSelf: 'stretch', gap: 16 },
  pila: { gap: 14 },
  pie: { marginTop: 4 },
  titulo: { ...tipografia.seccion, color: colores.texto },
  ayuda: { ...tipografia.cuerpo, color: colores.textoSuave },
});
