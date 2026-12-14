import {useQueryClient} from '@tanstack/react-query';
import {useState} from 'react';
import {
  Animated,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {Card} from '../../components/ui/Card';
import {PageHead} from '../../components/ui/PageHead';
import {PressableScale} from '../../components/ui/PressableScale';
import {StatusBadge} from '../../components/ui/StatusBadge';
import {errorMessage} from '../../lib/errors';
import {resolveEpisodeSource} from '../../api/anilist';
import {useNow} from '../../hooks/useNow';
import {useVisibilityAnimation} from '../../hooks/useVisibilityAnimation';
import {selectAniList, type AnimeFilter} from '../../lib/anilistSummary';
import {formatAgo, formatAiring} from '../../lib/format';
import {useAnimeLinks, useMarkWatched} from '../../queries/anilist';
import {useAuthStore} from '../../store/auth';
import {cursorPointer, useTheme} from '../../theme';
import type {AnimeDownloadRequest, AnimeListStatus} from '../../types/api';
import type {EpisodeSelection, EpisodeStream} from '../../types/anilist';
import type {LocalDownload} from '../../types/downloads';
import {EpisodeActions} from '../../components/anilist/EpisodeActions';
import {EpisodeDownloadsOverlay} from '../../components/anilist/EpisodeDownloadsOverlay';
import {planSavedEpisode} from '../../components/anilist/episodeNavigator';

interface AniListScreenProps {
  onPlay: (stream: EpisodeStream) => void;
}

const FILTERS: {id: AnimeFilter; label: string}[] = [
  {id: 'all', label: 'Tutto'},
  {id: 'watching', label: 'Watching'},
  {id: 'planning', label: 'Planning'},
  {id: 'rewatch', label: 'Rewatch'},
];

function UpdatedValue({updatedAt}: {updatedAt?: number}) {
  const theme = useTheme();
  const now = useNow();

  return (
    <Text style={[styles.summaryValue, {color: theme.colors.ink}]}>
      {formatAgo(updatedAt, now)}
    </Text>
  );
}

export function AniListScreen({onPlay}: AniListScreenProps) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const anime = useAnimeLinks();
  const markWatched = useMarkWatched();
  const offline = useAuthStore(state => state.offline);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<AnimeFilter>('all');
  const [marking, setMarking] = useState<string | null>(null);
  const [markError, setMarkError] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [choice, setChoice] = useState<EpisodeSelection | null>(null);
  const [download, setDownload] = useState<AnimeDownloadRequest | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  // One scrim for every sheet in this screen. It stays mounted while the action
  // sheet hands off to the download sheet, so the background never changes.
  const overlayScrim = useVisibilityAnimation(
    Boolean(choice || download || libraryOpen),
    {enter: 200, exit: 180},
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  };

  const playSaved = (job: LocalDownload) => {
    const result = planSavedEpisode(job, anime.data?.[job.title]);
    if ('error' in result) {
      return;
    }
    onPlay(result.plan);
    // Keep the sheet open underneath the player: closing the episode returns
    // to the library/episode list the user came from, not to the page below.
  };

  if (offline) {
    return (
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.content}>
            <PageHead
              eyebrow="Offline"
              title="AniList"
              subtitle="Solo video scaricati"
            />
            <Card>
              <Text style={[styles.note, {color: theme.colors.muted}]}>
                Modalità offline: nessun accesso al server. Puoi aprire i video
                già scaricati su questo dispositivo.
              </Text>
              <PressableScale
                accessibilityRole="button"
                onPress={() => setLibraryOpen(true)}
                style={[
                  styles.filter,
                  cursorPointer,
                  {alignSelf: 'flex-start', marginTop: 12},
                  {
                    backgroundColor: theme.colors.accent,
                    borderColor: theme.colors.accent,
                  },
                ]}>
                <Text
                  pointerEvents="none"
                  style={[styles.filterText, {color: theme.colors.onAccent}]}>
                  Apri scaricati
                </Text>
              </PressableScale>
            </Card>
          </View>
        </ScrollView>

        {overlayScrim.rendered ? (
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.overlayScrim,
              {
                backgroundColor: theme.colors.scrim,
                opacity: overlayScrim.progress,
              },
            ]}
          />
        ) : null}

        {libraryOpen ? (
          <EpisodeDownloadsOverlay
            initialTab="all"
            onWatchSaved={playSaved}
            onClose={() => setLibraryOpen(false)}
          />
        ) : null}
      </View>
    );
  }

  const markEpisodeWatched = async (
    title: string,
    mediaId: number,
    progress: number,
    status: AnimeListStatus,
  ) => {
    if (marking) {
      return;
    }

    setMarking(title);
    setMarkError(null);

    try {
      await markWatched.mutateAsync({
        mediaId,
        progress: progress + 1,
        status: status === 'REPEATING' ? 'REPEATING' : 'CURRENT',
      });
      await anime.refetch();
    } catch (failure) {
      setMarkError({title, message: errorMessage(failure)});
    } finally {
      setMarking(null);
    }
  };

  const {summary, visible} = selectAniList(anime.data, filter);

  return (
    <View style={styles.root}>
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
          eyebrow="Servizio"
          title="AniList"
          subtitle="Bot · sincronizzazione lista"
          status={{online: !anime.isError, updatedAt: anime.dataUpdatedAt}}
          onRefresh={refresh}
          refreshing={refreshing}
        />

        <View style={styles.summary}>
          <Card style={styles.summaryCard}>
            <Text style={[styles.summaryValue, {color: theme.colors.ink}]}>
              {summary.watching}
            </Text>
            <Text style={[styles.summaryLabel, {color: theme.colors.muted}]}>
              In visione
            </Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Text style={[styles.summaryValue, {color: theme.colors.ink}]}>
              {summary.planning}
            </Text>
            <Text style={[styles.summaryLabel, {color: theme.colors.muted}]}>
              Pianificati
            </Text>
          </Card>
          <Card style={styles.summaryCard}>
            <Text style={[styles.summaryValue, {color: theme.colors.ink}]}>
              {summary.waiting}
            </Text>
            <Text style={[styles.summaryLabel, {color: theme.colors.muted}]}>
              In attesa
            </Text>
          </Card>
          <Card style={styles.summaryCard}>
            <UpdatedValue updatedAt={anime.dataUpdatedAt} />
            <Text style={[styles.summaryLabel, {color: theme.colors.muted}]}>
              Aggiornato
            </Text>
          </Card>
        </View>

        <View style={styles.filters}>
          {FILTERS.map(option => {
            const selected = filter === option.id;
            return (
              <PressableScale
                key={option.id}
                accessibilityRole="button"
                accessibilityState={{selected}}
                onPress={() => setFilter(option.id)}
                style={[
                  styles.filter,
                  cursorPointer,
                  {
                    backgroundColor: selected
                      ? theme.colors.accent
                      : theme.colors.card,
                    borderColor: selected
                      ? theme.colors.accent
                      : theme.colors.borderStrong,
                  },
                ]}>
                <Text
                  pointerEvents="none"
                  style={[
                    styles.filterText,
                    {
                      color: selected
                        ? theme.colors.onAccent
                        : theme.colors.ink2,
                      fontWeight: selected ? '700' : '600',
                    },
                  ]}>
                  {option.label}
                </Text>
              </PressableScale>
            );
          })}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Mostra tutti i video scaricati"
            onPress={() => {
              setDownload(null);
              setLibraryOpen(true);
            }}
            style={[
              styles.filter,
              cursorPointer,
              {
                backgroundColor: theme.colors.card,
                borderColor: theme.colors.borderStrong,
              },
            ]}>
            <Text
              pointerEvents="none"
              style={[styles.filterText, {color: theme.colors.accentText}]}>
              Scaricati
            </Text>
          </PressableScale>
        </View>

        {anime.isError ? (
          <Card>
            <Text style={[styles.note, {color: theme.colors.dangerText}]}>
              {errorMessage(anime.error)}
            </Text>
          </Card>
        ) : null}

        {!anime.isError && !anime.isPending && visible.length === 0 ? (
          <Card>
            <Text style={[styles.note, {color: theme.colors.muted}]}>
              {filter === 'watching'
                ? 'Nessun anime in visione.'
                : filter === 'planning'
                  ? 'Nessun anime pianificato.'
                  : filter === 'rewatch'
                    ? 'Nessun anime in rewatch.'
                    : 'Nessun anime.'}
            </Text>
          </Card>
        ) : null}

        <View style={styles.list}>
          {visible.map(([title, item]) => (
            <Card key={title} style={styles.row}>
              <View style={styles.rowHead}>
                <Text
                  numberOfLines={2}
                  style={[styles.rowTitle, {color: theme.colors.ink}]}>
                  {title}
                </Text>
                <StatusBadge
                  tone={
                    item.status === 'PLANNING'
                      ? 'muted'
                      : item.link.length
                        ? 'ok'
                        : 'muted'
                  }
                  label={
                    item.status === 'PLANNING'
                      ? 'Pianificato'
                      : item.status === 'REPEATING'
                        ? 'Rewatch'
                        : `Ep. ${item.progress}`
                  }
                />
              </View>

              {item.link.length > 0 ? (
                <View style={styles.actions}>
                  <PressableScale
                    accessibilityRole="link"
                    style={cursorPointer}
                    onPress={() => {
                      Linking.openURL(item.link[0]).catch(() => {});
                    }}>
                    <Text
                      pointerEvents="none"
                      style={[styles.link, {color: theme.colors.accentText}]}>
                      Apri episodio {item.progress + 1} →
                    </Text>
                  </PressableScale>

                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`Segna come visto l'episodio ${item.progress + 1}`}
                    disabled={marking === title}
                    onPress={() =>
                      markEpisodeWatched(
                        title,
                        item.mediaId,
                        item.progress,
                        item.status,
                      )
                    }
                    style={[
                      styles.ghost,
                      marking === title ? undefined : cursorPointer,
                      {
                        borderColor: theme.colors.accentText,
                        opacity: marking === title ? 0.6 : 1,
                      },
                    ]}>
                    <Text
                      pointerEvents="none"
                      style={[styles.ghostText, {color: theme.colors.accentText}]}>
                      {marking === title ? '…' : 'Ep guardato'}
                    </Text>
                  </PressableScale>

                  <PressableScale
                    accessibilityRole="button"
                    accessibilityState={{disabled: !item.link[0]}}
                    disabled={!item.link[0]}
                    onPress={() => {
                      const url = item.link[0];
                      if (!url) {
                        return;
                      }
                      setChoice({
                        title,
                        episode: item.progress + 1,
                        url,
                        mediaId: item.mediaId,
                        idMal: item.idMal ?? null,
                        progress: item.progress,
                        year: item.year ?? null,
                        // Fallbacks keep the action working with a cache created
                        // before episodes/episodeBase existed.
                        episodes: item.episodes || item.progress + 1,
                        episodeBase:
                          item.episodeBase ||
                          url.replace(/\/ep-\d+\/?$/, ''),
                        status: item.status,
                      });
                    }}
                    style={[
                      styles.play,
                      item.link[0] ? cursorPointer : styles.playDisabled,
                      {backgroundColor: theme.colors.accent},
                    ]}>
                    <Text
                      pointerEvents="none"
                      style={[
                        styles.playText,
                        {color: theme.colors.onAccent},
                      ]}>
                      {item.link[0] ? 'Esegui ep' : 'Non disp.'}
                    </Text>
                  </PressableScale>
                </View>
              ) : item.nextEpisode ? (
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={[styles.note, {color: theme.colors.muted}]}>
                  Prossimo ep. {item.nextEpisode.episode ?? '—'} ·{' '}
                  {formatAiring(item.nextEpisode.airingAtIso)}
                </Text>
              ) : (
                <Text style={[styles.note, {color: theme.colors.muted}]}>
                  Nessun episodio in programma
                </Text>
              )}

              {markError?.title === title ? (
                <Text style={[styles.note, {color: theme.colors.dangerText}]}>
                  {markError.message}
                </Text>
              ) : null}
            </Card>
          ))}
        </View>
      </View>
    </ScrollView>

      {overlayScrim.rendered ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.overlayScrim,
            {
              backgroundColor: theme.colors.scrim,
              opacity: overlayScrim.progress,
            },
          ]}
        />
      ) : null}

      <EpisodeActions
        visible={Boolean(choice)}
        title={choice?.title ?? ''}
        episode={choice?.episode ?? 0}
        onClose={() => setChoice(null)}
        onStream={async () => {
          if (!choice) {
            return;
          }
          setMarkError(null);
          try {
            // Resolve the same way the picker and downloads do: the link from
            // /get_anime can be missing or stale on the first click.
            const url = await resolveEpisodeSource(
              choice.title,
              choice.episode,
              choice.year,
            );
            onPlay({
              title: choice.title,
              url,
              mediaId: choice.mediaId,
              progress: choice.progress,
              episode: choice.episode,
              status: choice.status,
              episodes: choice.episodes,
              year: choice.year ?? null,
              episodeBase: choice.episodeBase,
              mode: 'stream',
            });
          } catch (error) {
            setMarkError({
              title: choice.title,
              message: errorMessage(error),
            });
          } finally {
            setChoice(null);
          }
        }}
        onDownload={() => {
          if (!choice) {
            return;
          }
          setLibraryOpen(false);
          setDownload({
            title: choice.title,
            progress: choice.progress,
            year: choice.year ?? null,
            episodes: choice.episodes,
            episodeBase: choice.episodeBase,
            mediaId: choice.mediaId,
            malId: choice.idMal ?? null,
            status: choice.status,
          });
          setChoice(null);
        }}
      />

      {download ? (
        <EpisodeDownloadsOverlay
          request={download}
          onWatch={(episode, playUrl) => {
            onPlay({
              title: download.title,
              url: `${download.episodeBase}/ep-${episode}`,
              mediaId: download.mediaId,
              progress: download.progress,
              episode,
              status: download.status,
              episodes: download.episodes,
              year: download.year ?? null,
              episodeBase: download.episodeBase,
              mode: 'file',
              playUrl,
            });
            // The overlay stays mounted under the player; closing the player
            // returns to this episode list.
          }}
          onWatchSaved={playSaved}
          onClose={() => setDownload(null)}
        />
      ) : null}

      {libraryOpen ? (
        <EpisodeDownloadsOverlay
          initialTab="all"
          onWatchSaved={playSaved}
          onClose={() => setLibraryOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1},
  overlayScrim: {zIndex: 25},
  scroll: {paddingBottom: 48},
  content: {
    width: '100%',
    maxWidth: 1100,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 24,
    gap: 18,
  },
  summary: {flexDirection: 'row', flexWrap: 'wrap', gap: 12},
  summaryCard: {flexGrow: 1, flexBasis: 120, gap: 4},
  summaryValue: {fontSize: 24, fontWeight: '700', letterSpacing: -0.5},
  summaryLabel: {fontSize: 12},
  filters: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  filter: {paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1},
  filterText: {fontSize: 12.5, fontWeight: '600'},
  list: {gap: 10},
  row: {gap: 8},
  rowHead: {flexDirection: 'row', alignItems: 'center', gap: 10},
  rowTitle: {flex: 1, fontSize: 14.5, fontWeight: '700', letterSpacing: -0.2},
  actions: {flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap'},
  play: {paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8},
  playDisabled: {opacity: 0.45},
  playText: {fontSize: 12, fontWeight: '700'},
  ghost: {paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1},
  ghostText: {fontSize: 12, fontWeight: '700'},
  link: {fontSize: 13, fontWeight: '600'},
  note: {fontSize: 12.5, lineHeight: 18},
});
