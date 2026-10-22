import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useFotoInicialGuia } from '@/features/inspeccion/application/useFotoInicialGuia';
import { useInspeccionFinal } from '@/features/inspeccion/application/useInspeccionFinal';
import { useOrientacionCaptura } from '@/features/inspeccion/application/useOrientacionCaptura';
import { useSubirToma } from '@/features/inspeccion/application/useSubirToma';
import { ErrorInspeccionApp } from '@/features/inspeccion/domain/errores';
import { puedeRegistrarExcepcion } from '@/features/inspeccion/domain/inspeccionFinal';
import { tituloAngulo } from '@/features/inspeccion/domain/inspeccion';
import type { TomaVista } from '@/features/inspeccion/domain/tipos';
import type { AnguloVistaFinal } from '@/features/inspeccion/domain/tiposFinal';
import { inspeccionFinalApi } from '@/features/inspeccion/infrastructure/inspeccionFinalApi';
import { CapturaAngulo } from '@/features/inspeccion/presentation/CapturaAngulo';
import { GuiaFotoInicial } from '@/features/inspeccion/presentation/GuiaFotoInicial';
import { ListaAngulosFinal } from '@/features/inspeccion/presentation/ListaAngulosFinal';
import { ResumenInspeccionFinal } from '@/features/inspeccion/presentation/ResumenInspeccionFinal';
import { RevisionToma } from '@/features/inspeccion/presentation/RevisionToma';
import { SelectorExcepcion } from '@/features/inspeccion/presentation/SelectorExcepcion';

// HU18 · T32 — Inspección FINAL del conductor (servicio en camino de regreso): lista de ángulos → captura con la foto inicial de guía →
// revisión → lista → (excepción si no se puede tomar) → cierre. Sin IA y sin kilometraje. El avance vive en la base: al reabrir se retoma.
// Sin conexión se conserva la última vista, el cierre y las excepciones quedan deshabilitados y NADA se guarda para después.
type Pantalla = 'lista' | 'captura' | 'revision' | 'excepcion';

