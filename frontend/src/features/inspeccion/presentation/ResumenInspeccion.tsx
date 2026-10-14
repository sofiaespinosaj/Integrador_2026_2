import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { ErrorInspeccionApp } from '../domain/errores';
import { resumenDeAvance, tituloAngulo } from '../domain/inspeccion';
import type { AnguloVista, VistaInspeccion } from '../domain/tipos';
import { inspeccionApi } from '../infrastructure/inspeccionApi';

// HU13 · T48 — Resumen y cierre (RF-25, RF-45): cuántas fotos obligatorias están confirmadas, cuáles faltan por su nombre y el botón
// para cerrar la inspección. Cerrar documenta el estado inicial del vehículo; NO equivale a que el cliente acepte el reporte ni
// habilita por sí solo llevar el vehículo al lavadero (eso es de otra historia).
interface Props {
  servicioId: string;
  vista: VistaInspeccion;
  onCerrada: () => void;
  // Para ir directo a un ángulo que falta.
  onElegir: (angulo: AnguloVista) => void;
}

export function ResumenInspeccion({ servicioId, vista, onCerrada, onElegir }: Props) {
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [faltanServidor, setFaltanServidor] = useState<string[]>([]);
  // La referencia responde en el mismo instante; el estado tarda un ciclo y dos toques rápidos enviarían dos cierres.
  const enviando = useRef(false);

  const faltanIds = faltanServidor.length > 0 ? faltanServidor : vista.faltan;
  const faltan = vista.angulos.filter((a) => faltanIds.includes(a.id));

  const cerrar = async () => {
    if (enviando.current || !vista.puedeCerrar) return;
    enviando.current = true;
    setCerrando(true);
    setError(null);
    try {
      await inspeccionApi.cerrar(servicioId);
      onCerrada();
    } catch (e) {
      if (e instanceof ErrorInspeccionApp) {
        setError(e.message);
        if (e.faltan) setFaltanServidor(e.faltan);
      } else {
        setError('No pudimos cerrar la inspección. Intenta de nuevo.');
      }
    } finally {
      enviando.current = false;
      setCerrando(false);
    }
  };

  if (vista.cerrada) {
    return (
      <View style={styles.caja}>
        <Text style={styles.titulo}>Inspección cerrada</Text>
        <Text style={styles.cuerpo}>Las fotos del estado inicial del vehículo quedaron guardadas. Ya no se pueden cambiar.</Text>
      </View>
    );
  }

  return (
    <View style={styles.caja}>
      <Text style={styles.titulo}>{resumenDeAvance(vista)}</Text>

      {faltan.length > 0 && (
        <View style={styles.faltan}>
          <Text style={styles.faltanTitulo}>Faltan por confirmar:</Text>
          {faltan.map((a) => (
            <Text key={a.id} style={styles.faltanItem} onPress={() => onElegir(a)} accessibilityRole="link" accessibilityLabel={`Ir a ${tituloAngulo(a)}`}>
              • {tituloAngulo(a)}
            </Text>
          ))}
        </View>
      )}

      {error ? <Aviso tipo="error" texto={error} /> : null}

      <Boton texto="Cerrar inspección" onPress={() => void cerrar()} deshabilitado={!vista.puedeCerrar} cargando={cerrando} icono="lock-check" />
      <Text style={styles.nota}>
        Al cerrar, el estado inicial del vehículo queda documentado. El cliente revisará el reporte en la app; cerrar la inspección no
        lo aprueba por él.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { backgroundColor: colores.blanco, borderRadius: radio.tarjeta, borderWidth: 1, borderColor: colores.borde, padding: 18, gap: 12 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.texto },
  cuerpo: { ...tipografia.cuerpo, color: colores.textoSuave },
  faltan: { gap: 6 },
  faltanTitulo: { ...tipografia.etiqueta, color: colores.texto },
  faltanItem: { ...tipografia.cuerpo, color: colores.azul, minHeight: 44, textAlignVertical: 'center' },
  nota: { ...tipografia.ayuda, color: colores.textoSuave },
});
