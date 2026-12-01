import {useQueryClient} from '@tanstack/react-query';
import {useState} from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import type {MainRoute} from '../../app/navigation/routes';
import {PageHead} from '../../components/ui/PageHead';
import {ServiceCard} from '../../components/ui/ServiceCard';
import type {StatusTone} from '../../components/ui/StatusBadge';
import {errorMessage} from '../../lib/errors';
import {useNow} from '../../hooks/useNow';
import {useNotificationStatus} from '../../queries/notifications';
import {useWindowSize} from '../../hooks/useWindowSize';
import {FoundryCard} from './FoundryCard';
import {
  formatAgo,
  formatGib,
  formatPercent,
  formatTemperature,
} from '../../lib/format';
import {useAnimeLinks} from '../../queries/anilist';
import {
  useComputerInfo,
  useSystemResources,
} from '../../queries/computer';
import {useAuthStore} from '../../store/auth';
import {useTheme} from '../../theme';

interface DashboardScreenProps {
  onOpen: (route: MainRoute) => void;
}

function greeting(hour: number): string {
  if (hour < 12) {return 'Buongiorno';}
  if (hour < 18) {return 'Buon pomeriggio';}
  return 'Buonasera';
}

function AniListServiceCard({
  anime,
  watching,
  planning,
  waiting,
  onOpen,
}: {
  anime: ReturnType<typeof useAnimeLinks>;
  watching: number;
  planning: number;
  waiting: number;
  onOpen: (route: MainRoute) => void;
}) {
  const now = useNow();
  const status: {tone: StatusTone; label: string} = anime.isError
    ? {tone: 'danger', label: 'errore'}
    : anime.isPending
      ? {tone: 'muted', label: 'carico'}
      : {tone: 'ok', label: 'online'};

  return (
    <ServiceCard
      icon="◈"
      title="AniList"
      subtitle="Bot · sincronizzazione lista"
      status={status}
      loading={anime.isPending}
      onPress={() => onOpen('anilist')}
      stats={[
        {label: 'In visione', value: String(watching)},
        {label: 'Pianificati', value: String(planning)},
        {label: 'In attesa', value: String(waiting)},
        {label: 'Aggiornato', value: formatAgo(anime.dataUpdatedAt, now)},
      ]}
      footer={anime.isError ? errorMessage(anime.error) : undefined}
    />
  );
}

export function DashboardScreen({onOpen}: DashboardScreenProps) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const {width} = useWindowSize();

  const username = useAuthStore(state => state.username) ?? 'utente';
  const now = useNow();
  const notifications = useNotificationStatus();
  const info = useComputerInfo();
  const resources = useSystemResources();
  const anime = useAnimeLinks();

  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  };

  const titles = Object.values(anime.data ?? {});
  const watching = titles.filter(
    item => item.status === 'CURRENT' || item.status === 'REPEATING',
  ).length;
  const planning = titles.filter(item => item.status === 'PLANNING').length;
  const waiting = titles.filter(
    item => Boolean(item.nextEpisode) && item.link.length === 0,
  ).length;
  const hostname = info.data?.hostname ?? info.data?.node_name ?? '—';
  const system = info.data?.system ?? '';
  const updatedAt = Math.max(resources.dataUpdatedAt, info.dataUpdatedAt);

  const raspberryStatus: {tone: StatusTone; label: string} = resources.isError
    ? {tone: 'danger', label: 'offline'}
    : resources.isPending
      ? {tone: 'muted', label: 'carico'}
      : {tone: 'ok', label: 'online'};

  const cards = [
    <ServiceCard
      key="raspberry"
      icon="◐"
      title="Raspberry Pi"
      subtitle={`Sistema · ${hostname}`}
      status={raspberryStatus}
      loading={resources.isPending}
      onPress={() => onOpen('raspberry')}
      stats={[
        {
          label: 'CPU',
          value: formatPercent(resources.data?.cpu_usage_percent),
        },
        {
          label: 'RAM',
          value: formatPercent(resources.data?.ram.percent_used),
        },
        {
          label: 'Temp',
          value: formatTemperature(resources.data?.cpu_temperature),
        },
        {
          label: 'Disco',
          value: formatPercent(resources.data?.disk.percent_used),
        },
      ]}
      footer={
        system
          ? `${system} · ${formatGib(resources.data?.disk.free_gib)} liberi`
          : undefined
      }
    />,
    <AniListServiceCard
      key="anilist"
      anime={anime}
      watching={watching}
      planning={planning}
      waiting={waiting}
      onOpen={onOpen}
    />,
    <FoundryCard key="foundry" />,
    <ServiceCard
      key="files"
      icon="▤"
      title="File Server"
      subtitle="Samba · condivisioni"
      status={{tone: 'muted', label: 'presto'}}
      onPress={() => onOpen('files')}
      stats={[
        {label: 'Condivisioni', value: '—'},
        {label: 'Spazio usato', value: '—'},
      ]}
      footer="In arrivo"
    />,
    <ServiceCard
      key="media"
      icon="▦"
      title="Media"
      subtitle="Libreria locale · foto e video"
      status={{tone: 'muted', label: 'presto'}}
      onPress={() => onOpen('media')}
      stats={[
        {label: 'Elementi', value: '—'},
        {label: 'Ultima scansione', value: '—'},
      ]}
      footer="In arrivo"
    />,
    <ServiceCard
      key="backup"
      icon="⛁"
      title="Backup"
      subtitle="Pianificazione · retention"
      status={{tone: 'muted', label: 'presto'}}
      onPress={() => onOpen('backup')}
      stats={[
        {label: 'Ultimo', value: '—'},
        {label: 'Prossimo', value: '—'},
      ]}
      footer="In arrivo"
    />,
    <ServiceCard
      key="debug"
      icon="D"
      title="Debug"
      subtitle="ntfy · notifiche · diagnostica"
      status={
        notifications.isError
          ? {tone: 'danger', label: 'errore'}
          : notifications.isPending
            ? {tone: 'muted', label: 'carico'}
            : notifications.data?.configured
              ? {tone: 'ok', label: 'ntfy'}
              : {tone: 'muted', label: 'non config'}
      }
      onPress={() => onOpen('debug')}
      stats={[
        {
          label: 'ntfy',
          value: notifications.data?.configured ? 'attivo' : 'non config',
        },
        {
          label: 'Ultimo invio',
          value: notifications.data?.lastSentAt
            ? formatAgo(Date.parse(notifications.data.lastSentAt), now)
            : '—',
        },
        {
          label: 'Inviati',
          value: String(notifications.data?.recent.length ?? 0),
        },
      ]}
      footer={
        notifications.isError
          ? errorMessage(notifications.error)
          : 'Topic e diagnostica'
      }
    />,
  ];

  const twoColumns = width >= 760;

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={theme.colors.accent}
          colors={[theme.colors.accent]}
        />
      }>
      <View style={styles.content}>
        <PageHead
          eyebrow={`${greeting(new Date().getHours())}, ${username}`}
          title="Dashboard"
          subtitle="Stato dei servizi"
          status={{online: !resources.isError, updatedAt}}
          onRefresh={refresh}
        />

        <View style={styles.grid}>
          {cards.map(card => (
            <View
              key={card.key}
              style={{width: twoColumns ? '48%' : '100%'}}>
              {card}
            </View>
          ))}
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
    gap: 22,
  },
  grid: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 14},
});
