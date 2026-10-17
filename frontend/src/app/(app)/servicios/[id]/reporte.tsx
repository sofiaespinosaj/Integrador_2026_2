import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { ErrorReporteApp, MENSAJE_GENERICO } from '@/features/reporte-inicial/domain/errores';
import { hallazgosDeFoto, numerarHallazgos } from '@/features/reporte-inicial/domain/hallazgos';
import {
  LIMITE_COMENTARIO_GENERAL,
  PASOS_REVISION_CLIENTE,
  resumenParaCliente,
  textoEstadoParaCliente,
  type BorradorRespuesta,
  type MarcaBorrador,
} from '@/features/reporte-inicial/domain/respuesta';
import { OPCIONES_TIPO } from '@/features/reporte-inicial/domain/formulario';
import type { EntradaHallazgo, VistaReporte } from '@/features/reporte-inicial/domain/tipos';
import { useResponderReporte } from '@/features/reporte-inicial/application/useResponderReporte';
import { reporteApi } from '@/features/reporte-inicial/infrastructure/reporteApi';
import { FormularioHallazgo } from '@/features/reporte-inicial/presentation/FormularioHallazgo';
import { FotoConZonas } from '@/features/reporte-inicial/presentation/FotoConZonas';
import { ListaHallazgos } from '@/features/reporte-inicial/presentation/ListaHallazgos';
import { MarcaHallazgo } from '@/features/reporte-inicial/presentation/MarcaHallazgo';

type Fase = 'cargando' | 'error' | 'listo';

const MARCA_VACIA: MarcaBorrador = { noCoincide: false, comentario: '' };

