import {ScrollView, StyleSheet, View} from 'react-native';
import {PageHead} from '../../components/ui/PageHead';
import {useNotificationStatus} from '../../queries/notifications';
import {AniListPanel} from './panels/AniListPanel';
import {DownloadsPanel} from './panels/DownloadsPanel';
import {NotificationPanel} from './panels/NotificationPanel';
import {PlayerPanel} from './panels/PlayerPanel';
import {RecentPanel} from './panels/RecentPanel';
import {SkillsPanel} from './panels/SkillsPanel';
import {StatusPanel} from './panels/StatusPanel';

export function DebugScreen() {
  const status = useNotificationStatus().data;

  return (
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
          <SkillsPanel style={styles.wide} />
          <RecentPanel style={styles.wide} />
        </View>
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
  panel: {flexGrow: 1, flexBasis: 320},
  wide: {flexGrow: 1, flexBasis: '100%'},
});
