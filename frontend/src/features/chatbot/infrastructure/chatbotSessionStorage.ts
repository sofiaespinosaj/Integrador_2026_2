import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const CHATBOT_SESSION_KEY = 'fw.chatbot.sessionId';

export function generarUuid(): string {
  if (typeof Crypto.randomUUID === 'function') {
    return Crypto.randomUUID();
  }
  // Fallback RFC4122 v4 en caso de entorno sin randomUUID nativo
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function leerStorage(clave: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return typeof window !== 'undefined' ? window.localStorage.getItem(clave) : null;
    }
    return await SecureStore.getItemAsync(clave);
  } catch {
    return null;
  }
}

async function escribirStorage(clave: string, valor: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(clave, valor);
      }
      return;
    }
    await SecureStore.setItemAsync(clave, valor);
  } catch {
    // Se ignora si el almacenamiento seguro falla temporalmente
  }
}

async function eliminarStorage(clave: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(clave);
      }
      return;
    }
    await SecureStore.deleteItemAsync(clave);
  } catch {
    // Se ignora si el almacenamiento seguro falla temporalmente
  }
}

export const chatbotSessionStorage = {
  /**
   * Obtiene el `session_id` guardado localmente o genera un nuevo UUID v4
   * si es la primera vez que el usuario abre la app o el chat.
   */
  async obtenerOCrearSessionId(): Promise<string> {
    const existente = await leerStorage(CHATBOT_SESSION_KEY);
    if (existente) return existente;

    const nuevoId = generarUuid();
    await escribirStorage(CHATBOT_SESSION_KEY, nuevoId);
    return nuevoId;
  },

  /**
   * Elimina el `session_id` almacenado para forzar la rotación de la sesión del chatbot.
   */
  async limpiarSessionId(): Promise<void> {
    await eliminarStorage(CHATBOT_SESSION_KEY);
  },
};

