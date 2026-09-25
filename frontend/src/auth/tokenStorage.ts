import * as SecureStore from 'expo-secure-store';

// Los tokens solo se guardan en SecureStore, nunca en AsyncStorage (RNF-02).
const ACCESS = 'fw.accessToken';
const REFRESH = 'fw.refreshToken';

export const tokenStorage = {
  getAccess: () => SecureStore.getItemAsync(ACCESS),
  getRefresh: () => SecureStore.getItemAsync(REFRESH),

  async set(accessToken: string, refreshToken: string) {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS, accessToken),
      SecureStore.setItemAsync(REFRESH, refreshToken),
    ]);
  },

  async clear() {
    await Promise.all([SecureStore.deleteItemAsync(ACCESS), SecureStore.deleteItemAsync(REFRESH)]);
  },
};
