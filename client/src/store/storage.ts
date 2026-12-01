import AsyncStorage from '@react-native-async-storage/async-storage';
import {createJSONStorage, type PersistStorage} from 'zustand/middleware';

/**
 * AsyncStorage-backed JSON storage used by every persisted Zustand store.
 * Keeping the platform storage in one place makes it obvious what survives
 * an app restart.
 */
export function asyncJsonStorage<S>(): PersistStorage<S> {
  const storage = createJSONStorage<S>(() => AsyncStorage);
  if (!storage) {
    throw new Error('AsyncStorage is not available on this platform.');
  }
  return storage;
}
