import {useEffect} from 'react';
import {StyleSheet, View} from 'react-native';
import {RootNavigator} from '../navigation/RootNavigator';
import {VantaLayer} from '../../components/ui/VantaLayer';
import {initLocalDownloads} from '../../downloads/localDownloads';
import {useAppActive} from '../../hooks/useAppActive';
import {
  pollNotificationsNow,
  startNotificationPolling,
  stopNotificationPolling,
} from '../../notifications/notifications';
import {useAuthStore} from '../../store/auth';
import {useSettingsStore} from '../../store/settings';
import {useTheme} from '../../theme';
import {QueryProvider} from './QueryProvider';

function RootShell() {
  const theme = useTheme();
  const token = useAuthStore(state => state.token);
  const offline = useAuthStore(state => state.offline);
  const baseUrl = useSettingsStore(state => state.baseUrl);
  const appActive = useAppActive();

  useEffect(() => {
    void initLocalDownloads();
  }, []);

  // POST polling is the subscription: no socket to keep alive in background.
  useEffect(() => {
    if (token && !offline) {
      startNotificationPolling(token, baseUrl);
    } else {
      stopNotificationPolling();
    }
    return () => stopNotificationPolling();
  }, [token, offline, baseUrl]);

  useEffect(() => {
    if (appActive && token && !offline) {
      void pollNotificationsNow();
    }
  }, [appActive, token, offline, baseUrl]);

  /**
   * Vanta is REALLY HEAVY, so we need to be sure to disable it when the theme is not dark
   * Or the app is not active, or we are not in the login home (!token)
   * This will make so that, for less then 1 second when you go from home to login
   * the background is not using vanta
   * But it's a cost i accept; because vanta consumes a lot of energy
   */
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
