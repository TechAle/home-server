import {useCallback, useEffect, useRef, useState} from 'react';
import {Animated, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useReducedMotion} from '../../hooks/useReducedMotion';
import {EASE_OUT} from '../../lib/motion';
import {Button} from '../ui/Button';
import {Card} from '../ui/Card';
import {PressableScale} from '../ui/PressableScale';
import {ProgressBar} from '../ui/ProgressBar';
import {TextField} from '../ui/TextField';
import {downloadEpisode, removeLocalDownload} from '../../downloads';
import {errorMessage} from '../../lib/errors';
import {useLocalDownloads} from '../../store/downloads';
import {cursorPointer, useTheme} from '../../theme';
import type {AnimeDownloadRequest} from '../../types/api';
import type {LocalDownload} from '../../types/downloads';

interface EpisodeDownloadsOverlayProps {
  /** Anime context; omit to open the global completed-downloads library. */
  request?: AnimeDownloadRequest | null;
  initialTab?: Tab;
  onWatch?: (episode: number, playUrl: string) => void;
  onWatchSaved: (job: LocalDownload) => void;
  onClose: () => void;
}

type Tab = 'episodes' | 'all';

function progressPercent(job: LocalDownload): number {
  return job.total > 0
    ? Math.max(0, Math.min(100, (job.bytes / job.total) * 100))
    : 0;
}

function Action({
  label,
  onPress,
  tone,
}: {
  label: string;
  onPress: () => void;
  tone: 'accent' | 'danger';
}) {
  const theme = useTheme();
  const color =
    tone === 'danger' ? theme.colors.dangerText : theme.colors.accentText;

  return (
    <PressableScale
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.action, cursorPointer, {borderColor: color}]}>
      <Text pointerEvents="none" style={[styles.actionText, {color}]}>
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * Episode table for one anime plus a library of every completed download.
 * The next episode is yellow; already watched episodes are green.
 */