// La toma de una foto ya subida pero sin confirmar, reconstruida de lo que ya sabe la lista (para retomar sin volver a subir).
function tomaDeAngulo(a: AnguloVistaFinal): TomaVista | null {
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

export default function InspeccionFinalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { servicioId } = useLocalSearchParams<{ servicioId: string }>();
  const id = String(servicioId);

  const carga = useInspeccionFinal(id);
  const subida = useSubirToma(id, inspeccionFinalApi);
  const [pantalla, setPantalla] = useState<Pantalla>('lista');
  const [anguloId, setAnguloId] = useState<string | null>(null);
  const [retomada, setRetomada] = useState<TomaVista | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [enviandoExcepcion, setEnviandoExcepcion] = useState(false);
  // La referencia responde en el mismo instante; el estado tarda un ciclo y dos toques rápidos registrarían dos excepciones.
  const enviando = useRef(false);

  // Solo al capturar o revisar una foto la pantalla puede girar; la lista es siempre vertical.
  useOrientacionCaptura(pantalla === 'captura' || pantalla === 'revision');

  const vista = carga.vista;
  const angulo = vista?.angulos.find((a) => a.id === anguloId) ?? null;
  const guia = useFotoInicialGuia(id, anguloId, pantalla === 'captura');

  const volverALista = useCallback(() => {
    subida.reiniciar();
    setRetomada(null);
    setErrorAccion(null);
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

  const elegir = (a: AnguloVistaFinal) => {
    subida.reiniciar();
    setErrorAccion(null);
    setAnguloId(a.id);
    const toma = a.estado === 'tomada' ? tomaDeAngulo(a) : null;
    setRetomada(toma);
    setPantalla(toma ? 'revision' : 'captura');
  };

  // Repetir una foto ya confirmada: deliberado (botón «Repetir»); la nueva toma reemplaza a la anterior.
  const repetirConfirmada = (a: AnguloVistaFinal) => {
    subida.reiniciar();
    setErrorAccion(null);
    setAnguloId(a.id);
    setRetomada(null);
    setPantalla('captura');
  };

  const registrarExcepcion = async (motivo: string) => {
    if (enviando.current || !angulo) return;
    enviando.current = true;
    setEnviandoExcepcion(true);
    setErrorAccion(null);
    try {
      await carga.operar(() => inspeccionFinalApi.registrarExcepcion(id, { angulo: angulo.id, motivo }));
      volverALista();
      await carga.recargar();
    } catch (e) {
      setErrorAccion(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos registrar la excepción. Intenta de nuevo.');
    } finally {
      enviando.current = false;
      setEnviandoExcepcion(false);
    }
  };

  const retirarExcepcion = async (a: AnguloVistaFinal) => {
    if (enviando.current || !a.excepcion) return;
    enviando.current = true;
    setErrorAccion(null);
    try {
      await carga.operar(() => inspeccionFinalApi.retirarExcepcion(id, a.excepcion?.id ?? ''));
      await carga.recargar();
    } catch (e) {
      setErrorAccion(e instanceof ErrorInspeccionApp ? e.message : 'No pudimos retirar la excepción. Intenta de nuevo.');
    } finally {
      enviando.current = false;
    }
  };

  const cerrar = async () => {
    await carga.operar(() => inspeccionFinalApi.cerrar(id));
    await carga.recargar();
  };

  // ---- Carga y error
  if (carga.estado === 'cargando' && !vista) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
        <Text style={styles.ayuda}>Cargando la inspección final…</Text>
      </View>
    );
  }
  if (carga.estado === 'error' && !vista) {
    return (
      <View style={[styles.centrado, { paddingTop: insets.top + 16 }]}>
        <View style={styles.bloque}>
          <Aviso tipo="error" texto={carga.error ?? 'No pudimos cargar la inspección final.'} />
          <Boton texto="Reintentar" onPress={() => void carga.recargar()} icono="reload" />
          <Boton texto="Volver" variante="secundario" onPress={() => router.back()} />
        </View>
      </View>
    );
  }
  if (!vista) return null;

  // ---- Captura: al terminar de subir, pasa sola a la revisión (derivado, sin efectos).
  if (pantalla === 'captura' && angulo && subida.estado.fase === 'lista' && subida.estado.toma) {
    return (
      <RevisionToma
        servicioId={id}
        angulo={angulo}
        toma={subida.estado.toma}
        uriLocal={subida.estado.foto?.uri ?? null}
        api={inspeccionFinalApi}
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
    const excepcion = puedeRegistrarExcepcion(vista, angulo);
    const puedeExcepcion = excepcion.permitido && !carga.sinConexion && !carga.soloLectura;
    return (
      <CapturaAngulo
        angulo={angulo}
        estado={subida.estado}
        onCapturada={(foto) => void subida.capturar({ ...foto, angulo: angulo.id })}
        onReintentar={() => void subida.reintentar()}
        onTomarOtra={() => subida.reiniciar()}
        onVolver={volverALista}
        guia={<GuiaFotoInicial guia={guia} titulo={tituloAngulo(angulo)} />}
        accionSecundaria={
          puedeExcepcion ? (
            <Pressable
              onPress={() => setPantalla('excepcion')}
              accessibilityRole="button"
              accessibilityLabel={`No puedo tomar la foto de ${tituloAngulo(angulo)}`}
              style={({ pressed }) => [styles.noPuedo, pressed && styles.presionado]}
            >
              <Text style={styles.noPuedoTexto}>No puedo tomar esta foto</Text>
            </Pressable>
          ) : null
        }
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
        api={inspeccionFinalApi}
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

  if (pantalla === 'excepcion' && angulo) {
    return (
      <FondoLavado titulo={tituloAngulo(angulo)} subtitulo="" encabezadoFijo sinTarjeta onVolver={enviandoExcepcion ? undefined : () => setPantalla('captura')}>
        <View style={styles.pila}>
          {carga.sinConexion ? <Aviso tipo="error" texto="Sin conexión. Vuelve a intentarlo cuando regrese el internet." /> : null}
          <SelectorExcepcion
            titulo={tituloAngulo(angulo)}
            motivos={vista.motivos}
            enviando={enviandoExcepcion || carga.sinConexion}
            error={errorAccion}
            onElegir={(codigo) => void registrarExcepcion(codigo)}
            onCancelar={() => setPantalla('captura')}
          />
        </View>
      </FondoLavado>
    );
  }

  // ---- Lista de ángulos y resumen
  return (
    <FondoLavado
      titulo="Inspección final"
      subtitulo="Toma una foto de cada ángulo, desde el mismo lugar que en la inicial. Revisaremos la calidad y tú confirmas que se ven claras."
      encabezadoFijo
      sinTarjeta
      onVolver={() => router.back()}
    >
      <View style={styles.pila}>
        {carga.sinConexion ? (
          <>
            <Aviso tipo="error" texto="Sin conexión. Mostramos lo último que cargó. Cerrar la inspección y registrar excepciones se habilitan cuando vuelva el internet." />
            <Boton texto="Reintentar" variante="secundario" onPress={() => void carga.recargar()} icono="reload" />
          </>
        ) : carga.error ? (
          <Aviso tipo="error" texto={carga.error} />
        ) : null}
        {errorAccion ? <Aviso tipo="error" texto={errorAccion} /> : null}
        {carga.soloLectura && !vista.cerrada ? (
          <Aviso tipo="info" texto="El servicio ya no está en camino de regreso: solo puedes consultar las fotos." />
        ) : null}

        <ListaAngulosFinal
          vista={vista}
          soloLectura={carga.soloLectura}
          bloqueado={carga.sinConexion}
          onElegir={elegir}
          onRepetir={repetirConfirmada}
          onRetirarExcepcion={(a) => void retirarExcepcion(a)}
        />

        <ResumenInspeccionFinal vista={vista} sinConexion={carga.sinConexion} onCerrar={cerrar} />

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
  ayuda: { ...tipografia.cuerpo, color: colores.textoSuave },
  noPuedo: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 8, borderRadius: radio.campo, borderWidth: 1.5, borderColor: colores.blanco },
  noPuedoTexto: { ...tipografia.etiqueta, color: colores.blanco, textAlign: 'center' },
  presionado: { opacity: 0.7 },
});
