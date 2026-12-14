import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  Text,
  View,
} from 'react-native';
import {
  downloadId,
  refreshSkipTimes,
  removeWatchedDownloads,
  skipDeps,
} from '../../downloads';
import {
  createPlayerSession,
  type PlayerSession,
  type PlayerSessionState,
} from './playerSession';
import {createEpisodeNavigator} from './episodeNavigator';
import type {ActiveSkip} from '../../downloads/skip';
import {errorMessage} from '../../lib/errors';
import {useAnimeLinks, useMarkWatched} from '../../queries/anilist';
import {resolveEpisodeSource} from '../../api/anilist';
import {useAuthStore} from '../../store/auth';
import {useLocalDownloads} from '../../store/downloads';
import {usePlaybackHydrated} from '../../hooks/usePlaybackHydrated';
import {
  readPosition,
  savePosition as persistPosition,
} from '../../downloads/positions';
import {cursorNone, cursorPointer, playerColors} from '../../theme';
import type {AnimeListStatus} from '../../types/api';
import type {EpisodeStream} from '../../types/anilist';
import {EpisodePicker} from './EpisodePicker';
import {FullscreenChrome} from './FullscreenChrome';
import {PlayerToolbar} from './PlayerToolbar';
import {PlayerWebView, type PlayerWebViewRef} from './PlayerWebView';
import {FadeIn} from '../ui/FadeIn';
import {
  FILL_LOCAL_VIDEO_JS,
  NO_POPUPS_JS,
  buildLocalVideoJs,
} from './playerScripts';
import {useEmbedResolution} from './useEmbedResolution';
import {usePlayerChrome} from './usePlayerChrome';
import {styles} from './playerStyles';

