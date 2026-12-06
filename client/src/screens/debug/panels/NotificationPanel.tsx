import {useEffect, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {Panel} from '../../../components/ui/Panel';
import {errorMessage} from '../../../lib/errors';
import {
  useNotificationStatus,
  useRunAiringCheck,
  useSendTestNotification,
  useUpdateNotificationConfig,
} from '../../../queries/notifications';
import {useAuthStore} from '../../../store/auth';
import {
  DebugAction,
  DebugField,
  DebugNotice,
  DebugPill,
} from '../parts';

export function NotificationPanel({style}: {style?: StyleProp<ViewStyle>}) {
  const statusQuery = useNotificationStatus();
  const status = statusQuery.data;
  const updateConfig = useUpdateNotificationConfig();
  const testNotification = useSendTestNotification();
  const airingCheck = useRunAiringCheck();
  const token = useAuthStore(state => state.token);
  const offline = useAuthStore(state => state.offline);
  const [topicDraft, setTopicDraft] = useState('');
  const [topicDirty, setTopicDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!topicDirty && status?.topic) {
      setTopicDraft(status.topic);
    }
  }, [status?.topic, topicDirty]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setFeedback('');
    try {
      await task();
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setBusy(false);
      await statusQuery.refetch().catch(() => {});
    }
  };

  const saveTopic = () =>
    run(async () => {
      await updateConfig.mutateAsync({topic: topicDraft});
      setTopicDirty(false);
      setFeedback('Topic aggiornato sul server.');
    });

  const test = () =>
    run(async () => {
      await testNotification.mutateAsync();
      setFeedback('Notifica pubblicata su ntfy.');
    });

  const check = () =>
    run(async () => {
      const result = await airingCheck.mutateAsync();
      setFeedback(
        result.notified === 0
          ? 'Nessun nuovo episodio.'
          : `${result.notified} nuova/e notifica/e pubblicata/e.`,
      );
    });

  const configured = Boolean(status?.configured);

  return (
    <Panel
      eyebrow="Notifiche"
      title="ntfy"
      status={
        <DebugPill
          online={!offline && configured}
          label={
            offline
              ? 'offline'
              : configured
                ? 'configurato'
                : 'non configurato'
          }
        />
      }
      style={style}>
      <DebugField
        label="Topic"
        value={topicDraft}
        onChangeText={value => {
          setTopicDraft(value);
          setTopicDirty(true);
        }}
        placeholder="home-server-..."
      />
      <View style={styles.actions}>
        <DebugAction
          label="Salva topic"
          onPress={saveTopic}
          disabled={busy || !topicDirty}
        />
        <DebugAction
          label="Invia test"
          onPress={test}
          disabled={busy || !token || offline}
        />
        <DebugAction
          label="Controlla episodi"
          onPress={check}
          disabled={busy || !token || offline}
        />
      </View>
      {status?.lastError ? (
        <DebugNotice tone="danger">{status.lastError}</DebugNotice>
      ) : null}
      {!configured ? (
        <DebugNotice>Imposta un topic per attivare ntfy.</DebugNotice>
      ) : null}
      {feedback ? <DebugNotice>{feedback}</DebugNotice> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6},
});
