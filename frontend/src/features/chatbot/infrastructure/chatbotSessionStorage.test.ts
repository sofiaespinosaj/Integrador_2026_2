import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  CHATBOT_SESSION_KEY,
  chatbotSessionStorage,
  generarUuid,
} from './chatbotSessionStorage';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

vi.mock('expo-crypto', () => ({
  randomUUID: vi.fn(),
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

describe('HU38: chatbotSessionStorage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (Platform as { OS: string }).OS = 'android';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    (Platform as { OS: string }).OS = 'android';
  });

  it('retorna el session_id existente en SecureStore sin generar uno nuevo', async () => {
    vi.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('sess-existente-123');

    const resultado = await chatbotSessionStorage.obtenerOCrearSessionId();

    expect(resultado).toBe('sess-existente-123');
    expect(SecureStore.getItemAsync).toHaveBeenCalledWith(CHATBOT_SESSION_KEY);
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('genera y persiste un nuevo UUID v4 cuando no existe session_id previo', async () => {
    vi.mocked(SecureStore.getItemAsync).mockResolvedValueOnce(null);
    vi.mocked(Crypto.randomUUID).mockReturnValueOnce(
      '4b6e8284-55cf-4df5-8c76-353d2dcf3519',
    );
    vi.mocked(SecureStore.setItemAsync).mockResolvedValueOnce();

    const resultado = await chatbotSessionStorage.obtenerOCrearSessionId();

    expect(resultado).toBe('4b6e8284-55cf-4df5-8c76-353d2dcf3519');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      CHATBOT_SESSION_KEY,
      '4b6e8284-55cf-4df5-8c76-353d2dcf3519',
    );
  });

  it('continúa operando en memoria si SecureStore falla al leer o escribir', async () => {
    vi.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('Keystore error'));
    vi.mocked(Crypto.randomUUID).mockReturnValueOnce(
      '11111111-2222-4333-8444-555555555555',
    );
    vi.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('Write error'));

    const resultado = await chatbotSessionStorage.obtenerOCrearSessionId();

    expect(resultado).toBe('11111111-2222-4333-8444-555555555555');
  });

  it('en Platform.OS === "web" lee el session_id existente desde window.localStorage', async () => {
    (Platform as { OS: string }).OS = 'web';
    const getItem = vi.fn().mockReturnValue('sess-web-existente');
    const setItem = vi.fn();
    vi.stubGlobal('window', { localStorage: { getItem, setItem } });

    const resultado = await chatbotSessionStorage.obtenerOCrearSessionId();

    expect(resultado).toBe('sess-web-existente');
    expect(getItem).toHaveBeenCalledWith(CHATBOT_SESSION_KEY);
    expect(setItem).not.toHaveBeenCalled();
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  });

  it('en Platform.OS === "web" genera y guarda en window.localStorage cuando no hay session_id previo', async () => {
    (Platform as { OS: string }).OS = 'web';
    const getItem = vi.fn().mockReturnValue(null);
    const setItem = vi.fn();
    vi.stubGlobal('window', { localStorage: { getItem, setItem } });
    vi.mocked(Crypto.randomUUID).mockReturnValueOnce(
      '99999999-8888-4777-8666-555555555555',
    );

    const resultado = await chatbotSessionStorage.obtenerOCrearSessionId();

    expect(resultado).toBe('99999999-8888-4777-8666-555555555555');
    expect(getItem).toHaveBeenCalledWith(CHATBOT_SESSION_KEY);
    expect(setItem).toHaveBeenCalledWith(
      CHATBOT_SESSION_KEY,
      '99999999-8888-4777-8666-555555555555',
    );
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('en Platform.OS === "web" continúa operando en memoria si window.localStorage lanza excepción (modo incógnito/bloqueado)', async () => {
    (Platform as { OS: string }).OS = 'web';
    const getItem = vi.fn().mockImplementation(() => {
      throw new Error('SecurityError: localStorage disabled');
    });
    const setItem = vi.fn().mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.stubGlobal('window', { localStorage: { getItem, setItem } });
    vi.mocked(Crypto.randomUUID).mockReturnValueOnce(
      'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    );

    const resultado = await chatbotSessionStorage.obtenerOCrearSessionId();

    expect(resultado).toBe('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  });

  it('limpiarSessionId elimina la clave tanto en SecureStore (nativo) como en localStorage (web)', async () => {
    await chatbotSessionStorage.limpiarSessionId();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(CHATBOT_SESSION_KEY);

    (Platform as { OS: string }).OS = 'web';
    const removeItem = vi.fn();
    vi.stubGlobal('window', { localStorage: { removeItem } });

    await chatbotSessionStorage.limpiarSessionId();
    expect(removeItem).toHaveBeenCalledWith(CHATBOT_SESSION_KEY);
  });

  it('generarUuid usa fallback RFC4122 v4 si Crypto.randomUUID no está disponible', () => {
    const original = Crypto.randomUUID;
    Object.defineProperty(Crypto, 'randomUUID', { value: undefined, configurable: true });

    try {
      const uuid = generarUuid();
      expect(uuid).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    } finally {
      Object.defineProperty(Crypto, 'randomUUID', { value: original, configurable: true });
    }
  });
});