// HU15 · T39 · RH15-28…32, RH15-64…68 — Reporte del estado inicial del vehículo, visto por el CLIENTE. Solo ve lo que su conductor confirmó o agregó (el servidor recorta: nunca
// borradores ni datos técnicos). Puede marcar «No coincide» y comentar cada hallazgo, agregar lo que falta, dejar un comentario, y ACEPTAR o decir «No estoy de acuerdo»
// (que exige detalle). Todo lo que arma es un borrador hasta que responde. Las zonas de las fotos son APROXIMADAS; la lista de hallazgos dice lo mismo en texto.
// Estados de carga, error, sin conexión y vacío; nunca NaN/undefined/null; sin reloj del teléfono.
export default function ReporteClienteScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const servicioId = String(id);

  const [fase, setFase] = useState<Fase>('cargando');
  const [vista, setVista] = useState<VistaReporte | null>(null);
  const [mensajeError, setMensajeError] = useState('');
  const [recargaFallida, setRecargaFallida] = useState(false);
  const [borrador, setBorrador] = useState<BorradorRespuesta>({ comentario: '', marcas: {}, agregados: [] });
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const respuesta = useResponderReporte(servicioId);

  const cargar = useCallback(async () => {
    try {
      const r = await reporteApi.obtener(servicioId);
      setVista(r.disponible ? r : null);
      setRecargaFallida(false);
      setFase('listo');
    } catch (e) {
      if (vista) setRecargaFallida(true);
      else {
        setMensajeError(e instanceof ErrorReporteApp ? e.message : MENSAJE_GENERICO);
        setFase('error');
      }
    }
  }, [servicioId, vista]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [servicioId]),
  );

  const puedeResponder = vista !== null && vista.estado === 'enviado_cliente';
  const numerados = vista ? numerarHallazgos(vista.hallazgos) : [];
  const textoEstado = vista ? textoEstadoParaCliente(vista.estado, vista.sinRespuesta) : null;

  const cambiarMarca = (hallazgoId: string, marca: MarcaBorrador) => setBorrador((b) => ({ ...b, marcas: { ...b.marcas, [hallazgoId]: marca } }));
  const agregar = (entrada: EntradaHallazgo) => {
    setBorrador((b) => ({ ...b, agregados: [...b.agregados, entrada] }));
    setFormularioAbierto(false);
  };
  const quitarAgregado = (indice: number) => setBorrador((b) => ({ ...b, agregados: b.agregados.filter((_a, i) => i !== indice) }));

  const enviarRespuesta = async (aceptar: boolean) => {
    const resultado = await respuesta.responder(aceptar, borrador);
    if (!resultado) return;
    setBorrador({ comentario: '', marcas: {}, agregados: [] });
    await cargar();
  };

  const confirmarAceptar = () => {
    Alert.alert('Aceptar el reporte', 'Confirmas que el estado que muestra el reporte coincide con el de tu vehículo. Después de aceptarlo no se puede cambiar.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Aceptar', onPress: () => void enviarRespuesta(true) },
    ]);
  };

  const etiquetaDeFoto = (fotoId: string) => vista?.fotos.find((f) => f.fotoId === fotoId)?.etiqueta ?? 'Foto';
  const etiquetaDeTipo = (tipo: string) => OPCIONES_TIPO.find((o) => o.tipo === tipo)?.etiqueta ?? 'Otro daño';

  return (
    <FondoLavado titulo="Reporte del vehículo" subtitulo="Estado inicial de tu vehículo" encabezadoFijo sinTarjeta onVolver={() => router.back()}>
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
          <Text style={styles.ayuda}>Cargando el reporte…</Text>
        </View>
      ) : fase === 'error' ? (
        <View style={styles.bloque}>
          <Aviso tipo="error" texto={mensajeError} />
          <Boton texto="Reintentar" icono="reload" onPress={() => void cargar()} />
        </View>
      ) : !vista ? (
        <View style={styles.bloque}>
          <Aviso tipo="info" texto="Todavía no hay un reporte para revisar. Cuando tu conductor lo envíe, te avisaremos aquí." />
          <Boton texto="Actualizar" variante="secundario" icono="refresh" onPress={() => void cargar()} />
        </View>
      ) : (
        <View style={styles.pila}>
          {recargaFallida ? <Aviso tipo="info" texto="No pudimos actualizar el reporte. Revisa tu conexión; te mostramos lo último que conocíamos." /> : null}
          {textoEstado ? <Aviso tipo="info" texto={textoEstado} /> : null}
          <Text style={styles.resumen}>{resumenParaCliente(vista.hallazgos)}</Text>
          {puedeResponder ? (
            <View style={styles.pasos}>
              {PASOS_REVISION_CLIENTE.map((paso, i) => (
                <View key={paso} style={styles.paso}>
                  <Text style={styles.pasoNumero}>{i + 1}</Text>
                  <Text style={styles.pasoTexto}>{paso}</Text>
                </View>
              ))}
              <Text style={styles.ayudaPequena}>Las marcas sobre las fotos son aproximadas. Lo que aceptes queda como constancia del estado inicial de tu vehículo.</Text>
            </View>
          ) : null}

          {vista.fotos.map((foto) => (
            <View key={foto.fotoId} style={styles.bloque}>
              <FotoConZonas servicioId={servicioId} foto={foto} hallazgos={hallazgosDeFoto(numerados, foto.fotoId)} />
              <ListaHallazgos
                hallazgos={vista.hallazgos}
                fotoId={foto.fotoId}
                paraCliente
                auditable={false}
                pie={
                  puedeResponder
                    ? (h) => <MarcaHallazgo marca={borrador.marcas[h.id] ?? MARCA_VACIA} deshabilitado={respuesta.enviando} onCambiar={(m) => cambiarMarca(h.id, m)} />
                    : undefined
                }
              />
            </View>
          ))}

          {puedeResponder ? (
            <>
              <Text style={styles.seccion} accessibilityRole="header">
                Tu respuesta
              </Text>
              {borrador.agregados.length > 0 ? (
                <View style={styles.bloque}>
                  <Text style={styles.seccion} accessibilityRole="header">
                    Lo que agregaste
                  </Text>
                  {borrador.agregados.map((a, i) => (
                    <View key={`${a.fotoId}-${a.tipo}-${i}`} style={styles.agregado}>
                      <Text style={styles.agregadoTexto}>{`${etiquetaDeTipo(a.tipo)} en ${etiquetaDeFoto(a.fotoId)}`}</Text>
                      <Boton texto="Quitar" variante="secundario" icono="close" onPress={() => quitarAgregado(i)} deshabilitado={respuesta.enviando} />
                    </View>
                  ))}
                </View>
              ) : null}

              {formularioAbierto ? (
                <FormularioHallazgo fotos={vista.fotos} fotoInicial={null} guardando={false} error={null} onGuardar={agregar} onCancelar={() => setFormularioAbierto(false)} />
              ) : (
                <Boton texto="Agregar un daño que no aparece" variante="secundario" icono="plus-circle-outline" onPress={() => setFormularioAbierto(true)} deshabilitado={respuesta.enviando} />
              )}

              <CampoTexto
                etiqueta="Comentario general (opcional)"
                icono="comment-text-outline"
                value={borrador.comentario}
                onChangeText={(comentario) => setBorrador((b) => ({ ...b, comentario }))}
                maxLength={LIMITE_COMENTARIO_GENERAL}
                lineas={3}
                ayuda={`Hasta ${LIMITE_COMENTARIO_GENERAL} caracteres.`}
              />

              {respuesta.error ? <Aviso tipo="error" texto={respuesta.error} /> : null}

              <View style={styles.bloque}>
                <Boton texto="Aceptar el reporte" icono="check-circle-outline" onPress={confirmarAceptar} cargando={respuesta.enviando} />
                <Boton texto="No estoy de acuerdo" variante="secundario" icono="close-circle-outline" onPress={() => void enviarRespuesta(false)} deshabilitado={respuesta.enviando} />
                <Text style={styles.ayuda}>Si no estás de acuerdo, indica qué no coincide (con «No coincide» en un daño, agregando uno o con un comentario).</Text>
              </View>
            </>
          ) : null}
        </View>
      )}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center', gap: 12 },
  // Ocupa todo el ancho: los botones no se encogen al texto y no se cortan.
  bloque: { alignSelf: 'stretch', gap: 10 },
  pila: { gap: 14 },
  seccion: { ...tipografia.seccion, color: colores.texto },
  agregado: { gap: 8 },
  agregadoTexto: { ...tipografia.cuerpoFuerte, color: colores.texto },
  ayuda: { ...tipografia.cuerpo, color: colores.textoSuave },
  resumen: { ...tipografia.cuerpoFuerte, color: colores.texto },
  pasos: { gap: 10, backgroundColor: colores.espuma, borderRadius: radio.campo, padding: 14 },
  paso: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  pasoNumero: { ...tipografia.etiqueta, color: colores.blanco, backgroundColor: colores.azul, width: 24, height: 24, borderRadius: 12, textAlign: 'center', lineHeight: 24, overflow: 'hidden' },
  pasoTexto: { ...tipografia.cuerpo, color: colores.texto, flex: 1 },
  ayudaPequena: { ...tipografia.ayuda, color: colores.textoSuave },
});