interface EpisodePlayerProps {
  /** Source episode page; resolved to the player by the client/server. */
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
  /** Source anime URL without the episode part. */
  episodeBase: string;
  /** AniList release year, used to resolve AnimeUnity episodes. */
  year?: number | null;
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
  year,
  onNext,
  onClose,
}: EpisodePlayerProps) {
  const anime = useAnimeLinks();
  const markWatched = useMarkWatched();
  const offline = useAuthStore(state => state.offline);
  const localJobs = useLocalDownloads(state => state.jobs);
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
  const isLocalFile = Boolean(playUrl?.startsWith('file://'));
  // Read once per file load (after hydration): subscribing would re-render
  // and reload the WebView every time the position is saved.
  const startAt = useMemo(
    () =>
      playbackReady && playUrl && playbackKey ? readPosition(playbackKey) : 0,
    [playbackReady, playUrl, playbackKey],
  );

  const {embedUrl, embedHeaders, directMedia, resolving, webviewLoading, error, attempt, setError, setWebviewLoading, retry} =
    useEmbedResolution(url, playUrl);

  const injectedScript = useMemo(
    () => {
      if (playUrl) {
        return `${NO_POPUPS_JS}\n${FILL_LOCAL_VIDEO_JS}\n${
          isLocalFile ? buildLocalVideoJs(startAt) : ''
        }`;
      }
      // The HLS playlist is also a media document: fill the view and keyboard.
      if (directMedia) {
        return `${NO_POPUPS_JS}\n${FILL_LOCAL_VIDEO_JS}`;
      }
      return NO_POPUPS_JS;
    },
    [directMedia, isLocalFile, playUrl, startAt],
  );
  const [nextLoading, setNextLoading] = useState(false);
  const [nextError, setNextError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [activeSegment, setActiveSegment] = useState<ActiveSkip | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const webViewRef = useRef<PlayerWebViewRef>(null);
  const sessionRef = useRef<PlayerSession | null>(null);
  const {controlsOpacity, controlsVisible, onActivity} =
    usePlayerChrome(fullscreen);

  const seekInPlayer = useCallback((seconds: number) => {
    const target = Math.max(0, Number(seconds.toFixed(3)));
    webViewRef.current?.injectJavaScript(
      `(function(){var v=document.querySelector('video'); if(v){v.currentTime=${target};}})(); true;`,
    );
  }, []);
  const savePosition = useCallback((key: string, seconds: number) => {
    persistPosition(key, seconds);
  }, []);
  const refreshSkipFor = useCallback((id: string, duration?: number) => {
    void refreshSkipTimes(id, skipDeps, {duration});
  }, []);
  const onSessionState = useCallback((state: PlayerSessionState) => {
    setActiveSegment(state.activeSegment);
  }, []);

  useEffect(() => {
    setNextError('');
  }, [url, playUrl, attempt]);

  // A new file starts a new session; clear the previous skip button.
  useEffect(() => {
    setActiveSegment(null);
  }, [playUrl, playbackKey]);

  const openInBrowser = () => {
    Linking.openURL(playUrl ?? url).catch(() => {});
  };

  const createNavigator = () =>
    createEpisodeNavigator({
      context: {
        title,
        mediaId,
        progress,
        episode,
        status,
        episodes,
        episodeBase,
        year,
        url,
        offline,
      },
      effects: {
        markWatched: async input => {
          await markWatched.mutateAsync(input);
        },
        refetchEntry: async entryTitle => {
          const result = await anime.refetch();
          return result.data?.[entryTitle];
        },
        removeWatched: current =>
          void removeWatchedDownloads(title, current, mediaId),
        resolveEpisodeUrl: episode =>
          resolveEpisodeSource(title, episode, year),
      },
    });

  const handleNext = async () => {
    if (nextLoading) return;

    setNextLoading(true);
    setNextError('');
    const navigator = createNavigator();

    try {
      const result = await navigator.next();
      if ('error' in result) {
        setNextError(result.error);
        return;
      }
      if (result.warning) {
        setNextError(result.warning);
      }
      onNext(result.plan);
    } catch (nextFailure) {
      setNextError(errorMessage(nextFailure));
    } finally {
      setNextLoading(false);
    }
  };

  const handleNextRef = useRef(handleNext);
  handleNextRef.current = handleNext;

  const requestNext = useCallback(() => {
    void handleNextRef.current();
  }, []);

  // The session is local-file only: iframe streams and server-hosted MP4 have
  // no injected progress, so there is nothing to resume or skip.
  useEffect(() => {
    if (!isLocalFile || !playbackKey || !playbackReady) {
      sessionRef.current = null;
      return;
    }
    const session = createPlayerSession({
      playbackKey,
      startAt,
      effects: {
        seek: seekInPlayer,
        savePlayback: savePosition,
        refreshSkip: refreshSkipFor,
        next: requestNext,
      },
      onState: onSessionState,
    });
    sessionRef.current = session;
    return () => {
      session.dispose();
      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
    };
  }, [
    isLocalFile,
    playbackKey,
    playbackReady,
    startAt,
    seekInPlayer,
    savePosition,
    refreshSkipFor,
    requestNext,
    onSessionState,
  ]);

  // Skip data can arrive after the player is already paused in the intro.
  useEffect(() => {
    sessionRef.current?.refresh();
  }, [localJobs]);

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
    const navigator = createNavigator();

    try {
      const result = await navigator.open(target);
      if ('error' in result) {
        setNextError(result.error);
        return;
      }
      onNext(result.plan);
    } catch (failure) {
      setNextError(errorMessage(failure));
    } finally {
      setNextLoading(false);
    }
  };

  const onPlayerMessage = useCallback((data: string) => {
    try {
      const payload = JSON.parse(data) as {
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
        sessionRef.current?.onProgress(
          payload.value,
          Boolean(payload.final),
        );
      } else if (payload.type === 'player-ended') {
        sessionRef.current?.onEnded();
      } else if (
        payload.type === 'player-duration' &&
        typeof payload.value === 'number'
      ) {
        sessionRef.current?.onDuration(payload.value);
      }
    } catch {
      // Other injected scripts may post non-JSON messages.
    }
  }, []);

  const loading =
    resolving ||
    (Boolean(playUrl) && !playbackReady) ||
    (Boolean(embedUrl) &&
      !playUrl &&
      !directMedia &&
      webviewLoading);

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
        <PlayerToolbar
          title={title}
          episode={episode}
          episodes={episodes}
          nextLoading={nextLoading}
          hasLocalFile={Boolean(playUrl)}
          onFullscreen={() => setFullscreen(true)}
          onOpenBrowser={openInBrowser}
          onClose={onClose}
          onPrev={() => {
            void goToEpisode(episode - 1);
          }}
          onNext={handleNext}
          onPick={() => setPickerOpen(true)}
        />
      ) : null}

      {nextError && !fullscreen ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{nextError}</Text>
        </View>
      ) : null}

      <View style={styles.video}>
        {embedUrl && (!playUrl || playbackReady) ? (
          <PlayerWebView
            webViewRef={webViewRef}
            embedUrl={embedUrl}
            embedHeaders={embedHeaders}
            playUrl={playUrl}
            direct={directMedia}
            injectedScript={injectedScript}
            onLoadStart={() => setWebviewLoading(true)}
            onLoadEnd={() => setWebviewLoading(false)}
            onError={description => {
              setWebviewLoading(false);
              setError(description ?? 'Impossibile caricare il player.');
            }}
            onHttpError={status => {
              setWebviewLoading(false);
              setError(`HTTP ${status}`);
            }}
            onMessage={onPlayerMessage}
          />
        ) : null}

        {playUrl && activeSegment ? (
          <FadeIn style={styles.skipWrap} offset={6} scaleFrom={0.96}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                activeSegment.kind === 'intro'
                  ? 'Skip intro'
                  : activeSegment.kind === 'outro'
                    ? 'Skip outro'
                    : 'Skip recap'
              }
              onPress={() => sessionRef.current?.skip()}
              style={[styles.skipButton, cursorPointer]}>
              <Text pointerEvents="none" style={styles.skipText}>
                {activeSegment.kind === 'intro'
                  ? 'Skip intro'
                  : activeSegment.kind === 'outro'
                    ? 'Skip outro'
                    : 'Skip recap'}
              </Text>
            </Pressable>
          </FadeIn>
        ) : null}

        {loading ? (
          <View pointerEvents="none" style={styles.center}>
            <ActivityIndicator color={playerColors.accent} size="large" />
            {resolving ? (
              <Text style={styles.loadingText}>Preparazione del player…</Text>
            ) : null}
          </View>
        ) : null}

        {error && !resolving ? (
          <FadeIn style={[styles.center, styles.errorOverlay]} offset={0} scaleFrom={0.98}>
            <Text style={styles.error}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={retry}
              style={cursorPointer}>
              <Text
                pointerEvents="none"
                style={[styles.action, {color: playerColors.accent}]}>
                Riprova
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={openInBrowser}
              style={cursorPointer}>
              <Text
                pointerEvents="none"
                style={[styles.action, {color: playerColors.accent}]}>
                Apri nel browser
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={cursorPointer}>
              <Text pointerEvents="none" style={styles.action}>
                Chiudi
              </Text>
            </Pressable>
          </FadeIn>
        ) : null}
      </View>

      {fullscreen ? (
        <FullscreenChrome
          controlsOpacity={controlsOpacity}
          controlsVisible={controlsVisible}
          nextLoading={nextLoading}
          nextError={nextError}
          onNext={handleNext}
          onExit={() => setFullscreen(false)}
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
