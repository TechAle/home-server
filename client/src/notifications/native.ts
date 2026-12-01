import {NativeModules, PermissionsAndroid, Platform} from 'react-native';

interface LocalNotificationsModule {
  show?: (title: string, body: string) => void;
}

const native = NativeModules.LocalNotifications as
  | LocalNotificationsModule
  | undefined;

let asked = false;

async function ensureAndroidPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return true;
  if (asked) {
    return PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    ).catch(() => false);
  }
  asked = true;
  try {
    if (
      await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      )
    ) {
      return true;
    }
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

/** Show an OS notification (macOS Notification Center, Android notification). */
export async function showNativeNotification(
  title: string,
  body: string,
): Promise<void> {
  if (!native?.show) return;
  if (Platform.OS === 'android' && !(await ensureAndroidPermission())) return;
  try {
    native.show(title, body);
  } catch {
    // The app can still be used without notification permission.
  }
}
