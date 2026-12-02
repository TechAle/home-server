import {create} from 'zustand';
import {persist} from 'zustand/middleware';
import {asyncJsonStorage} from './storage';
import {defaultBaseUrl, REMOTE_BASE_URL} from '../lib/platform';
import type {ServerMode, ThemeMode} from '../types/settings';

interface SettingsState {
  baseUrl: string;
  /** Which server the auth screens point at. */
  serverMode: ServerMode;
  theme: ThemeMode;
  /** How often the dashboard refreshes the Raspberry metrics. */
  pollingInterval: number;
  /** Player preferences, persisted across restarts. */
  autoSkipIntro: boolean;
  autoSkipOutro: boolean;
  autoNextEpisode: boolean;
  setBaseUrl: (baseUrl: string) => void;
  setServerMode: (mode: ServerMode) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  toggleAutoSkipIntro: () => void;
  toggleAutoSkipOutro: () => void;
  toggleAutoNextEpisode: () => void;
}

export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!trimmed) {return defaultBaseUrl();}
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    set => ({
      baseUrl: defaultBaseUrl(),
      serverMode: 'local',
      theme: 'light',
      pollingInterval: 5000,
      autoSkipIntro: false,
      autoSkipOutro: false,
      autoNextEpisode: false,
      setBaseUrl: baseUrl => set({baseUrl: normalizeBaseUrl(baseUrl)}),
      setServerMode: mode =>
        set({
          serverMode: mode,
          baseUrl:
            mode === 'remote' ? REMOTE_BASE_URL : defaultBaseUrl(),
        }),
      setTheme: theme => set({theme}),
      toggleTheme: () =>
        set(state => ({theme: state.theme === 'light' ? 'dark' : 'light'})),
      toggleAutoSkipIntro: () =>
        set(state => ({autoSkipIntro: !state.autoSkipIntro})),
      toggleAutoSkipOutro: () =>
        set(state => ({autoSkipOutro: !state.autoSkipOutro})),
      toggleAutoNextEpisode: () =>
        set(state => ({autoNextEpisode: !state.autoNextEpisode})),
    }),
    {
      name: 'home-server:settings',
      version: 1,
      storage: asyncJsonStorage(),
      // Settings saved before serverMode existed: infer it from the URL.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>;
        const baseUrl =
          typeof saved.baseUrl === 'string' ? saved.baseUrl : current.baseUrl;
        const savedMode = saved.serverMode;
        return {
          ...current,
          ...saved,
          serverMode:
            savedMode === 'local' || savedMode === 'remote'
              ? savedMode
              : baseUrl.includes('duckdns.org')
                ? 'remote'
                : 'local',
        };
      },
    },
  ),
);
