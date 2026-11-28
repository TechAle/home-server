import {StyleSheet, View} from 'react-native';
import {RootNavigator} from '../navigation/RootNavigator';
import {VantaLayer} from '../../components/ui/VantaLayer';
import {useAppActive} from '../../hooks/useAppActive';
import {useAuthStore} from '../../store/auth';
import {useTheme} from '../../theme';
import {QueryProvider} from './QueryProvider';
import {ThemeProvider} from './ThemeProvider';

/**
 * A solid background behind the whole tree. Vanta owns the dark login
 * background only: it is unmounted in the light theme, on the authenticated
 * screens (where it is covered anyway) and whenever the app is not active,
 * because its WebGL WebView keeps rendering even when the window is hidden.
 */
function RootShell() {
  const theme = useTheme();
  const token = useAuthStore(state => state.token);
  const appActive = useAppActive();

  const vantaVisible = theme.mode === 'dark' && appActive && !token;

  return (
    <View style={[styles.root, {backgroundColor: theme.colors.skyTop}]}>
      <VantaLayer visible={vantaVisible} />
      <RootNavigator />
    </View>
  );
}

export function AppProviders() {
  return (
    <QueryProvider>
      <ThemeProvider>
        <RootShell />
      </ThemeProvider>
    </QueryProvider>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
});
