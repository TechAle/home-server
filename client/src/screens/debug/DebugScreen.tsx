import {useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {
  runAiringCheck,
  sendTestNotification,
} from '../../api/notifications';
import {Card} from '../../components/ui/Card';
import {PageHead} from '../../components/ui/PageHead';
import {useLocalDownloads} from '../../downloads/localDownloads';
import {errorMessage} from '../../lib/errors';
import {
  pollNotificationsNow,
  startNotificationPolling,
  useNotifications,
  type NotificationStatus,
} from '../../notifications/notifications';
import {useAuthStore} from '../../store/auth';
import {useSettingsStore} from '../../store/settings';
import {cursorPointer, useTheme} from '../../theme';

const STATUS_LABEL: Record<NotificationStatus, string> = {
  idle: 'non attivo',
  polling: 'polling attivo',
  error: 'errore',
};

function mask(value: string | null): string {
  if (!value) return '—';
  if (value.length <= 10) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function time(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function Row({label, value}: {label: string; value: string}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, {color: theme.colors.muted}]}>{label}</Text>
      <Text style={[styles.rowValue, {color: theme.colors.ink}]}>{value}</Text>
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
        {borderColor: color, opacity: disabled ? 0.45 : 1},
      ]}>
      <Text pointerEvents="none" style={[styles.actionText, {color}]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DebugScreen() {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const status = useNotifications(state => state.status);
  const items = useNotifications(state => state.items);
  const lastSeen = useNotifications(state => state.lastSeen);
  const lastPollAt = useNotifications(state => state.lastPollAt);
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
    effectiveStatus === 'polling'
      ? theme.colors.ok
      : effectiveStatus === 'error'
        ? theme.colors.danger
        : theme.colors.muted;

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setFeedback('');
    try {
      await task();
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const refresh = () =>
    run(async () => {
      if (token && !offline) {
        startNotificationPolling(token, baseUrl);
        await pollNotificationsNow();
      }
      setFeedback('Polling eseguito.');
    });

  const test = () =>
    run(async () => {
      await sendTestNotification();
      setFeedback('Notifica di test inviata.');
    });

  const check = () =>
    run(async () => {
      const result = await runAiringCheck();
      setFeedback(
        result.notified === 0
          ? 'Nessun nuovo episodio.'
          : `${result.notified} nuova/e notifica/e inviata/e.`,
      );
    });

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.content}>
        <PageHead
          eyebrow="Servizio"
          title="Debug"
          subtitle="Notifiche · polling · diagnostica"
          status={{
            online: effectiveStatus === 'polling',
            updatedAt: lastPollAt ? Date.parse(lastPollAt) : undefined,
          }}
        />

        <View style={styles.grid}>
          <Card style={styles.card}>
            <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
              Stato
            </Text>
            <View style={[styles.statusRow]}>
              <View style={[styles.dot, {backgroundColor: statusColor}]} />
              <Text style={[styles.statusText, {color: statusColor}]}>
                {offline ? 'offline' : STATUS_LABEL[status]}
              </Text>
            </View>
            <Row label="Server" value={baseUrl.replace(/^https?:\/\//, '')} />
            <Row
              label="Modalità"
              value={serverMode === 'remote' ? 'remoto' : 'locale'}
            />
            <Row label="Utente" value={offline ? 'offline' : username ?? '—'} />
            <Row label="Token" value={mask(token)} />
            <Row label="Ultimo poll" value={time(lastPollAt)} />
            <Row label="Ultimo evento" value={time(lastSeen)} />
            <Row label="Download" value={`${activeJobs} attivi`} />
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
              Azioni
            </Text>
            <View style={styles.actions}>
              <Action
                label="Aggiorna ora"
                onPress={refresh}
                disabled={busy || !token || offline}
              />
              <Action
                label="Notifica test"
                onPress={test}
                disabled={busy || !token || offline}
              />
              <Action
                label="Controlla episodi"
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
            <Text style={[styles.hint, {color: theme.colors.muted}]}>
              Il client interroga il server ogni 30 secondi con una POST. In
              background i timer possono fermarsi: al ritorno in primo piano
              esegue subito un poll.
            </Text>
            {feedback ? (
              <Text style={[styles.feedback, {color: theme.colors.muted}]}>
                {feedback}
              </Text>
            ) : null}
          </Card>
        </View>

        <Card style={styles.card}>
          <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
            Notifiche ({items.length})
          </Text>
          {items.length === 0 ? (
            <Text style={[styles.empty, {color: theme.colors.muted}]}>
              Nessuna notifica ricevuta.
            </Text>
          ) : (
            <View style={styles.list}>
              {items.slice(0, 50).map(item => (
                <View
                  key={item.id}
                  style={[styles.notification, {borderColor: theme.colors.line}]}>
                  <View style={styles.notificationHead}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.notificationTitle,
                        {color: theme.colors.ink},
                      ]}>
                      {item.title}
                    </Text>
                    <Text
                      style={[
                        styles.notificationTime,
                        {color: theme.colors.muted},
                      ]}>
                      {time(item.createdAt)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.notificationBody,
                      {color: theme.colors.ink2},
                    ]}>
                    {item.body}
                  </Text>
                  <Text
                    style={[
                      styles.notificationType,
                      {color: theme.colors.muted},
                    ]}>
                    {item.type}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {paddingBottom: 48},
  content: {
    width: '100%',
    maxWidth: 1100,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 24,
    gap: 14,
  },
  grid: {flexDirection: 'row', flexWrap: 'wrap', gap: 14},
  card: {flexGrow: 1, flexBasis: 300, gap: 6},
  cardTitle: {fontSize: 14, fontWeight: '800', marginBottom: 4},
  statusRow: {flexDirection: 'row', alignItems: 'center', gap: 7},
  dot: {width: 8, height: 8, borderRadius: 4},
  statusText: {fontSize: 12, fontWeight: '700'},
  row: {flexDirection: 'row', gap: 8, alignItems: 'baseline'},
  rowLabel: {
    width: 96,
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  rowValue: {flex: 1, fontSize: 12.5},
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6},
  action: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: {fontSize: 11.5, fontWeight: '700'},
  hint: {fontSize: 11.5, lineHeight: 16},
  feedback: {fontSize: 12, fontWeight: '600'},
  empty: {fontSize: 12.5},
  list: {gap: 8},
  notification: {borderWidth: 1, borderRadius: 9, padding: 10, gap: 3},
  notificationHead: {flexDirection: 'row', gap: 8, alignItems: 'baseline'},
  notificationTitle: {fontSize: 12.5, fontWeight: '700', flex: 1},
  notificationTime: {fontSize: 10.5},
  notificationBody: {fontSize: 12, lineHeight: 16},
  notificationType: {
    fontSize: 9,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
});
