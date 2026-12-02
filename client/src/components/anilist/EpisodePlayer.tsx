import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {ElementRef} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {
  ActivityIndicator,
  Animated,
  Linking,
  NativeEventEmitter,
  NativeModules,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import {WebView} from 'react-native-webview';
import {
  ANISATURN_USER_AGENT,
  FILL_LOCAL_VIDEO_JS,
  NO_POPUPS_JS,
  buildLocalVideoJs,
  isAllowedEmbedRequest,
} from './playerScripts';
import {Button} from '../ui/Button';
import {Card} from '../ui/Card';
import {
  DOWNLOADS_DIR,
  activeSkip,
  downloadId,
  refreshSkipTimes,
  removeWatchedDownloads,
} from '../../downloads';
import {resolveEpisodeEmbed} from '../../api/anisaturn';
import {errorMessage} from '../../lib/errors';
import {
  getAnimeDownloads,
  useAnimeLinks,
  useMarkWatched,
} from '../../queries/anilist';
import {useAuthStore} from '../../store/auth';
import {useLocalDownloads} from '../../store/downloads';
import {useSettingsStore} from '../../store/settings';
import {usePlaybackHydrated} from '../../hooks/usePlaybackHydrated';
import {usePlaybackStore} from '../../store/playback';
import {cursorPointer, useTheme} from '../../theme';
import type {AnimeListStatus} from '../../types/api';
import type {EpisodeStream} from '../../types/anilist';

interface EpisodePlayerProps {
  /** AniSaturn episode page; the client extracts the player iframe from it. */
  url: string;
  /** Direct MP4 of a local download; skips the embed resolution. */
  playUrl?: string;
  title: string;
  mediaId: number;
  /** AniList progress before opening this player. */
  progress: number;
  /** Episode currently being watched (1-based). */
  episode: number;
  /** CURRENT, PLANNING or REPEATING; preserves rewatches. */
  status: AnimeListStatus;
  /** Number of available episodes (for the picker). */
  episodes: number;
  /** AniSaturn anime URL without `/ep-N`. */
  episodeBase: string;
  onNext: (stream: EpisodeStream) => void;
  onClose: () => void;
}

export function EpisodePlayer({
  url,
  playUrl,
  title,
  mediaId,
  progress,
  episode,
  status,
  episodes,
  episodeBase,
  onNext,
  onClose,
}: EpisodePlayerProps) {
  const theme = useTheme();
  const anime = useAnimeLinks();
  const queryClient = useQueryClient();
  const markWatched = useMarkWatched();
  const offline = useAuthStore(state => state.offline);
  const localJobs = useLocalDownloads(state => state.jobs);
  const autoSkipIntro = useSettingsStore(state => state.autoSkipIntro);
  const autoSkipOutro = useSettingsStore(state => state.autoSkipOutro);
  const autoNextEpisode = useSettingsStore(state => state.autoNextEpisode);
  // Prefer the download id: if AniList renamed the title, the old position is
  // still stored under the id assigned when the file was downloaded.
  const localJob = playUrl
    ? localJobs.find(
        job =>
          job.playUrl === playUrl ||
          (job.title === title && job.episode === episode),
      )
    : undefined;
  const playbackKey = playUrl
    ? localJob?.id ?? downloadId(title, episode)
    : '';
  const playbackReady = usePlaybackHydrated();
  // Read once per file load (after hydration): subscribing would re-render
  // and reload the WebView every time the position is saved.
  const startAt = useMemo(
    () =>
      playbackReady && playUrl && playbackKey
        ? usePlaybackStore.getState().positions[playbackKey] ?? 0
        : 0,
    [playbackReady, playUrl, playbackKey],
  );
  const injectedScript = useMemo(
    () =>
      playUrl
        ? `${NO_POPUPS_JS}\n${FILL_LOCAL_VIDEO_JS}\n${buildLocalVideoJs(startAt)}`
        : NO_POPUPS_JS,
    [playUrl, startAt],
  );
  const lastPositionRef = useRef(0);
  const lastSavedAtRef = useRef(0);
  const savePlayback = useCallback(
    (seconds: number, force = false) => {
      if (!playUrl || !playbackKey || !Number.isFinite(seconds)) {
        return;
      }
      const localFile = playUrl.startsWith('file://');
      const stillDownloaded =
        !localFile ||
        useLocalDownloads.getState().jobs.some(job => job.id === playbackKey);
      if (!stillDownloaded) {
        return;
      }
      lastPositionRef.current = Math.max(0, Math.floor(seconds));
      const now = Date.now();
      if (!force && now - lastSavedAtRef.current < 30_000) {
        return;
      }
      lastSavedAtRef.current = now;
      usePlaybackStore.getState().save(playbackKey, lastPositionRef.current);
    },
    [playUrl, playbackKey],
  );
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(true);
  const [webviewLoading, setWebviewLoading] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [nextLoading, setNextLoading] = useState(false);
  const [nextError, setNextError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [activeSegment, setActiveSegment] = useState<{
    key: string;
    kind: 'intro' | 'outro' | 'recap';
    end: number;
  } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const cursorNone =
    Platform.OS === 'macos'
      ? ({cursor: 'none'} as unknown as ViewStyle)
      : undefined;
  const controlsOpacity = useRef(new Animated.Value(1)).current;
  const controlsVisibleRef = useRef(true);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webViewRef = useRef<ElementRef<typeof WebView>>(null);
  const positionRef = useRef(0);
  const autoSkippedRef = useRef<Set<'intro' | 'outro' | 'recap'>>(new Set());
  const nextTriggeredRef = useRef(false);
  const mouseEmitter = useMemo(() => {
    if (Platform.OS !== 'macos' || !NativeModules.MouseActivity) {
      return null;
    }
    return new NativeEventEmitter(NativeModules.MouseActivity);
  }, []);

  const hideControls = useCallback(() => {
    controlsVisibleRef.current = false;
    setControlsVisible(false);
    Animated.timing(controlsOpacity, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [controlsOpacity]);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
    }
    hideTimer.current = setTimeout(hideControls, 5000);
  }, [hideControls]);

  const showControls = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    if (!controlsVisibleRef.current) {
      controlsVisibleRef.current = true;
      setControlsVisible(true);
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
    scheduleHide();
  }, [controlsOpacity, scheduleHide]);

  const onActivity = useCallback(() => {
    if (fullscreen) {
      showControls();
    }
  }, [fullscreen, showControls]);

  // Native-driven opacity: stop it before the Animated.View detaches, or the
  // native side keeps emitting `onAnimatedValueUpdate` with no JS listeners.
  useLayoutEffect(
    () => () => {
      controlsOpacity.stopAnimation();
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
    },
    [controlsOpacity],
  );

  useEffect(() => {
    if (!fullscreen) {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      controlsOpacity.setValue(1);
      controlsVisibleRef.current = true;
      setControlsVisible(true);
      return;
    }

    showControls();
    return () => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
    };
  }, [fullscreen, controlsOpacity, showControls]);

  useEffect(() => {
    if (!fullscreen || !mouseEmitter) {
      return;
    }
    const subscription = mouseEmitter.addListener('mouseMoved', onActivity);
    return () => subscription.remove();
  }, [fullscreen, mouseEmitter, onActivity]);

  useEffect(() => {
    let cancelled = false;

    setResolving(true);
    setEmbedUrl(null);
    setError('');
    setNextError('');

    if (playUrl) {
      setEmbedUrl(playUrl);
      setResolving(false);
      // A local MP4 is rendered as a media document, which may never fire
      // onLoadEnd; don't leave the spinner on top of the video.
      setWebviewLoading(false);
      return () => {
        cancelled = true;
      };
    }

    resolveEpisodeEmbed(url)
      .then(resolvedUrl => {
        if (!cancelled) {
          setEmbedUrl(resolvedUrl);
          setWebviewLoading(true);
        }
      })
      .catch(reason => {
        if (!cancelled) {setError(errorMessage(reason));}
      })
      .finally(() => {
        if (!cancelled) {setResolving(false);}
      });

    return () => {
      cancelled = true;
    };
  }, [url, playUrl, attempt]);

  // A new file starts a new session; the old one was flushed by the cleanup.
  useEffect(() => {
    lastPositionRef.current = 0;
    lastSavedAtRef.current = 0;
  }, [playUrl]);

  // Flush the position when the player closes or switches episode.
  useEffect(
    () => () => {
      if (!playUrl || !playbackKey) {
        return;
      }
      // A watched download may have just been deleted by "next"; don't
      // resurrect its position after removeWatchedDownloads cleared it.
      const localFile = playUrl.startsWith('file://');
      const stillDownloaded =
        !localFile ||
        useLocalDownloads.getState().jobs.some(job => job.id === playbackKey);
      const position = lastPositionRef.current;
      if (stillDownloaded && position > 0) {
        usePlaybackStore.getState().save(playbackKey, position);
      }
    },
    [playUrl, playbackKey],
  );

  const updateSkipButton = useCallback(
    (seconds: number) => {
      if (!playbackKey) {
        setActiveSegment(null);
        return;
      }
      const job = useLocalDownloads
        .getState()
        .jobs.find(item => item.id === playbackKey);
      setActiveSegment(previous => {
        const next = activeSkip(job?.skip, seconds);
        if (!next) {
          return previous === null ? previous : null;
        }
        if (
          previous?.key === playbackKey &&
          previous.kind === next.kind &&
          previous.end === next.end
        ) {
          return previous;
        }
        return {key: playbackKey, kind: next.kind, end: next.end};
      });
    },
    [playbackKey],
  );

  const seekTo = useCallback((seconds: number) => {
    const target = Math.max(0, Number(seconds.toFixed(3)));
    lastPositionRef.current = target;
    setActiveSegment(null);
    webViewRef.current?.injectJavaScript(
      `(function(){var v=document.querySelector('video'); if(v){v.currentTime=${target};}})(); true;`,
    );
  }, []);

  useEffect(() => {
    positionRef.current = 0;
    autoSkippedRef.current.clear();
    nextTriggeredRef.current = false;
    setActiveSegment(null);
  }, [playUrl, playbackKey]);

  // Skip data can arrive after the player is already paused in the intro.
  useEffect(() => {
    updateSkipButton(positionRef.current);
  }, [localJobs, updateSkipButton]);

  const openInBrowser = () => {
    Linking.openURL(playUrl ?? url).catch(() => {});
  };

  const localPlayUrl = (target: number): string | undefined =>
    localJobs.find(
      job =>
        job.mediaId === mediaId &&
        job.episode === target &&
        job.status === 'done' &&
        Boolean(job.playUrl),
    )?.playUrl;

  const handleNext = async () => {
    if (nextLoading) return;

    setNextLoading(true);
    setNextError('');
    // Rewatching an older downloaded episode must not lower the AniList
    // progress: mark the furthest episode between the current progress and the
    // one being watched.
    const newProgress = Math.max(progress, episode);
    const nextEpisode = newProgress + 1;
    const nextStatus: 'CURRENT' | 'REPEATING' =
      status === 'REPEATING' ? 'REPEATING' : 'CURRENT';

    // Saving the progress must never block watching the next episode: AniList
    // (or the network) can fail, while the stream link is still valid.
    try {
      if (!offline) {
        await markWatched.mutateAsync({
          mediaId,
          progress: newProgress,
          status: nextStatus,
        });
      }
    } catch (saveFailure) {
      setNextError(
        `Episodio successivo aperto, ma il progresso non è stato salvato su AniList: ${errorMessage(saveFailure)}`,
      );
    }

    try {
      // Prefer an already-downloaded next episode; the stream is the fallback.
      const [result, downloads] = await Promise.all([
        offline ? Promise.resolve(null) : anime.refetch().catch(() => null),
        offline
          ? Promise.resolve([])
          : getAnimeDownloads(queryClient, title).catch(() => []),
      ]);
      const entry = result?.data?.[title];
      const nextBase =
        entry?.episodeBase || episodeBase || url.replace(/\/ep-\d+\/?$/, '');
      const nextEpisodes = entry?.episodes ?? episodes;
      const downloaded = downloads.find(
        job =>
          job.episode === nextEpisode &&
          job.status === 'done' &&
          Boolean(job.playUrl),
      );
      const downloadedUrl = localPlayUrl(nextEpisode) ?? downloaded?.playUrl;

      if (downloadedUrl) {
        onNext({
          title,
          url: nextBase ? `${nextBase}/ep-${nextEpisode}` : '',
          mediaId,
          progress: newProgress,
          episode: nextEpisode,
          status: nextStatus,
          mode: 'file',
          playUrl: downloadedUrl,
          episodes: nextEpisodes,
          episodeBase: nextBase,
        });
        void removeWatchedDownloads(title, episode, mediaId);
        return;
      }

      if (offline) {
        setNextError('Episodio successivo non scaricato.');
        return;
      }

      const nextUrl = entry?.link[0] ?? (nextBase ? `${nextBase}/ep-${nextEpisode}` : '');
      if (!nextUrl) {
        setNextError(
          'Episodio segnato come visto, ma il successivo non è ancora disponibile.',
        );
        return;
      }

      onNext({
        title,
        url: nextUrl,
        mediaId,
        progress: newProgress,
        episode: nextEpisode,
        status: nextStatus,
        mode: 'stream',
        episodes: nextEpisodes,
        episodeBase: nextBase,
      });
      void removeWatchedDownloads(title, episode, mediaId);
    } catch (nextFailure) {
      setNextError(errorMessage(nextFailure));
    } finally {
      setNextLoading(false);
    }
  };

  const handleNextRef = useRef(handleNext);
  handleNextRef.current = handleNext;

  const triggerNext = useCallback(() => {
    if (nextTriggeredRef.current) {
      return;
    }
    nextTriggeredRef.current = true;
    void handleNextRef.current();
  }, []);

  const skipSegment = useCallback(
    (segment: {kind: 'intro' | 'outro' | 'recap'; end: number}) => {
      seekTo(segment.end);
      if (segment.kind === 'outro' && autoNextEpisode) {
        triggerNext();
      }
    },
    [autoNextEpisode, seekTo, triggerNext],
  );

  useEffect(() => {
    if (!activeSegment || activeSegment.key !== playbackKey) {
      return;
    }
    const already = autoSkippedRef.current.has(activeSegment.kind);
    if (activeSegment.kind === 'intro' && autoSkipIntro && !already) {
      autoSkippedRef.current.add('intro');
      skipSegment(activeSegment);
    } else if (
      activeSegment.kind === 'outro' &&
      autoSkipOutro &&
      !already
    ) {
      autoSkippedRef.current.add('outro');
      skipSegment(activeSegment);
    }
  }, [activeSegment, autoSkipIntro, autoSkipOutro, playbackKey, skipSegment]);

  /** Jump to any episode; a downloaded target wins over the stream. */
  const goToEpisode = async (target: number) => {
    if (
      nextLoading ||
      target < 1 ||
      (episodes > 0 && target > episodes) ||
      target === episode
    ) {
      setPickerOpen(false);
      return;
    }

    setPickerOpen(false);
    setNextLoading(true);
    setNextError('');
    const base = episodeBase || url.replace(/\/ep-\d+\/?$/, '');

    try {
      const downloads = offline
        ? []
        : await getAnimeDownloads(queryClient, title).catch(() => []);
      const downloaded = downloads.find(
        job =>
          job.episode === target &&
          job.status === 'done' &&
          Boolean(job.playUrl),
      );
      const downloadedUrl = localPlayUrl(target) ?? downloaded?.playUrl;

      if (downloadedUrl) {
        onNext({
          title,
          url: base ? `${base}/ep-${target}` : '',
          mediaId,
          progress,
          episode: target,
          status,
          mode: 'file',
          playUrl: downloadedUrl,
          episodes,
          episodeBase: base,
        });
        return;
      }

      if (offline) {
        setNextError('Episodio non scaricato.');
        return;
      }

      if (!base) {
        setNextError('Link episodio non disponibile.');
        return;
      }

      onNext({
        title,
        url: `${base}/ep-${target}`,
        mediaId,
        progress,
        episode: target,
        status,
        mode: 'stream',
        episodes,
        episodeBase: base,
      });
    } catch (failure) {
      setNextError(errorMessage(failure));
    } finally {
      setNextLoading(false);
    }
  };

  const loading =
    resolving ||
    (Boolean(playUrl) && !playbackReady) ||
    (Boolean(embedUrl) && !playUrl && webviewLoading);

  return (
    <SafeAreaView
      accessibilityViewIsModal
      onPointerMove={onActivity}
      onTouchStart={onActivity}
      style={[
        styles.root,
        fullscreen && !controlsVisible && cursorNone,
        Platform.OS === 'android' && {paddingTop: StatusBar.currentHeight ?? 0},
      ]}>
      {!fullscreen ? (
        <>
          <View style={styles.bar}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Schermo intero"
          onPress={() => setFullscreen(true)}
          style={cursorPointer}>
          <Text pointerEvents="none" style={styles.action}>⛶</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={openInBrowser}
          style={cursorPointer}>
          <Text pointerEvents="none" style={[styles.action, {color: theme.colors.accent}]}>
            Browser
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Chiudi"
          onPress={onClose}
          style={cursorPointer}>
          <Text pointerEvents="none" style={styles.action}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          disabled={episode <= 1 || nextLoading}
          onPress={() => goToEpisode(episode - 1)}
          style={episode <= 1 ? undefined : cursorPointer}>
          <Text
            pointerEvents="none"
            style={[
              styles.controlText,
              {color: theme.colors.accent, opacity: episode <= 1 ? 0.4 : 1},
            ]}>
            ‹ Prec.
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scegli episodio"
          onPress={() => setPickerOpen(true)}
          style={[styles.episodeButton, cursorPointer]}>
          <Text pointerEvents="none" style={styles.controlText}>
            Ep. {episode}
            {episodes > 0 ? ` / ${episodes}` : ''}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Prossimo episodio"
          disabled={nextLoading}
          onPress={handleNext}
          style={nextLoading ? undefined : cursorPointer}>
          <Text
            pointerEvents="none"
            style={[
              styles.controlText,
              {color: theme.colors.accent, opacity: nextLoading ? 0.6 : 1},
            ]}>
            {nextLoading ? '…' : 'Pross. ›'}
          </Text>
        </Pressable>
        {playUrl ? <Text style={styles.keyHint}>Spazio · ←/→ 5s</Text> : null}
      </View>
        </>
      ) : null}

      {nextError && !fullscreen ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{nextError}</Text>
        </View>
      ) : null}

      <View style={styles.video}>
        {embedUrl && (!playUrl || playbackReady) ? (
          <WebView
            ref={webViewRef}
            source={{uri: embedUrl}}
            style={styles.webview}
            userAgent={ANISATURN_USER_AGENT}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            allowFileAccess={Boolean(playUrl?.startsWith('file://'))}
            allowFileAccessFromFileURLs={Boolean(playUrl?.startsWith('file://'))}
            allowingReadAccessToURL={
              playUrl?.startsWith('file://')
                ? encodeURI(`file://${DOWNLOADS_DIR}`)
                : undefined
            }
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo
            setSupportMultipleWindows={false}
            javaScriptCanOpenWindowsAutomatically={false}
            onShouldStartLoadWithRequest={request =>
              playUrl ? true : isAllowedEmbedRequest(request.url, embedUrl ?? '')
            }
            injectedJavaScriptBeforeContentLoaded={NO_POPUPS_JS}
            injectedJavaScript={injectedScript}
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
            injectedJavaScriptForMainFrameOnly={false}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            onLoadStart={() => setWebviewLoading(true)}
            onLoadEnd={() => setWebviewLoading(false)}
            onError={event => {
              setWebviewLoading(false);
              setError(
                event.nativeEvent.description ??
                  'Impossibile caricare il player.',
              );
            }}
            onHttpError={event => {
              setWebviewLoading(false);
              setError(`HTTP ${event.nativeEvent.statusCode}`);
            }}
            onMessage={event => {
              try {
                const payload = JSON.parse(event.nativeEvent.data) as {
                  type?: string;
                  value?: boolean | number;
                  final?: boolean;
                };
                if (payload.type === 'player-fullscreen') {
                  setFullscreen(Boolean(payload.value));
                } else if (
                  payload.type === 'player-progress' &&
                  typeof payload.value === 'number'
                ) {
                  positionRef.current = payload.value;
                  savePlayback(payload.value, Boolean(payload.final));
                  updateSkipButton(payload.value);
                } else if (payload.type === 'player-ended') {
                  if (autoNextEpisode) {
                    triggerNext();
                  }
                } else if (
                  payload.type === 'player-duration' &&
                  typeof payload.value === 'number'
                ) {
                  const job = useLocalDownloads
                    .getState()
                    .jobs.find(item => item.id === playbackKey);
                  if (
                    playbackKey &&
                    job &&
                    (!job.skip || job.skip.status === 'error')
                  ) {
                    void refreshSkipTimes(job.id, {
                      duration: payload.value,
                    });
                  }
                }
              } catch {
                // Other injected scripts may post non-JSON messages.
              }
            }}
          />
        ) : null}

        {playUrl && activeSegment && activeSegment.key === playbackKey ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              activeSegment.kind === 'intro'
                ? 'Skip intro'
                : activeSegment.kind === 'outro'
                  ? 'Skip outro'
                  : 'Skip recap'
            }
            onPress={() => skipSegment(activeSegment)}
            style={[styles.skipButton, cursorPointer]}>
            <Text pointerEvents="none" style={styles.skipText}>
              {activeSegment.kind === 'intro'
                ? 'Skip intro'
                : activeSegment.kind === 'outro'
                  ? 'Skip outro'
                  : 'Skip recap'}
            </Text>
          </Pressable>
        ) : null}

        {loading ? (
          <View pointerEvents="none" style={styles.center}>
            <ActivityIndicator color={theme.colors.accent} size="large" />
            {resolving ? (
              <Text style={styles.loadingText}>Preparazione del player…</Text>
            ) : null}
          </View>
        ) : null}

        {error && !resolving ? (
          <View style={[styles.center, styles.errorOverlay]}>
            <Text style={styles.error}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setAttempt(value => value + 1)}
              style={cursorPointer}>
              <Text pointerEvents="none" style={[styles.action, {color: theme.colors.accent}]}>
                Riprova
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={openInBrowser}
              style={cursorPointer}>
              <Text pointerEvents="none" style={[styles.action, {color: theme.colors.accent}]}>
                Apri nel browser
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={cursorPointer}>
              <Text pointerEvents="none" style={styles.action}>Chiudi</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {fullscreen ? (
        <Animated.View
          pointerEvents={controlsVisible ? 'box-none' : 'none'}
          style={[StyleSheet.absoluteFill, {opacity: controlsOpacity}]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Prossimo episodio"
            disabled={nextLoading}
            onPress={handleNext}
            style={[
              styles.fsNext,
              nextLoading ? styles.fsNextLoading : cursorPointer,
            ]}>
            <Text pointerEvents="none" style={styles.fsNextText}>
              {nextLoading ? '…' : '→'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Esci da schermo intero"
            onPress={() => setFullscreen(false)}
            style={[styles.fsExit, cursorPointer]}>
            <Text pointerEvents="none" style={styles.fsExitText}>✕</Text>
          </Pressable>
          {nextError ? <Text style={styles.fsError}>{nextError}</Text> : null}
        </Animated.View>
      ) : null}

      {fullscreen && !controlsVisible && cursorNone ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, cursorNone]}
        />
      ) : null}

      {pickerOpen ? (
        <EpisodePicker
          current={episode}
          total={episodes || Math.max(episode, progress + 1)}
          onSelect={goToEpisode}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

function EpisodePicker({
  current,
  total,
  onSelect,
  onClose,
}: {
  current: number;
  total: number;
  onSelect: (episode: number) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const numbers = Array.from({length: Math.max(1, total)}, (_, index) => index + 1);

  return (
    <View style={[StyleSheet.absoluteFill, styles.pickerOverlay]} accessibilityViewIsModal>
      <Card style={styles.pickerCard}>
        <Text style={[styles.pickerEyebrow, {color: theme.colors.accent}]}>
          Episodi
        </Text>
        <Text style={[styles.pickerTitle, {color: theme.colors.ink}]}>
          Scegli episodio
        </Text>
        <Text style={[styles.pickerHint, {color: theme.colors.muted}]}>
          Episodio {current} di {total}
        </Text>
        <ScrollView style={styles.pickerScroll} contentContainerStyle={styles.pickerGrid}>
          {numbers.map(number => {
            const selected = number === current;
            return (
              <Pressable
                key={number}
                accessibilityRole="button"
                accessibilityState={{selected}}
                onPress={() => onSelect(number)}
                style={[
                  styles.pickerNumber,
                  cursorPointer,
                  {
                    borderColor: selected
                      ? theme.colors.accent
                      : theme.colors.line,
                    backgroundColor: selected
                      ? theme.colors.accent
                      : theme.colors.card,
                  },
                ]}>
                <Text
                  pointerEvents="none"
                  style={[
                    styles.pickerNumberText,
                    {
                      color: selected
                        ? theme.colors.onAccent
                        : theme.colors.ink2,
                    },
                  ]}>
                  {number}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Button label="Chiudi" variant="ghost" onPress={onClose} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    backgroundColor: '#000',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#0b1420',
  },
  title: {flex: 1, fontSize: 13.5, fontWeight: '600', color: '#e8f0fc'},
  keyHint: {fontSize: 11, fontWeight: '600', color: '#93a9c9'},
  action: {fontSize: 13, fontWeight: '600', color: '#e8f0fc'},
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#0b1420',
    borderBottomWidth: 1,
    borderBottomColor: '#152238',
  },
  controlText: {fontSize: 12.5, fontWeight: '600', color: '#e8f0fc'},
  episodeButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#24344d',
  },
  notice: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'rgba(229, 72, 77, 0.16)',
  },
  noticeText: {fontSize: 12, color: '#ff8f95'},
  video: {flex: 1},
  webview: {flex: 1, backgroundColor: '#000'},
  skipButton: {
    position: 'absolute',
    left: 16,
    bottom: '25%',
    zIndex: 60,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  skipText: {
    color: '#fff',
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  fsNext: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 52,
  },
  fsNextLoading: {opacity: 0.6},
  fsNextText: {color: '#fff', fontSize: 16, fontWeight: '700', lineHeight: 18},
  fsExit: {
    position: 'absolute',
    top: 10,
    right: 42,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 52,
  },
  fsExitText: {color: '#fff', fontSize: 13},
  fsError: {
    position: 'absolute',
    top: 44,
    left: 20,
    right: 20,
    color: '#ff8f95',
    textAlign: 'center',
    fontSize: 12.5,
    zIndex: 51,
  },
  pickerOverlay: {
    zIndex: 60,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: 'rgba(4, 9, 18, 0.65)',
  },
  pickerCard: {width: '100%', maxWidth: 520, maxHeight: '82%', gap: 10},
  pickerEyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  pickerTitle: {fontSize: 18, fontWeight: '700', letterSpacing: -0.3},
  pickerHint: {fontSize: 12},
  pickerScroll: {maxHeight: 420, flexShrink: 1},
  pickerGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4},
  pickerNumber: {
    width: 46,
    height: 42,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerNumberText: {fontSize: 13.5, fontWeight: '700'},
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {fontSize: 12.5, color: '#93a9c9'},
  errorOverlay: {backgroundColor: 'rgba(0, 0, 0, 0.82)'},
  error: {fontSize: 13, color: '#ff8f95', textAlign: 'center'},
});
