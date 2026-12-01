import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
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
import {fetchAnimeDownloads} from '../../../api/anilist';
import {Button} from '../../../components/ui/Button';
import {Card} from '../../../components/ui/Card';
import {
  DOWNLOADS_DIR,
  downloadId,
  removeWatchedDownloads,
  useLocalDownloads,
} from '../../../downloads/localDownloads';
import {resolveEpisodeEmbed} from '../../../lib/anisaturn';
import {errorMessage} from '../../../lib/errors';
import {useAnimeLinks, useMarkWatched} from '../../../queries/anilist';
import {useAuthStore} from '../../../store/auth';
import {usePlaybackStore} from '../../../store/playback';
import {cursorPointer, useTheme} from '../../../theme';
import type {AnimeDownload, AnimeListStatus} from '../../../types/api';

/** Same browser identity the server uses for AniSaturn. */
const ANISATURN_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36';

/** Disable popups, alerts and target=_blank links inside the player. */
const NO_POPUPS_JS = `
(function () {
  try {
    window.open = function () { return null; };
    window.alert = function () {};
    window.confirm = function () { return false; };
    window.prompt = function () { return null; };
    document.addEventListener('click', function (event) {
      var node = event.target;
      while (node && node !== document) {
        if (node.tagName === 'A' && node.target === '_blank') {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        node = node.parentNode;
      }
    }, true);
  } catch (error) {}
})();
(function () {
  function post(value) {
    try {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(
          JSON.stringify({type: 'player-fullscreen', value: value})
        );
      }
    } catch (error) {}
  }
  function leaveNative() {
    try { if (document.exitFullscreen) document.exitFullscreen(); } catch (error) {}
    try { if (document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch (error) {}
  }
  document.addEventListener('fullscreenchange', function () {
    if (document.fullscreenElement) { leaveNative(); post(true); }
  }, true);
  document.addEventListener('webkitfullscreenchange', function () {
    if (document.webkitFullscreenElement) { leaveNative(); post(true); }
  }, true);
  document.addEventListener('webkitbeginfullscreen', function (event) {
    try { if (event.target && event.target.webkitExitFullscreen) event.target.webkitExitFullscreen(); } catch (error) {}
    post(true);
  }, true);
})();
true;
`;

/**
 * A local MP4 is shown as a WebKit media document: the generated <video> has a
 * fixed ~700px size and ignores the view size. Force it to fill the WebView so
 * fullscreen covers the whole window (object-fit keeps the aspect ratio), and
 * wire the shortcuts the player advertises (space, arrows ±5s).
 */
const FILL_LOCAL_VIDEO_JS = `
(function () {
  function video() {
    return document.querySelector('video');
  }
  function fit() {
    try {
      var root = document.documentElement;
      var body = document.body;
      if (root) {
        root.style.margin = '0';
        root.style.width = '100%';
        root.style.height = '100%';
        root.style.background = '#000';
        root.style.overflow = 'hidden';
      }
      if (body) {
        body.style.margin = '0';
        body.style.width = '100%';
        body.style.height = '100%';
        body.style.background = '#000';
        body.style.overflow = 'hidden';
      }
      var player = video();
      if (player) {
        player.style.width = '100%';
        player.style.height = '100%';
        player.style.maxWidth = 'none';
        player.style.maxHeight = 'none';
        player.style.objectFit = 'contain';
        player.style.background = '#000';
      }
    } catch (error) {}
  }
  function focusPlayer() {
    try {
      var player = video();
      if (player) {
        player.setAttribute('tabindex', '0');
        player.focus();
      }
      window.focus();
    } catch (error) {}
  }
  function togglePlayback() {
    var player = video();
    if (!player) return;
    if (player.paused) {
      var started = player.play();
      if (started && started.catch) started.catch(function () {});
    } else {
      player.pause();
    }
  }
  function seek(delta) {
    var player = video();
    if (!player) return;
    var next = player.currentTime + delta;
    if (next < 0) next = 0;
    if (isFinite(player.duration) && next > player.duration) next = player.duration;
    player.currentTime = next;
  }
  document.addEventListener('keydown', function (event) {
    var key = event.key || event.code || '';
    if (key === ' ' || key === 'Spacebar' || key === 'Space') {
      event.preventDefault();
      event.stopPropagation();
      togglePlayback();
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Left' || key === 'Right') {
      event.preventDefault();
      event.stopPropagation();
      seek(key === 'ArrowRight' || key === 'Right' ? 5 : -5);
    }
  }, true);
  document.addEventListener('click', focusPlayer, true);
  fit();
  focusPlayer();
  document.addEventListener('DOMContentLoaded', function () { fit(); focusPlayer(); }, true);
  window.addEventListener('resize', fit);
  setTimeout(function () { fit(); focusPlayer(); }, 150);
})();
true;
`;