export function EpisodeDownloadsOverlay({
  request,
  initialTab,
  onWatch,
  onWatchSaved,
  onClose,
}: EpisodeDownloadsOverlayProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const closing = useRef(false);
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, {
      toValue: 1,
      duration: 260,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start();
  }, [progress, reduced]);
  const requestClose = useCallback(() => {
    if (closing.current) {
      return;
    }
    closing.current = true;
    if (reduced) {
      onClose();
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: 180,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start(({finished}) => {
      if (finished) {
        onClose();
      }
    });
  }, [onClose, progress, reduced]);
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.68, 1],
  });
  const scrimOpacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 1, 1],
  });
  const jobs = useLocalDownloads(state => state.jobs);
  const [tab, setTab] = useState<Tab>(
    initialTab ?? (request ? 'episodes' : 'all'),
  );
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const downloads = request
    ? jobs.filter(job => job.mediaId === request.mediaId)
    : [];
  const byEpisode = new Map<number, LocalDownload>(
    downloads.map(job => [job.episode, job]),
  );
  const episodes = request
    ? Array.from({length: Math.max(1, request.episodes)}, (_, index) => index + 1)
    : [];
  const query = search.trim().toLowerCase();
  const saved = jobs.filter(
    job =>
      job.status === 'done' &&
      (query ? job.title.toLowerCase().includes(query) : true),
  );

  const download = async (episode: number) => {
    if (!request) {
      return;
    }
    setError('');
    try {
      await downloadEpisode(request, episode);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const removeEpisode = async (job: LocalDownload) => {
    setError('');
    try {
      await removeLocalDownload(job.id);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        {backgroundColor: theme.colors.scrimStrong, opacity: scrimOpacity},
      ]}
      accessibilityViewIsModal>
      <Animated.View
        style={[
          styles.cardWrap,
          {opacity: progress, transform: [{scale}]},
        ]}>
        <Card style={styles.card}>
        <Text style={[styles.eyebrow, {color: theme.colors.accentText}]}>
          {request ? 'Download episodi' : 'Libreria download'}
        </Text>
        <Text
          numberOfLines={2}
          style={[styles.title, {color: theme.colors.ink}]}>
          {request ? request.title : 'Tutti i video scaricati'}
        </Text>

        {request ? (
          <View style={styles.tabs}>
            {[
              {id: 'episodes' as const, label: 'Episodi'},
              {id: 'all' as const, label: 'Tutti'},
            ].map(option => {
              const selected = tab === option.id;
              return (
                <PressableScale
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{selected}}
                  onPress={() => setTab(option.id)}
                  style={[
                    styles.tab,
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
                      styles.tabText,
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
          </View>
        ) : null}

        {request && tab === 'episodes' ? (
          <Text style={[styles.subtitle, {color: theme.colors.muted}]}>
            Scarica sul dispositivo. Ogni episodio mostra “Prossimo” o “Visto”.
          </Text>
        ) : (
          <TextField
            label="Cerca per nome"
            value={search}
            onChangeText={setSearch}
            placeholder="Titolo anime"
            autoCapitalize="none"
            autoCorrect={false}
          />
        )}

        {error ? (
          <Text style={[styles.error, {color: theme.colors.dangerText}]}>{error}</Text>
        ) : null}

        {request && tab === 'episodes' ? (
          <>
            <View style={styles.head}>
              <Text style={[styles.headText, {color: theme.colors.muted}]}>
                Episodio
              </Text>
              <Text style={[styles.headText, {color: theme.colors.muted}]}>
                Azioni
              </Text>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator>
              {episodes.map(episode => {
                const job = byEpisode.get(episode);
                const current = episode === request.progress + 1;
                const watched = episode <= request.progress;
                const percent = job ? progressPercent(job) : 0;

                return (
                  <View
                    key={episode}
                    accessibilityLabel={`Episodio ${episode}${
                      current ? ', prossimo' : watched ? ', visto' : ''
                    }`}
                    style={[
                      styles.row,
                      current && {
                        backgroundColor: theme.colors.warnSoft,
                        borderColor: theme.colors.warn,
                      },
                      !current &&
                        watched && {
                          backgroundColor: theme.colors.okSoft,
                          borderColor: theme.colors.ok,
                        },
                    ]}>
                    <View style={styles.numberCell}>
                      <Text
                        style={[
                          styles.number,
                          {
                            color: current
                              ? theme.colors.warnText
                              : watched
                                ? theme.colors.okText
                                : theme.colors.ink,
                          },
                        ]}>
                        {episode}
                      </Text>
                      {current || watched ? (
                        <Text
                          style={[
                            styles.stateLabel,
                            {
                              color: current
                                ? theme.colors.warnText
                                : theme.colors.okText,
                            },
                          ]}>
                          {current ? 'Prossimo' : 'Visto'}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.actions}>
                      {job?.status === 'queued' ? (
                        <>
                          <Text style={[styles.percent, {color: theme.colors.muted}]}>
                            In coda
                          </Text>
                          <Action
                            label="Annulla"
                            tone="danger"
                            onPress={() => removeEpisode(job)}
                          />
                        </>
                      ) : job?.status === 'downloading' ? (
                        <>
                          <View style={styles.progress}>
                            <Text style={[styles.percent, {color: theme.colors.muted}]}>
                              {percent.toFixed(0)}%
                            </Text>
                            <ProgressBar
                              value={percent / 100}
                              color={theme.colors.accent}
                              trackColor={theme.colors.line}
                              height={6}
                              duration={220}
                            />
                          </View>
                          <Action
                            label="Annulla"
                            tone="danger"
                            onPress={() => removeEpisode(job)}
                          />
                        </>
                      ) : job?.status === 'done' && job.playUrl ? (
                        <>
                          <Action
                            label="Guarda"
                            tone="accent"
                            onPress={() => {
                              if (job.playUrl) {
                                onWatch?.(episode, job.playUrl);
                              }
                            }}
                          />
                          <Action
                            label="Elimina"
                            tone="danger"
                            onPress={() => removeEpisode(job)}
                          />
                        </>
                      ) : job?.status === 'error' ? (
                        <>
                          <Action
                            label="Riprova"
                            tone="accent"
                            onPress={() => download(episode)}
                          />
                          <Text
                            numberOfLines={1}
                            style={[styles.rowError, {color: theme.colors.dangerText}]}>
                            {job.error}
                          </Text>
                        </>
                      ) : (
                        <Action
                          label="Scarica"
                          tone="accent"
                          onPress={() => download(episode)}
                        />
                      )}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </>
        ) : (
          <>
            <View style={styles.head}>
              <Text style={[styles.headText, {color: theme.colors.muted}]}>
                Completati
              </Text>
              <Text style={[styles.headText, {color: theme.colors.muted}]}>
                Azioni
              </Text>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator>
              {saved.length === 0 ? (
                <Text style={[styles.subtitle, {color: theme.colors.muted}]}>
                  {query
                    ? 'Nessun download corrisponde al nome.'
                    : 'Nessun episodio completato.'}
                </Text>
              ) : (
                saved.map(job => (
                  <View key={job.id} style={styles.row}>
                    <View style={styles.savedTitle}>
                      <Text
                        numberOfLines={2}
                        style={[styles.savedName, {color: theme.colors.ink}]}>
                        {job.title}
                      </Text>
                      <Text style={[styles.savedEpisode, {color: theme.colors.muted}]}>
                        Episodio {job.episode}
                      </Text>
                    </View>
                    <View style={styles.actions}>
                      {job.playUrl ? (
                        <Action
                          label="Guarda"
                          tone="accent"
                          onPress={() => onWatchSaved(job)}
                        />
                      ) : null}
                      <Action
                        label="Elimina"
                        tone="danger"
                        onPress={() => removeEpisode(job)}
                      />
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </>
        )}

        <Button label="Chiudi" variant="ghost" onPress={requestClose} />
      </Card>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 35,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  cardWrap: {width: '100%', maxWidth: 560},
  card: {width: '100%', maxHeight: '88%', gap: 10},
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  title: {fontSize: 18, fontWeight: '700', letterSpacing: -0.3},
  subtitle: {fontSize: 12, lineHeight: 17},
  tabs: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  tabText: {fontSize: 12.5, fontWeight: '600'},
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingTop: 4,
  },
  headText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  scroll: {maxHeight: 390, flexShrink: 1},
  list: {gap: 6, paddingVertical: 2},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  numberCell: {width: 54, alignItems: 'center', gap: 2},
  number: {fontSize: 15, fontWeight: '700', textAlign: 'center'},
  stateLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 8,
    flexShrink: 1,
  },
  action: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionText: {fontSize: 12, fontWeight: '700'},
  progress: {width: 128, gap: 4},
  percent: {fontSize: 11, fontWeight: '600', textAlign: 'right'},
  rowError: {fontSize: 10.5, maxWidth: 150},
  savedTitle: {flex: 1, minWidth: 0, gap: 2},
  savedName: {fontSize: 13.5, fontWeight: '700'},
  savedEpisode: {fontSize: 11.5},
  error: {fontSize: 12, lineHeight: 17},
});
