import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useAccionesReporte } from '@/features/reporte-inicial/application/useAccionesReporte';
import { useReporteInicial } from '@/features/reporte-inicial/application/useReporteInicial';
import { accionesConductor } from '@/features/reporte-inicial/domain/acciones';
import { TEXTO_ZONAS_APROXIMADAS, hallazgosDeFoto, hayHallazgosDeIa, numerarHallazgos } from '@/features/reporte-inicial/domain/hallazgos';
import { etiquetaEstado, resumenTexto } from '@/features/reporte-inicial/domain/textos';
import { reporteApi } from '@/features/reporte-inicial/infrastructure/reporteApi';
import { FormularioHallazgo } from '@/features/reporte-inicial/presentation/FormularioHallazgo';
import { FotoConZonas } from '@/features/reporte-inicial/presentation/FotoConZonas';
import { ListaHallazgos } from '@/features/reporte-inicial/presentation/ListaHallazgos';

// HU15 · T35 · RH15-63, RH15-65, RH15-78 — Reporte de estado inicial del CONDUCTOR. Se abre tras cerrar la inspección: crea o retoma el reporte (idempotente) y,
// mientras el servidor lo genera, vuelve a preguntar cada 3 s. Después: auditoría (fotos con zonas aproximadas, confirmar/descartar/agregar), enviar al cliente,
// y el estado de su respuesta (pendiente, aceptado, con discrepancia, sin respuesta) con «Ajustar» para la versión nueva. Qué botones hay y por qué lo decide
// el dominio (accionesConductor); el servidor sigue siendo la autoridad. Estados de carga, error, sin conexión y vacío; nunca NaN/undefined/null; sin reloj
// del teléfono. «Llevar al lavadero» NO está aquí: vive en la tarjeta del servicio.
export default function ReporteInicialScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { servicioId } = useLocalSearchParams<{ servicioId: string }>();
  const id = String(servicioId);

  const carga = useReporteInicial(id);
  const acciones = useAccionesReporte(id, carga.actualizarVista);
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [fotoParaAgregar, setFotoParaAgregar] = useState<string | null>(null);
  const vistoDe = useRef<string | null>(null);

  const vista = carga.vista;

  // RH15-78: al ver la respuesta del cliente (acepte, con o sin correcciones, o no esté de acuerdo) el aviso de su panel se marca como visto, una vez por reporte.
  useEffect(() => {
    if (!vista?.respuesta || (vista.estado !== 'aceptado' && vista.estado !== 'con_discrepancia')) return;
    if (vistoDe.current === vista.id) return;
    vistoDe.current = vista.id;
    void reporteApi.marcarVisto(id).catch(() => undefined);
  }, [vista, id]);

  // ---- Carga y error
  if (carga.estado === 'cargando' && !vista) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
        <Text style={styles.ayuda}>Cargando el reporte…</Text>
      </View>
    );
  }
  if (carga.estado === 'error' && !vista) {
    return (
      <View style={[styles.centrado, { paddingTop: insets.top + 16 }]}>
        <View style={styles.bloque}>
          <Aviso tipo="error" texto={carga.error ?? 'No pudimos cargar el reporte.'} />
          <Boton texto="Reintentar" onPress={() => void carga.recargar()} icono="reload" />
          <Boton texto="Volver" variante="secundario" onPress={() => router.back()} />
        </View>
      </View>
    );
  }
  if (!vista) return null;

  const a = accionesConductor(vista);
  const numerados = numerarHallazgos(vista.hallazgos);
  const puedeEditar = !carga.soloLectura;
  const formulario = (
    <FormularioHallazgo
      fotos={vista.fotos}
      fotoInicial={fotoParaAgregar}
      guardando={acciones.ocupado}
      error={acciones.error}
      onGuardar={(entrada) => {
        void acciones.agregar(entrada).then((agregado) => {
          if (agregado) setFormularioAbierto(false);
        });
      }}
      onCancelar={() => setFormularioAbierto(false)}
    />
  );
  const comentarioDelCliente = vista.respuesta?.comentario;

  const confirmarEnvio = () => {
    Alert.alert('Enviar al cliente', 'Después de enviarlo no podrás cambiar los hallazgos. ¿Enviar el reporte?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Enviar', onPress: () => void acciones.enviar() },
    ]);
  };

  const abrirFormulario = (fotoId: string | null) => {
    acciones.limpiarError();
    setFotoParaAgregar(fotoId);
    setFormularioAbierto(true);
  };

  return (
    <FondoLavado
      titulo="Reporte de estado inicial"
      subtitulo={etiquetaEstado(vista.estado, { sinRespuesta: vista.sinRespuesta })}
      encabezadoFijo
      sinTarjeta
      onVolver={() => router.back()}
    >
      <View style={styles.pila}>
        {carga.sinConexion ? <Aviso tipo="info" texto="Sin conexión. Seguimos intentando; lo que ves puede no estar al día." /> : null}
        {acciones.error ? <Aviso tipo="error" texto={acciones.error} /> : null}
        {carga.error ? <Aviso tipo="error" texto={carga.error} /> : null}
        {carga.soloLectura ? <Aviso tipo="info" texto="El servicio ya no está en inspección inicial: solo puedes consultar el reporte." /> : null}

        {a.fase === 'generando' ? (
          <View style={styles.generando}>
            <ActivityIndicator size="large" color={colores.azul} />
          </View>
        ) : null}
        {a.mensaje ? <Aviso tipo="info" texto={a.mensaje} /> : null}
        {a.fase !== 'generando' && hayHallazgosDeIa(vista.hallazgos) ? <Aviso tipo="info" texto={TEXTO_ZONAS_APROXIMADAS} /> : null}
        {a.comentarioAnterior ? <Aviso tipo="info" texto={`Lo que dijo el cliente: ${a.comentarioAnterior}`} /> : null}
        {comentarioDelCliente ? <Aviso tipo="info" texto={`Comentario del cliente: ${comentarioDelCliente}`} /> : null}

        {vista.resumen && a.fase !== 'generando' ? <Text style={styles.resumen}>{resumenTexto(vista.resumen)}</Text> : null}

        {a.fase !== 'generando'
          ? vista.fotos.map((foto) => (
              <View key={foto.fotoId} style={styles.bloque}>
                <FotoConZonas
                  servicioId={id}
                  foto={foto}
                  hallazgos={hallazgosDeFoto(numerados, foto.fotoId)}
                  onAgregar={a.agregar && puedeEditar ? () => abrirFormulario(foto.fotoId) : undefined}
                />
                <ListaHallazgos
                  hallazgos={vista.hallazgos}
                  fotoId={foto.fotoId}
                  auditable={a.puedeAuditar && puedeEditar}
                  ocupadoId={acciones.ocupadoHallazgoId}
                  onConfirmar={(hallazgoId) => void acciones.confirmar(hallazgoId)}
                  onDescartar={(hallazgoId) => void acciones.descartar(hallazgoId)}
                />
                {formularioAbierto && a.agregar && puedeEditar && fotoParaAgregar === foto.fotoId ? formulario : null}
              </View>
            ))
          : null}

        {formularioAbierto && a.agregar && puedeEditar && fotoParaAgregar === null ? (
          formulario
        ) : !formularioAbierto && a.agregar && puedeEditar ? (
          <Boton texto="Agregar hallazgo" variante="secundario" icono="plus-circle-outline" onPress={() => abrirFormulario(null)} deshabilitado={acciones.ocupado} />
        ) : null}

        {a.enviar.visible && puedeEditar ? (
          <View style={styles.bloque}>
            <Boton texto="Enviar al cliente" icono="send" onPress={confirmarEnvio} deshabilitado={!a.enviar.habilitado} cargando={acciones.ocupado} />
            {a.enviar.motivo ? <Text style={styles.ayuda}>{a.enviar.motivo}</Text> : null}
          </View>
        ) : null}

        {a.ajustar.visible && puedeEditar ? (
          <View style={styles.bloque}>
            <Boton texto="Ajustar el reporte" icono="file-edit-outline" onPress={() => void acciones.ajustar()} cargando={acciones.ocupado} />
            <Text style={styles.ayuda}>Crea una versión nueva con lo que el cliente marcó; la revisas y la envías otra vez.</Text>
          </View>
        ) : null}

        {a.fase === 'esperando_cliente' || a.fase === 'sin_respuesta' ? <Boton texto="Actualizar" variante="secundario" icono="refresh" onPress={() => void carga.recargar()} /> : null}

        {a.fase === 'aceptado' ? <Text style={styles.ayuda}>Ya puedes llevar el vehículo al lavadero desde tu lista de servicios.</Text> : null}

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
  bloque: { alignSelf: 'stretch', gap: 8 },
  pila: { gap: 14 },
  generando: { alignItems: 'center', padding: 24 },
  resumen: { ...tipografia.cuerpoFuerte, color: colores.info },
  pie: { marginTop: 4 },
  ayuda: { ...tipografia.cuerpo, color: colores.textoSuave },
});
