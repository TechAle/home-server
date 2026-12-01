import {useEffect, useRef, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {
  useNotifications,
  type AppNotification,
} from '../../notifications/notifications';
import {cursorPointer, useTheme} from '../../theme';

const VISIBLE_MS = 6_000;

/** In-app toast for the newest server notification. */
export function NotificationToast() {
  const theme = useTheme();
  const latest = useNotifications(state => state.items[0]);
  const hydrated = useNotifications(state => state.hydrated);
  const [toast, setToast] = useState<AppNotification | null>(null);
  const dismissed = useRef(new Set<string>());
  const seeded = useRef(false);

  useEffect(() => {
    if (!hydrated) return;
    if (!seeded.current) {
      // The persisted history is not a new notification.
      seeded.current = true;
      if (latest) dismissed.current.add(latest.id);
      return;
    }
    if (!latest || dismissed.current.has(latest.id)) return;

    setToast(latest);
    const timer = setTimeout(() => {
      dismissed.current.add(latest.id);
      setToast(null);
    }, VISIBLE_MS);

    return () => clearTimeout(timer);
  }, [hydrated, latest]);

  if (!toast) return null;

  const dismiss = () => {
    dismissed.current.add(toast.id);
    setToast(null);
  };

  return (
    <View pointerEvents="box-none" style={styles.layer}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chiudi notifica"
        onPress={dismiss}
        style={[
          styles.toast,
          cursorPointer,
          {
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.accent,
            shadowColor: theme.colors.accent,
          },
        ]}>
        <View style={[styles.dot, {backgroundColor: theme.colors.accent}]} />
        <View style={styles.texts}>
          <Text
            numberOfLines={1}
            style={[styles.title, {color: theme.colors.ink}]}>
            {toast.title}
          </Text>
          <Text
            numberOfLines={2}
            style={[styles.body, {color: theme.colors.ink2}]}>
            {toast.body}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 14,
    right: 14,
    zIndex: 80,
    maxWidth: 340,
  },
  toast: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: {width: 0, height: 8},
    elevation: 6,
  },
  dot: {width: 8, height: 8, borderRadius: 4, marginTop: 5},
  texts: {flexShrink: 1, gap: 2},
  title: {fontSize: 13, fontWeight: '800'},
  body: {fontSize: 12, lineHeight: 16},
});
