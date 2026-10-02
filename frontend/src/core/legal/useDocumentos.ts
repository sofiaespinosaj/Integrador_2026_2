import { useCallback, useEffect, useState } from 'react';
import { mensajeDeError } from '@/core/api/client';
import { listarDocumentos, type Documento, type TipoDocumento } from './documentos';

// Una sola carga de GET /legal por sesión de la app; si falla, se puede reintentar.
let enCache: Promise<Documento[]> | null = null;

function cargar(): Promise<Documento[]> {
  if (!enCache) {
    enCache = listarDocumentos().catch((error: unknown) => {
      enCache = null;
      throw error;
    });
  }
  return enCache;
}

type Resultado = { intento: number; documentos: Documento[] } | { intento: number; error: string };

// Documentos vigentes, para armar casillas y enlaces con el slug que corresponde a cada tipo.
export function useDocumentos() {
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  useEffect(() => {
    let vigente = true;
    cargar()
      .then((documentos) => vigente && setResultado({ intento, documentos }))
      .catch((e: unknown) => vigente && setResultado({ intento, error: mensajeDeError(e) }));
    return () => {
      vigente = false;
    };
  }, [intento]);

  const actual = resultado?.intento === intento ? resultado : null;
  const documentos = actual && 'documentos' in actual ? actual.documentos : null;
  const error = actual && 'error' in actual ? actual.error : null;

  const deTipo = useCallback(
    (tipo: TipoDocumento) => documentos?.find((d) => d.tipo === tipo) ?? null,
    [documentos],
  );
  const reintentar = useCallback(() => setIntento((i) => i + 1), []);

  return { documentos, error, cargando: actual === null, deTipo, reintentar };
}
