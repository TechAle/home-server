import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';

interface AuthState {
  /** The API key returned by the server after login. */
  token: string | null;
  username: string | null;
  /** No server session: only device-local data (downloads) is available. */
  offline: boolean;
  setSession: (session: {token: string; username: string}) => void;
  startOffline: () => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    set => ({
      token: null,
      username: null,
      offline: false,
      setSession: ({token, username}) =>
        set({token, username, offline: false}),
      startOffline: () => set({token: null, username: null, offline: true}),
      clearSession: () => set({token: null, username: null, offline: false}),
    }),
    {
      name: 'home-server:auth',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (_state, error) => {
        if (error) {
          console.warn(
            '[auth] could not read the stored session; is AsyncStorage linked?',
            error,
          );
        }
      },
    },
  ),
);
