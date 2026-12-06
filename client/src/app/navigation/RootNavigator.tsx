/**
 * macOS does not support react-native-screens (React Navigation's native
 * stack), so navigation is a small custom router.
 */
import {useQueryClient} from '@tanstack/react-query';
import {useEffect, useState} from 'react';
import {View} from 'react-native';
import {Background} from '../../components/ui/Background';
import {ConnectionError} from '../../components/ui/ConnectionError';
import {Splash} from '../../components/ui/Splash';
import {useAuthHydrated} from '../../hooks/useAuthHydrated';
import {useMe} from '../../queries/auth';
import {LoginScreen} from '../../screens/login/LoginScreen';
import {RegisterScreen} from '../../screens/register/RegisterScreen';
import {useAuthStore} from '../../store/auth';
import {useSettingsStore} from '../../store/settings';
import {MainNavigator} from './MainNavigator';
import type {PublicRoute} from '../../types/navigation';

export function RootNavigator() {
  const hydrated = useAuthHydrated();
  const token = useAuthStore(state => state.token);
  const offline = useAuthStore(state => state.offline);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!token) {
      queryClient.clear();
    }
  }, [token, queryClient]);

  if (!hydrated) {
    return <Splash />;
  }

  if (!token && !offline) {
    return <PublicNavigator />;
  }
  // Offline: no server session, so skip /auth/me and open the shell directly.
  if (offline && !token) {
    return <MainNavigator />;
  }
  return <AuthenticatedApp />;
}

function PublicNavigator() {
  const [route, setRoute] = useState<PublicRoute>('login');
  const toggleTheme = useSettingsStore(state => state.toggleTheme);

  // The login uses the app theme: light in the home means a day login, dark
  // means the Vanta night. The toggle changes both at once.
  return (
    <View style={styles.root}>
      {/* Outside the route switch: switching login/register keeps Vanta alive. */}
      <Background variant="login" />

      {route === 'register' ? (
        <RegisterScreen
          onLogin={() => setRoute('login')}
          onToggleTheme={toggleTheme}
        />
      ) : (
        <LoginScreen
          onRegister={() => setRoute('register')}
          onToggleTheme={toggleTheme}
        />
      )}
    </View>
  );
}

function AuthenticatedApp() {
  const me = useMe();
  const clearSession = useAuthStore(state => state.clearSession);

  if (me.isPending) {
    return <Splash />;
  }

  if (me.isError) {
    return (
      <ConnectionError
        error={me.error}
        onRetry={() => {
          me.refetch();
        }}
        onLogout={clearSession}
      />
    );
  }

  return <MainNavigator />;
}

const styles = {
  root: {flex: 1},
} as const;
