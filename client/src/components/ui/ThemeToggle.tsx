import {StyleSheet, Text} from 'react-native';
import {useSettingsStore} from '../../store/settings';
import {cursorPointer, useTheme} from '../../theme';
import {PressableScale} from './PressableScale';

interface ThemeToggleProps {
  /** Overrides the app-wide theme switch (used by the login day/night view). */
  onToggle?: () => void;
}

export function ThemeToggle({onToggle}: ThemeToggleProps) {
  const theme = useTheme();
  const toggleTheme = useSettingsStore(state => state.toggleTheme);
  const next = theme.mode === 'light' ? 'scuro' : 'chiaro';

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Attiva tema ${next}`}
      onPress={onToggle ?? toggleTheme}
      style={[
        styles.button,
        cursorPointer,
        {
          backgroundColor: theme.colors.card,
          borderColor: theme.colors.borderStrong,
        },
      ]}>
      <Text pointerEvents="none" style={[styles.icon, {color: theme.colors.ink2}]}>
        {theme.mode === 'light' ? '☀' : '☾'}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 38,
    height: 38,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {fontSize: 15},
});
