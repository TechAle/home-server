import {useEffect, useRef, useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {Card} from '../../components/ui/Card';
import {PageHead} from '../../components/ui/PageHead';
import {
  useAniListStatus,
  useClearAniListToken,
  useStartAniListOAuth,
  useUpdateAniListToken,
} from '../../queries/anilist';
import {refreshAllSkipTimes} from '../../downloads';
import {queryKeys} from '../../queries/keys';
import {useLocalDownloads} from '../../store/downloads';
import {errorMessage} from '../../lib/errors';
import {
  useNotificationStatus,
  useRunAiringCheck,
  useSendTestNotification,
  useUpdateNotificationConfig,
} from '../../queries/notifications';
import {useAuthStore} from '../../store/auth';
import {useSettingsStore} from '../../store/settings';
import {cursorPointer, useTheme} from '../../theme';

function time(value: string | null | undefined): string {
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
      <Text selectable style={[styles.rowValue, {color: theme.colors.ink}]}>
        {value}
      </Text>
    </View>
  );
}

function Action({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        disabled ? undefined : cursorPointer,
        {borderColor: theme.colors.accent, opacity: disabled ? 0.45 : 1},
      ]}>
      <Text pointerEvents="none" style={[styles.actionText, {color: theme.colors.accent}]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function DebugScreen() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [topicDraft, setTopicDraft] = useState('');
  const [topicDirty, setTopicDirty] = useState(false);
  const [aniListDraft, setAniListDraft] = useState('');
  const [aniListFeedback, setAniListFeedback] = useState('');
  const [oauthPending, setOauthPending] = useState(false);
  const oauthBaseline = useRef<string | null>(null);

  const statusQuery = useNotificationStatus();
  const aniListStatus = useAniListStatus();
  const aniList = aniListStatus.data;
  const updateAniList = useUpdateAniListToken();
  const removeAniListToken = useClearAniListToken();
  const startOAuth = useStartAniListOAuth();
  const testNotification = useSendTestNotification();
  const airingCheck = useRunAiringCheck();
  const updateConfig = useUpdateNotificationConfig();
  const status = statusQuery.data;

  useEffect(() => {
    if (!topicDirty && status?.topic) {
      setTopicDraft(status.topic);
    }
  }, [status?.topic, topicDirty]);
  const token = useAuthStore(state => state.token);
  const username = useAuthStore(state => state.username);
  const offline = useAuthStore(state => state.offline);
  const baseUrl = useSettingsStore(state => state.baseUrl);
  const serverMode = useSettingsStore(state => state.serverMode);
  const autoSkipIntro = useSettingsStore(state => state.autoSkipIntro);
  const autoSkipOutro = useSettingsStore(state => state.autoSkipOutro);
  const autoNextEpisode = useSettingsStore(state => state.autoNextEpisode);
  const toggleAutoSkipIntro = useSettingsStore(
    state => state.toggleAutoSkipIntro,
  );
  const toggleAutoSkipOutro = useSettingsStore(
    state => state.toggleAutoSkipOutro,
  );
  const toggleAutoNextEpisode = useSettingsStore(
    state => state.toggleAutoNextEpisode,
  );
  const jobs = useLocalDownloads(state => state.jobs);

  const activeJobs = jobs.filter(
    job => job.status === 'downloading' || job.status === 'queued',
  ).length;
  const configured = Boolean(status?.configured);
  const statusColor = configured ? theme.colors.ok : theme.colors.muted;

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

  const runAniList = async (task: () => Promise<void>) => {
    setBusy(true);
    setAniListFeedback('');
    try {
      await task();
    } catch (error) {
      setAniListFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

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

  const refreshTimestamps = () =>
    run(async () => {
      const result = await refreshAllSkipTimes();
      setFeedback(
        result.done === 0
          ? 'Nessun download completato.'
          : `Timestamp: ${result.updated}/${result.done} aggiornati${
              result.errors ? `, ${result.errors} errori` : ''
            }${result.skipped ? `, ${result.skipped} senza MAL ID` : ''}.`,
      );
    });

  const saveTopic = () =>
    run(async () => {
      await updateConfig.mutateAsync({topic: topicDraft});
      setTopicDirty(false);
      setFeedback('Topic aggiornato sul server.');
    });

  const saveAniList = () =>
    runAniList(async () => {
      const result = await updateAniList.mutateAsync({
        token: aniListDraft.trim(),
      });
      setAniListDraft('');
      setAniListFeedback(
        result.verified
          ? 'Token AniList salvato e verificato.'
          : `Token AniList salvato, ma non verificato: ${
              result.verifyError || 'errore sconosciuto'
            }`,
      );
    });

  const removeAniList = () =>
    runAniList(async () => {
      await removeAniListToken.mutateAsync();
      setAniListDraft('');
      setAniListFeedback('Token AniList rimosso: uso quello del file .env.');
    });

  const startAniList = () =>
    runAniList(async () => {
      const result = await startOAuth.mutateAsync();
      oauthBaseline.current = aniListStatus.data?.tokenUpdatedAt ?? null;
      setOauthPending(true);
      setAniListFeedback(
        'Autorizza AniList nel browser: il token verrà salvato automaticamente.',
      );
      await Linking.openURL(result.authorizeUrl);
    });

  const refetchAniListRef = useRef(aniListStatus.refetch);
  refetchAniListRef.current = aniListStatus.refetch;

  useEffect(() => {
    if (!oauthPending) {
      return;
    }
    const started = Date.now();
    const id = setInterval(() => {
      void refetchAniListRef.current().then(result => {
        const updatedAt = result.data?.tokenUpdatedAt ?? null;
        if (updatedAt && updatedAt !== oauthBaseline.current) {
          setOauthPending(false);
          setAniListFeedback('Token AniList salvato e verificato.');
          void queryClient.invalidateQueries({
            queryKey: queryKeys.anilist.toWatch,
          });
        } else if (Date.now() - started > 180_000) {
          setOauthPending(false);
          setAniListFeedback('Autorizzazione non completata: riprova da Debug.');
        }
      });
    }, 2000);
    return () => clearInterval(id);
  }, [oauthPending, queryClient]);

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.content}>
        <PageHead
          eyebrow="Servizio"
          title="Debug"
          subtitle="diagnostica"
          status={{
            online: configured,
            updatedAt: status?.lastSentAt
              ? Date.parse(status.lastSentAt)
              : undefined,
          }}
        />

        <View style={styles.grid}>
          <Card style={styles.card}>
            <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
              Player
            </Text>
            <View style={styles.actions}>
              <Action
                label={`Auto skip intro: ${autoSkipIntro ? 'ON' : 'OFF'}`}
                onPress={toggleAutoSkipIntro}
              />
              <Action
                label={`Auto skip outro: ${autoSkipOutro ? 'ON' : 'OFF'}`}
                onPress={toggleAutoSkipOutro}
              />
              <Action
                label={`Auto next episode: ${autoNextEpisode ? 'ON' : 'OFF'}`}
                onPress={toggleAutoNextEpisode}
              />
            </View>
            <Text style={[styles.hint, {color: theme.colors.muted}]}>
              Solo video scaricati. Auto next va al successivo a fine episodio
              o dopo il salto dell’outro.
            </Text>
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
              AniList
            </Text>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: aniList?.configured
                      ? theme.colors.ok
                      : theme.colors.muted,
                  },
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  {
                    color: aniList?.configured
                      ? theme.colors.ok
                      : theme.colors.muted,
                  },
                ]}>
                {aniListStatus.isPending
                  ? 'carico'
                  : aniList?.configured
                    ? 'configurato'
                    : 'token mancante'}
              </Text>
            </View>
            <Row
              label="Sorgente"
              value={
                aniList?.tokenSource === 'runtime'
                  ? 'Debug'
                  : aniList?.tokenSource === 'env'
                    ? '.env'
                    : '—'
              }
            />
            <Row label="Token" value={aniList?.tokenPreview || '—'} />
            <Row label="Client ID" value={aniList?.clientId || '—'} />
            <Row label="Redirect" value={aniList?.redirectUri || '—'} />
            <Row
              label="Secret"
              value={aniList?.clientSecretConfigured ? 'presente' : 'mancante'}
            />
            <View style={styles.row}>
              <Text style={[styles.rowLabel, {color: theme.colors.muted}]}>
                Token/codice
              </Text>
              <TextInput
                value={aniListDraft}
                onChangeText={setAniListDraft}
                placeholder="eyJ... oppure codice OAuth"
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.rowInput,
                  {
                    color: theme.colors.ink,
                    backgroundColor: theme.colors.inputBg,
                    borderColor: theme.colors.line,
                  },
                ]}
              />
            </View>
            <View style={styles.actions}>
              <Action
                label="Salva token"
                onPress={saveAniList}
                disabled={busy || offline || !aniListDraft.trim()}
              />
              <Action
                label="Genera token"
                onPress={startAniList}
                disabled={
                  busy ||
                  offline ||
                  oauthPending ||
                  !aniList?.clientId ||
                  !aniList?.clientSecretConfigured ||
                  !aniList?.redirectUri
                }
              />
              <Action
                label="Rimuovi"
                onPress={removeAniList}
                disabled={busy || offline || !aniList?.configured}
              />
            </View>
            {aniListStatus.isError ? (
              <Text style={[styles.error, {color: theme.colors.danger}]}>
                {errorMessage(aniListStatus.error)}
              </Text>
            ) : null}
            {aniListFeedback ? (
              <Text style={[styles.feedback, {color: theme.colors.muted}]}>
                {aniListFeedback}
              </Text>
            ) : null}
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
              ntfy
            </Text>
            <View style={styles.statusRow}>
              <View style={[styles.dot, {backgroundColor: statusColor}]} />
              <Text style={[styles.statusText, {color: statusColor}]}>
                {offline
                  ? 'offline'
                  : configured
                    ? 'configurato'
                    : 'non configurato'}
              </Text>
            </View>
            <Row label="Server" value={baseUrl.replace(/^https?:\/\//, '')} />
            <Row
              label="Modalità"
              value={serverMode === 'remote' ? 'remoto' : 'locale'}
            />
            <Row label="Utente" value={offline ? 'offline' : username ?? '—'} />
            <Row label="ntfy URL" value={status?.url || '—'} />
            <Row label="Ultimo invio" value={time(status?.lastSentAt)} />
            <Row label="Download" value={`${activeJobs} attivi`} />
            <View style={styles.row}>
              <Text style={[styles.rowLabel, {color: theme.colors.muted}]}>
                Topic ntfy
              </Text>
              <TextInput
                value={topicDraft}
                onChangeText={value => {
                  setTopicDraft(value);
                  setTopicDirty(true);
                }}
                placeholder="home-server-..."
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.rowInput,
                  {
                    color: theme.colors.ink,
                    backgroundColor: theme.colors.inputBg,
                    borderColor: theme.colors.line,
                  },
                ]}
              />
            </View>
            {status?.lastError ? (
              <Text style={[styles.error, {color: theme.colors.danger}]}>
                {status.lastError}
              </Text>
            ) : null}
            {!configured ? (
              <Text style={[styles.hint, {color: theme.colors.muted}]}>
                Imposta un topic per attivare ntfy.
              </Text>
            ) : null}
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
              Azioni
            </Text>
            <View style={styles.actions}>
              <Action
                label="Salva topic"
                onPress={saveTopic}
                disabled={busy || !topicDirty}
              />
              <Action
                label="Invia test"
                onPress={test}
                disabled={busy || !token || offline}
              />
              <Action
                label="Controlla episodi"
                onPress={check}
                disabled={busy || !token || offline}
              />
              <Action
                label="Aggiorna timestamp"
                onPress={refreshTimestamps}
                disabled={busy || offline}
              />
              <Action
                label="Aggiorna"
                onPress={() => {
                  void statusQuery.refetch();
                }}
                disabled={busy || statusQuery.isFetching}
              />
            </View>
            {statusQuery.isError ? (
              <Text style={[styles.error, {color: theme.colors.danger}]}>
                {errorMessage(statusQuery.error)}
              </Text>
            ) : null}
            {feedback ? (
              <Text style={[styles.feedback, {color: theme.colors.muted}]}>
                {feedback}
              </Text>
            ) : null}
          </Card>
        </View>

        <Card style={styles.card}>
          <Text style={[styles.cardTitle, {color: theme.colors.ink}]}>
            Ultimi inviati ({status?.recent.length ?? 0})
          </Text>
          {status?.recent.length ? (
            <View style={styles.list}>
              {status.recent.map(item => (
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
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.hint, {color: theme.colors.muted}]}>
              Nessuna notifica pubblicata in questa sessione.
            </Text>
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
    width: 92,
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  rowValue: {flex: 1, fontSize: 12.5},
  rowInput: {
    flex: 1,
    minHeight: 30,
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12.5,
  },
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6},
  action: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: {fontSize: 11.5, fontWeight: '700'},
  hint: {fontSize: 11.5, lineHeight: 16},
  error: {fontSize: 12, fontWeight: '600'},
  feedback: {fontSize: 12, fontWeight: '600'},
  list: {gap: 8},
  notification: {borderWidth: 1, borderRadius: 9, padding: 10, gap: 3},
  notificationHead: {flexDirection: 'row', gap: 8, alignItems: 'baseline'},
  notificationTitle: {fontSize: 12.5, fontWeight: '700', flex: 1},
  notificationTime: {fontSize: 10.5},
  notificationBody: {fontSize: 12, lineHeight: 16},
});
