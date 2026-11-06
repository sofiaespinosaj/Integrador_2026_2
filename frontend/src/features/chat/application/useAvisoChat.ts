import { useCallback, useEffect, useRef, useState } from 'react';
import { mensajeDeError } from '@/core/api/client';
import { aceptar } from '@/core/legal/aceptaciones';
import { obtenerDocumento, type DocumentoConContenido } from '@/core/legal/documentos';
import { esVersionNoVigente } from '@/features/servicios/domain/politica-servicio';
import {
  MSG_ERROR_ACEPTAR,
  MSG_VERSION_NUEVA,
  SLUG_AVISO_CHAT,
  TIPO_AVISO_CHAT,
  type FaseAviso,
} from '../domain/aviso-chat';

// Aviso del chat (HU45): pide el texto vigente al servidor, registra la aceptación de la versión que se mostró y avisa
// al chat para que cargue. La decisión de qué es válido es del servidor. No guarda nada en el teléfono: si la persona
// sale sin aceptar, la próxima vez el servidor vuelve a pedirlo.
export function useAvisoChat(alAceptar: () => void) {
  const [fase, setFase] = useState<FaseAviso>('cargando');
  const [documento, setDocumento] = useState<DocumentoConContenido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Cerrojo contra el doble toque: el estado tarda un render en deshabilitar el botón.
  const aceptando = useRef(false);

  const cargar = useCallback(async () => {
    setFase('cargando');
    setError(null);
    try {
      setDocumento(await obtenerDocumento(SLUG_AVISO_CHAT));
      setFase('listo');
    } catch (e) {
      setError(mensajeDeError(e));
      setFase('error');
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  const aceptarAviso = useCallback(async () => {
    if (aceptando.current || !documento) return;
    aceptando.current = true;
    setFase('aceptando');
    setAviso(null);
    try {
      await aceptar(TIPO_AVISO_CHAT, documento.version);
      alAceptar();
    } catch (e) {
      if (esVersionNoVigente(e)) {
        // Cambió la versión: se muestra la nueva y no se registra nada.
        await cargar();
        setAviso(MSG_VERSION_NUEVA);
      } else {
        setFase('listo');
        setAviso(MSG_ERROR_ACEPTAR);
      }
    } finally {
      aceptando.current = false;
    }
  }, [alAceptar, cargar, documento]);

  return { fase, documento, error, aviso, cargar, aceptarAviso };
}
