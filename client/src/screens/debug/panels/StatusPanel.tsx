import type {StyleProp, ViewStyle} from 'react-native';
import {Panel} from '../../../components/ui/Panel';
import {errorMessage} from '../../../lib/errors';
import {useNotificationStatus} from '../../../queries/notifications';
import {useAuthStore} from '../../../store/auth';
import {useLocalDownloads} from '../../../store/downloads';
import {useSettingsStore} from '../../../store/settings';
import {
  DebugAction,
  DebugNotice,
  DebugPill,
  DebugRow,
  time,
} from '../parts';

export function StatusPanel({style}: {style?: StyleProp<ViewStyle>}) {
  const statusQuery = useNotificationStatus();
  const status = statusQuery.data;
  const offline = useAuthStore(state => state.offline);
  const username = useAuthStore(state => state.username);
  const baseUrl = useSettingsStore(state => state.baseUrl);
  const serverMode = useSettingsStore(state => state.serverMode);
  const jobs = useLocalDownloads(state => state.jobs);
  const activeJobs = jobs.filter(
    job => job.status === 'downloading' || job.status === 'queued',
  ).length;
  const configured = Boolean(status?.configured);

  return (
    <Panel
      eyebrow="Stato"
      title="Server e notifiche"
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
      actions={
        <DebugAction
          label="Aggiorna"
          onPress={() => {
            void statusQuery.refetch();
          }}
          disabled={statusQuery.isFetching}
        />
      }
      style={style}>
      <DebugRow label="Server" value={baseUrl.replace(/^https?:\/\//, '')} />
      <DebugRow
        label="Modalità"
        value={serverMode === 'remote' ? 'remoto' : 'locale'}
      />
      <DebugRow label="Utente" value={offline ? 'offline' : username ?? '—'} />
      <DebugRow label="ntfy URL" value={status?.url || '—'} />
      <DebugRow label="Ultimo invio" value={time(status?.lastSentAt)} />
      <DebugRow label="Download" value={`${activeJobs} attivi`} />
      {statusQuery.isError ? (
        <DebugNotice tone="danger">
          {errorMessage(statusQuery.error)}
        </DebugNotice>
      ) : null}
    </Panel>
  );
}
