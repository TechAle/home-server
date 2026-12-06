import {useEffect} from 'react';
import {StyleSheet, View} from 'react-native';
import {RootNavigator} from '../navigation/RootNavigator';
import {VantaLayer} from '../../components/ui/VantaLayer';
import {initLocalDownloads} from '../../downloads';
import {useAppActive} from '../../hooks/useAppActive';
import {useAuthStore} from '../../store/auth';
import {useTheme} from '../../theme';
import {QueryProvider} from './QueryProvider';

function RootShell() {
  const theme = useTheme();
  const token = useAuthStore(state => state.token);
  const appActive = useAppActive();

  useEffect(() => {
    void initLocalDownloads();
  }, []);

  // Vanta is expensive: only run it on the dark login screen while active.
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
      <RootShell />
    </QueryProvider>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
});
