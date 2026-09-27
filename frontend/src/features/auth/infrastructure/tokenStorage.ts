import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Los tokens solo se guardan en SecureStore, nunca en AsyncStorage (RNF-02).
// En la versión web (para desarrollo), SecureStore no está disponible, usamos localStorage.
const ACCESS = 'fw.accessToken';
const REFRESH = 'fw.refreshToken';

export const tokenStorage = {
  getAccess: async () => {
    if (Platform.OS === 'web') {
      return typeof window !== 'undefined' ? window.localStorage.getItem(ACCESS) : null;
    }
    return SecureStore.getItemAsync(ACCESS);
  },
  getRefresh: async () => {
    if (Platform.OS === 'web') {
      return typeof window !== 'undefined' ? window.localStorage.getItem(REFRESH) : null;
    }
    return SecureStore.getItemAsync(REFRESH);
  },

  async set(accessToken: string, refreshToken: string) {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(ACCESS, accessToken);
        window.localStorage.setItem(REFRESH, refreshToken);
      }
      return;
    }
    await Promise.all([
      SecureStore.setItemAsync(ACCESS, accessToken),
      SecureStore.setItemAsync(REFRESH, refreshToken),
    ]);
  },

  async clear() {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(ACCESS);
        window.localStorage.removeItem(REFRESH);
      }
      return;
    }
    await Promise.all([SecureStore.deleteItemAsync(ACCESS), SecureStore.deleteItemAsync(REFRESH)]);
  },
};
