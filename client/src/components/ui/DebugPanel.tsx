import {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {runAiringCheck, sendTestNotification} from '../../api/notifications';
import {useLocalDownloads} from '../../downloads/localDownloads';
import {useWindowSize} from '../../hooks/useWindowSize';
import {
  connectNotifications,
  disconnectNotifications,
  useNotifications,
  type NotificationStatus,
} from '../../notifications/notifications';
import {useAuthStore} from '../../store/auth';
import {useSettingsStore} from '../../store/settings';
import {cursorPointer, useTheme} from '../../theme';
import {errorMessage} from '../../lib/errors';

const STATUS_LABEL: Record<NotificationStatus, string> = {
  idle: 'non iscritto',
  connecting: 'connessione…',
  connected: 'iscritto',
  disconnected: 'disconnesso',
  error: 'errore',
};

function mask(value: string | null): string {
  if (!value) return '—';
  if (value.length <= 10) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function Row({label, value}: {label: string; value: string}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, {color: theme.colors.muted}]}>{label}</Text>
      <Text
        numberOfLines={1}
        style={[styles.rowValue, {color: theme.colors.ink}]}>
        {value}
      </Text>
    </View>
  );
}

function Action({
  label,
  onPress,
  disabled,
  tone = 'accent',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'accent' | 'danger';
}) {
  const theme = useTheme();
  const color = tone === 'danger' ? theme.colors.danger : theme.colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        disabled ? undefined : cursorPointer,
        {
          borderColor: color,
          opacity: disabled ? 0.45 : 1,
        },
      ]}>
      <Text pointerEvents="none" style={[styles.actionText, {color}]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DebugPanel() {
  const theme = useTheme();
  const {width} = useWindowSize();
  const [open, setOpen] = useState(width >= 900);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const status = useNotifications(state => state.status);
  const items = useNotifications(state => state.items);
  const clear = useNotifications(state => state.clear);
  const token = useAuthStore(state => state.token);
  const username = useAuthStore(state => state.username);
  const offline = useAuthStore(state => state.offline);
  const baseUrl = useSettingsStore(state => state.baseUrl);
  const serverMode = useSettingsStore(state => state.serverMode);
  const jobs = useLocalDownloads(state => state.jobs);

  const activeJobs = jobs.filter(
    job => job.status === 'downloading' || job.status === 'queued',
  ).length;
  const effectiveStatus: NotificationStatus = offline ? 'idle' : status;
  const statusColor =
    effectiveStatus === 'connected'
      ? theme.colors.ok
      : effectiveStatus === 'error'
        ? theme.colors.danger
        : effectiveStatus === 'connecting'
          ? theme.colors.warn
          : theme.colors.muted;

  const subscribe = () => {
    setFeedback('');
    if (!token || offline) {
      setFeedback('Serve una sessione online per iscriversi.');
      return;
    }
    connectNotifications(token, baseUrl);
  };

  const unsubscribe = () => {
    disconnectNotifications();
    setFeedback('Iscrizione rimossa.');
  };

  const test = async () => {
    setBusy(true);
    setFeedback('');
    try {
      await sendTestNotification();
      setFeedback('Notifica di test inviata.');
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    setBusy(true);
    setFeedback('');
    try {
      const result = await runAiringCheck();
      setFeedback(
        result.notified === 0
          ? 'Nessun nuovo episodio.'
          : `${result.notified} nuova/e notifica/e inviata/e.`,
      );
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <View
        style={[
          styles.rail,
          {
            backgroundColor: theme.colors.card,
            borderLeftColor: theme.colors.line,
          },
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Apri pannello debug"
          onPress={() => setOpen(true)}
          style={[styles.railButton, cursorPointer]}>
          <Text style={[styles.railText, {color: theme.colors.accent}]}>
            {'D\nB\nG'}
          </Text>
          <View
            style={[styles.railDot, {backgroundColor: statusColor}]}
          />
        </Pressable>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.panel,
        {
          width: width < 900 ? 250 : 330,
          backgroundColor: theme.colors.card,
          borderLeftColor: theme.colors.line,
        },
      ]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={[styles.dot, {backgroundColor: statusColor}]} />
          <Text style={[styles.title, {color: theme.colors.ink}]}>Debug</Text>
          <Text style={[styles.status, {color: statusColor}]}>
            {offline ? 'offline' : STATUS_LABEL[status]}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi pannello debug"
          onPress={() => setOpen(false)}
          style={cursorPointer}>
          <Text style={[styles.close, {color: theme.colors.muted}]}>›</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator>
        <View style={styles.section}>
          <Row label="Server" value={baseUrl.replace(/^https?:\/\//, '')} />
          <Row label="Modalità" value={serverMode === 'remote' ? 'remoto' : 'locale'} />
          <Row label="Utente" value={offline ? 'offline' : username ?? '—'} />
          <Row label="Token" value={mask(token)} />
          <Row label="WebSocket" value={STATUS_LABEL[status]} />
          <Row
            label="Download"
            value={activeJobs > 0 ? `${activeJobs} attivi` : 'nessuno attivo'}
          />
        </View>

        <View style={styles.actions}>
          <Action
            label={status === 'connected' ? 'Iscritto' : 'Iscriviti'}
            onPress={subscribe}
            disabled={busy || !token || offline || status === 'connected'}
          />
          <Action
            label="Riconnetti"
            onPress={subscribe}
            disabled={busy || !token || offline}
          />
          <Action
            label="Disconnetti"
            onPress={unsubscribe}
            disabled={busy || status === 'idle'}
            tone="danger"
          />
          <Action
            label="Notifica test"
            onPress={test}
            disabled={busy || !token || offline}
          />
          <Action
            label="Controlla ora"
            onPress={check}
            disabled={busy || !token || offline}
          />
          <Action
            label="Pulisci log"
            onPress={() => {
              clear();
              setFeedback('');
            }}
            disabled={items.length === 0}
            tone="danger"
          />
        </View>

        {feedback ? (
          <Text style={[styles.feedback, {color: theme.colors.muted}]}>
            {feedback}
          </Text>
        ) : null}

        <Text style={[styles.sectionTitle, {color: theme.colors.muted}]}>
          Notifiche ({items.length})
        </Text>
        {items.length === 0 ? (
          <Text style={[styles.empty, {color: theme.colors.muted}]}>
            Nessuna notifica ricevuta.
          </Text>
        ) : (
          items.slice(0, 25).map(item => (
            <View
              key={item.id}
              style={[styles.notification, {borderColor: theme.colors.line}]}>
              <View style={styles.notificationHead}>
                <Text
                  numberOfLines={1}
                  style={[styles.notificationTitle, {color: theme.colors.ink}]}>
                  {item.title}
                </Text>
                <Text style={[styles.notificationTime, {color: theme.colors.muted}]}>
                  {new Date(item.createdAt).toLocaleTimeString('it-IT', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>
              <Text
                style={[styles.notificationBody, {color: theme.colors.ink2}]}>
                {item.body}
              </Text>
              <Text style={[styles.notificationType, {color: theme.colors.muted}]}>
                {item.type}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderLeftWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  rail: {
    width: 36,
    borderLeftWidth: 1,
    alignItems: 'center',
    paddingTop: 10,
  },
  railButton: {alignItems: 'center', gap: 6},
  railText: {fontSize: 10, fontWeight: '800', lineHeight: 13, letterSpacing: 1},
  railDot: {width: 7, height: 7, borderRadius: 4},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  titleRow: {flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1},
  dot: {width: 8, height: 8, borderRadius: 4},
  title: {fontSize: 14, fontWeight: '800'},
  status: {fontSize: 10.5, fontWeight: '600'},
  close: {fontSize: 20, fontWeight: '700'},
  scroll: {flex: 1},
  content: {gap: 10, paddingBottom: 18},
  section: {gap: 4},
  row: {flexDirection: 'row', alignItems: 'center', gap: 8},
  rowLabel: {fontSize: 10.5, width: 66, textTransform: 'uppercase', letterSpacing: 0.6},
  rowValue: {fontSize: 11.5, flex: 1},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  action: {
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  actionText: {fontSize: 10.5, fontWeight: '700'},
  feedback: {fontSize: 11, lineHeight: 15},
  sectionTitle: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  empty: {fontSize: 11.5},
  notification: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    gap: 2,
  },
  notificationHead: {flexDirection: 'row', gap: 6, alignItems: 'baseline'},
  notificationTitle: {fontSize: 11.5, fontWeight: '700', flex: 1},
  notificationTime: {fontSize: 10},
  notificationBody: {fontSize: 11.5, lineHeight: 15},
  notificationType: {fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.6},
});
