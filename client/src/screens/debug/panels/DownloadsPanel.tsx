import {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {Panel} from '../../../components/ui/Panel';
import {refreshAllSkipTimes, skipDeps} from '../../../downloads';
import {errorMessage} from '../../../lib/errors';
import {useAuthStore} from '../../../store/auth';
import {useLocalDownloads} from '../../../store/downloads';
import {DebugAction, DebugNotice, DebugRow} from '../parts';

export function DownloadsPanel({style}: {style?: StyleProp<ViewStyle>}) {
  const jobs = useLocalDownloads(state => state.jobs);
  const offline = useAuthStore(state => state.offline);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const active = jobs.filter(
    job => job.status === 'downloading' || job.status === 'queued',
  ).length;
  const done = jobs.filter(job => job.status === 'done').length;

  const refresh = async () => {
    setBusy(true);
    setFeedback('');
    try {
      const result = await refreshAllSkipTimes(skipDeps);
      setFeedback(
        result.done === 0
          ? 'Nessun download completato.'
          : `Timestamp: ${result.updated}/${result.done} aggiornati${
              result.errors ? `, ${result.errors} errori` : ''
            }${
              result.skipped ? `, ${result.skipped} senza MAL ID` : ''
            }.`,
      );
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel eyebrow="Download" title="Libreria" style={style}>
      <DebugRow label="Attivi" value={`${active}`} />
      <DebugRow label="Completati" value={`${done}`} />
      <View style={styles.actions}>
        <DebugAction
          label="Aggiorna timestamp"
          onPress={refresh}
          disabled={busy || offline}
        />
      </View>
      {feedback ? <DebugNotice>{feedback}</DebugNotice> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  actions: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6},
});
