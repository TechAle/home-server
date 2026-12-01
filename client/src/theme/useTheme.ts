import {useSettingsStore} from '../store/settings';
import type {Theme} from '../types/theme';
import {themes} from './themes';

/**
 * Active theme, read directly from the persisted settings store.
 *
 * The store is the single source of truth; consumers do not need a provider.
 * A subtree that needs a different theme would have to use a local provider
 * again, which the app does not need today.
 */
export function useTheme(): Theme {
  const mode = useSettingsStore(state => state.theme);
  return themes[mode];
}
