import AsyncStorage from '@react-native-async-storage/async-storage';
import {create} from 'zustand';
import {createJSONStorage, persist} from 'zustand/middleware';
import type {LocalDownload, LocalDownloadsState} from '../types/downloads';

export const useLocalDownloads = create<LocalDownloadsState>()(
  persist(
    set => ({
      jobs: [],
      addJob: job =>
        set(state => {
          const index = state.jobs.findIndex(item => item.id === job.id);
          if (index < 0) {
            return {jobs: [...state.jobs, job]};
          }
          const jobs = [...state.jobs];
          jobs[index] = job;
          return {jobs};
        }),
      patchJob: (id, patch) =>
        set(state => ({
          jobs: state.jobs.map(job =>
            job.id === id ? {...job, ...patch} : job,
          ),
        })),
      removeJob: id =>
        set(state => ({jobs: state.jobs.filter(job => job.id !== id)})),
    }),
    {
      name: 'home-server:downloads',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({jobs: state.jobs}),
    },
  ),
);

export function patchJob(
  id: string,
  patch: Partial<LocalDownload>,
): void {
  useLocalDownloads.getState().patchJob(id, patch);
}
