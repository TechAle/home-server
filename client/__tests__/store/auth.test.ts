import {useAuthStore} from '@/store/auth';

afterEach(() => {
  useAuthStore.getState().clearSession();
});

test('startOffline clears the server session and enters offline mode', () => {
  useAuthStore.getState().setSession({token: 'token-1', username: 'ale'});

  useAuthStore.getState().startOffline();

  const state = useAuthStore.getState();
  expect(state.offline).toBe(true);
  expect(state.token).toBeNull();
  expect(state.username).toBeNull();
});

test('a real session leaves offline mode', () => {
  useAuthStore.getState().startOffline();

  useAuthStore.getState().setSession({token: 'token-1', username: 'ale'});

  const state = useAuthStore.getState();
  expect(state.offline).toBe(false);
  expect(state.token).toBe('token-1');
  expect(state.username).toBe('ale');
});

test('clearSession returns to the login screen', () => {
  useAuthStore.getState().startOffline();

  useAuthStore.getState().clearSession();

  const state = useAuthStore.getState();
  expect(state.offline).toBe(false);
  expect(state.token).toBeNull();
  expect(state.username).toBeNull();
});
