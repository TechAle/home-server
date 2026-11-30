import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';

interface PlaybackState {
  /** Playback position in seconds, keyed by local download id. */
  positions: Record<string, number>;
  save: (id: string, seconds: number) => void;
  clear: (id: string) => void;
}

export const usePlaybackStore = create<PlaybackState>()(
  persist(
    set => ({
      positions: {},
      save: (id, seconds) =>
        set(state => ({
          positions: {...state.positions, [id]: Math.max(0, seconds)},
        })),
      clear: id =>
        set(state => {
          if (!(id in state.positions)) {
            return state;
          }
          const positions = {...state.positions};
          delete positions[id];
          return {positions};
        }),
    }),
    {
      name: 'home-server:playback',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({positions: state.positions}),
    },
  ),
);
