import {useState} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {PageHead} from '../../components/ui/PageHead';
import {errorMessage} from '../../lib/errors';
import {useNotificationStatus} from '../../queries/notifications';
import {useAuthStore} from '../../store/auth';
import {AniListPanel} from './panels/AniListPanel';
import {DownloadsPanel} from './panels/DownloadsPanel';
import {NotificationPanel} from './panels/NotificationPanel';
import {PlayerPanel} from './panels/PlayerPanel';
import {RecentPanel} from './panels/RecentPanel';
import {
  SkillsPanel,
  type SkillDescriptionRequest,
} from './panels/SkillsPanel';
import {StatusPanel} from './panels/StatusPanel';
import {SkillDescriptionOverlay} from './SkillDescriptionOverlay';

export function DebugScreen() {
  const status = useNotificationStatus().data;
  const offline = useAuthStore(state => state.offline);
  const [description, setDescription] =
    useState<SkillDescriptionRequest | null>(null);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [descriptionError, setDescriptionError] = useState('');

  const closeDescription = () => {
    if (descriptionBusy) {
      return;
    }
    setDescription(null);
    setDescriptionError('');
  };

  const saveDescription = async (value: string) => {
    if (!description || descriptionBusy) {
      return;
    }
    setDescriptionBusy(true);
    setDescriptionError('');
    try {
      await description.onSave(value);
      setDescription(null);
    } catch (failure) {
      setDescriptionError(errorMessage(failure));
    } finally {
      setDescriptionBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <PageHead
            eyebrow="Servizio"
            title="Debug"
            subtitle="diagnostica"
            status={{
              online: Boolean(status?.configured),
              updatedAt: status?.lastSentAt
                ? Date.parse(status.lastSentAt)
                : undefined,
            }}
          />

          <View style={styles.grid}>
            <StatusPanel style={styles.wide} />
            <NotificationPanel style={styles.panel} />
            <AniListPanel style={styles.panel} />
            <PlayerPanel style={styles.panel} />
            <DownloadsPanel style={styles.panel} />
            <SkillsPanel
              style={styles.wide}
              onEditDescription={request => {
                setDescriptionError('');
                setDescription(request);
              }}
            />
            <RecentPanel style={styles.wide} />
          </View>
        </View>
      </ScrollView>
      {description ? (
        <SkillDescriptionOverlay
          key={description.slug}
          title={description.name}
          initialDescription={description.description}
          busy={descriptionBusy}
          error={descriptionError}
          offline={offline}
          onSave={value => void saveDescription(value)}
          onClose={closeDescription}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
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
  panel: {flexGrow: 1, flexBasis: 320},
  wide: {flexGrow: 1, flexBasis: '100%'},
});
