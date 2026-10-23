import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { ErrorInspeccionApp } from '../domain/errores';
import { ESTADO_INICIAL, reducirSubida, type EstadoSubida } from '../domain/subida';
import { inspeccionApi, type EntradaSubida } from '../infrastructure/inspeccionApi';
import { prepararFoto } from '../infrastructure/prepararFoto';
import { subirConReintento } from './subirConReintento';

// HU13 · T43 — Captura, preparación y subida de UNA toma, con reintento automático (misma claveToma) y manual. La foto preparada
// vive en el estado de la pantalla: sobrevive a pasar la app a segundo plano. Si el sistema mata la app antes de subir, esa foto
// se pierde y se vuelve a tomar; lo ya subido y confirmado no se pierde (límite documentado: persistirla exigiría otra dependencia).
export interface EntradaCaptura {
  // Lo que devolvió takePictureAsync (con skipProcessing:false).
  uri: string;
  ancho: number;
  alto: number;
  angulo: string;
}

export interface SubidaDeToma {
  estado: EstadoSubida;
  capturar: (entrada: EntradaCaptura) => Promise<void>;
  // Reintento manual con la MISMA foto y la MISMA claveToma.
  reintentar: () => Promise<void>;
  reiniciar: () => void;
}

// HU18: la inspección final sube por su propia API; por defecto sigue siendo la de la inicial.
type ApiSubida = { subir: (servicioId: string, entrada: EntradaSubida) => ReturnType<typeof inspeccionApi.subir> };

export function useSubirToma(servicioId: string, api: ApiSubida = inspeccionApi): SubidaDeToma {
  const [estado, despachar] = useReducer(reducirSubida, ESTADO_INICIAL);
  const montado = useRef(true);
  // El ángulo no es parte del estado visible, pero hace falta para reintentar.
  const angulo = useRef<string>('');
  const cancelado = useCallback(() => !montado.current, []);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const subir = useCallback(
    async (uri: string, claveToma: string) => {
      despachar({ tipo: 'subiendo' });
      try {
        const r = await subirConReintento({
          claveToma,
          cancelado,
          subir: (clave) => api.subir(servicioId, { uri, angulo: angulo.current, claveToma: clave }),
        });
        if (montado.current) despachar({ tipo: 'subida_ok', toma: r.foto, claveToma });
      } catch (e) {
        if (!montado.current) return;
        const app = e instanceof ErrorInspeccionApp ? e : null;
        despachar({
          tipo: 'error',
          claveToma,
          mensaje: app?.message ?? 'No pudimos subir la foto. Intenta de nuevo.',
          codigo: app?.code ?? 'NO_DISPONIBLE',
          // La foto sirve para reintentar solo si el fallo fue de red o del servidor; ante un 4xx hay que volver a tomarla.
          reintentable: app ? !app.hayRespuesta || (app.status !== undefined && app.status >= 500) : false,
        });
      }
    },
    [api, servicioId, cancelado],
  );

  const capturar = useCallback(
    async (entrada: EntradaCaptura) => {
      const claveToma = Crypto.randomUUID();
      angulo.current = entrada.angulo;
      despachar({ tipo: 'capturada', claveToma });
      try {
        const foto = await prepararFoto({ uri: entrada.uri, ancho: entrada.ancho, alto: entrada.alto });
        if (!montado.current) return;
        despachar({ tipo: 'preparada', foto });
        await subir(foto.uri, claveToma);
      } catch (e) {
        if (!montado.current) return;
        despachar({
          tipo: 'error',
          claveToma,
          mensaje: e instanceof Error ? e.message : 'No pudimos preparar la foto. Vuelve a tomarla.',
          codigo: 'PREPARACION',
          reintentable: false,
        });
      }
    },
    [subir],
  );

  const reintentar = useCallback(async () => {
    if (estado.foto && estado.claveToma) await subir(estado.foto.uri, estado.claveToma);
  }, [estado.foto, estado.claveToma, subir]);

  const reiniciar = useCallback(() => despachar({ tipo: 'reiniciar' }), []);

  return { estado, capturar, reintentar, reiniciar };
}