/** Resume support: seek to the saved position and report progress to RN. */
function buildLocalVideoJs(startAt: number): string {
  const start = Number.isFinite(startAt)
    ? Math.max(0, Math.floor(startAt))
    : 0;

  return `
(function () {
  var START_AT = ${start};
  function player() {
    return document.querySelector('video');
  }
  function report(final) {
    var video = player();
    if (!video) return;
    try {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'player-progress',
          value: video.currentTime,
          final: !!final
        }));
      }
    } catch (error) {}
  }
  function attach(video) {
    if (!video || video.getAttribute('data-resume-attached') === '1') return;
    video.setAttribute('data-resume-attached', '1');
    var last = 0;
    function send(final) {
      var now = Date.now();
      if (final || now - last >= 5000) {
        last = now;
        report(!!final);
      }
    }
    video.addEventListener('timeupdate', function () { send(false); });
    video.addEventListener('pause', function () { send(true); });
    video.addEventListener('seeked', function () { send(true); });
    video.addEventListener('ended', function () { send(true); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') send(true);
    });
    window.addEventListener('beforeunload', function () { send(true); });
  }
  function applyStart() {
    var video = player();
    if (!video) return;
    if (START_AT > 1) {
      var duration = video.duration;
      // Ignore a saved position that is basically the end of the video.
      if (!isFinite(duration) || START_AT < duration - 5) {
        try { video.currentTime = START_AT; } catch (error) {}
      }
    }
    attach(video);
  }
  var video = player();
  if (video) {
    if (video.readyState >= 1) {
      applyStart();
    } else {
      video.addEventListener('loadedmetadata', function () { applyStart(); });
    }
  } else {
    document.addEventListener('DOMContentLoaded', applyStart);
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      if (player()) {
        clearInterval(timer);
        applyStart();
      } else if (tries > 40) {
        clearInterval(timer);
      }
    }, 100);
  }
})();
true;
`;
}

/** Only the resolved /embed/ page may be loaded; every other navigation is dropped. */
function isAllowedEmbedRequest(requestUrl: string, embedUrl: string): boolean {
  if (requestUrl === 'about:blank') {return true;}
  if (/^(?:data|blob):/i.test(requestUrl)) {return true;}

  const allowed = /^https:\/\/([^/?#]+)(\/embed\/[^?#]*)/i.exec(embedUrl);
  if (!allowed) {return false;}
  const target = /^https:\/\/([^/?#]+)(\/embed\/[^?#]*)/i.exec(requestUrl);
  if (!target) {return false;}

  const trim = (value: string) => value.replace(/\/+$/, '');
  return (
    target[1].toLowerCase() === allowed[1].toLowerCase() &&
    trim(target[2]) === trim(allowed[2])
  );
}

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
  onNext: (stream: {
    title: string;
    url: string;
    mediaId: number;
    progress: number;
    episode: number;
    status: AnimeListStatus;
    mode: 'stream' | 'file';
    playUrl?: string;
    episodes: number;
    episodeBase: string;
  }) => void;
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
  const markWatched = useMarkWatched();
  const offline = useAuthStore(state => state.offline);
  const localJobs = useLocalDownloads(state => state.jobs);
  const playbackKey = playUrl ? downloadId(title, episode) : '';
  // Read once per file load: subscribing would re-render (and reload the
  // WebView) every time the position is saved.
  const startAt = useMemo(
    () =>
      playUrl && playbackKey
        ? usePlaybackStore.getState().positions[playbackKey] ?? 0
        : 0,
    [playUrl, playbackKey],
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
  const [pickerOpen, setPickerOpen] = useState(false);
  const cursorNone =
    Platform.OS === 'macos'
      ? ({cursor: 'none'} as unknown as ViewStyle)
      : undefined;
  const controlsOpacity = useRef(new Animated.Value(1)).current;
  const controlsVisibleRef = useRef(true);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
      const stillDownloaded = useLocalDownloads
        .getState()
        .jobs.some(job => job.id === playbackKey);
      const position = lastPositionRef.current;
      if (stillDownloaded && position > 0) {
        usePlaybackStore.getState().save(playbackKey, position);
      }
    },
    [playUrl, playbackKey],
  );

  const openInBrowser = () => {
    Linking.openURL(playUrl ?? url).catch(() => {});
  };

  const localPlayUrl = (target: number): string | undefined =>
    localJobs.find(
      job =>
        job.title === title &&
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
          ? Promise.resolve<AnimeDownload[]>([])
          : fetchAnimeDownloads(title).catch(() => []),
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
        void removeWatchedDownloads(title, episode);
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
      void removeWatchedDownloads(title, episode);
    } catch (nextFailure) {
      setNextError(errorMessage(nextFailure));
    } finally {
      setNextLoading(false);
    }
  };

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
      const downloads: AnimeDownload[] = offline
        ? []
        : await fetchAnimeDownloads(title).catch(() => []);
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

  const loading = resolving || (Boolean(embedUrl) && !playUrl && webviewLoading);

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
        {embedUrl ? (
          <WebView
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
                  savePlayback(payload.value, Boolean(payload.final));
                }
              } catch {
                // Other injected scripts may post non-JSON messages.
              }
            }}
          />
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
