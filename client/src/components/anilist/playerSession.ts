import {activeSkip} from '../../downloads';
import {useLocalDownloads} from '../../store/downloads';
import {useSettingsStore} from '../../store/settings';
import type {ActiveSkip} from '../../downloads/skipTimes';

const SAVE_INTERVAL_MS = 30_000;
const END_TOLERANCE_SECONDS = 0.5;

export interface PlayerSessionState {
  activeSegment: ActiveSkip | null;
}

export interface PlayerSessionEffects {
  seek: (seconds: number) => void;
  savePlayback: (key: string, seconds: number) => void;
  refreshSkip: (id: string, duration?: number) => void;
  next: () => void;
}

export interface PlayerSessionOptions {
  playbackKey: string;
  startAt: number;
  effects: PlayerSessionEffects;
  onState: (state: PlayerSessionState) => void;
}

export interface PlayerSession {
  /** A progress event from the injected player script. */
  onProgress: (seconds: number, final?: boolean) => void;
  /** The video reached the end. */
  onEnded: () => void;
  /** The player reported the real video duration. */
  onDuration: (seconds: number) => void;
  /** Re-evaluate the current segment (skip data may have arrived late). */
  refresh: () => void;
  /** The user pressed the Skip button. */
  skip: () => void;
  /** Flush the last position when the player closes or changes episode. */
  dispose: () => void;
}

function sameSegment(a: ActiveSkip | null, b: ActiveSkip | null): boolean {
  return (
    a === b ||
    (a !== null && b !== null && a.kind === b.kind && a.end === b.end)
  );
}

/**
 * Playback rules for one local file: resume position, save cadence, skip
 * segments, auto-skip and auto-next. The view forwards player events and
 * executes the injected effects; the WebView stays outside this module.
 */
export function createPlayerSession({
  playbackKey,
  startAt,
  effects,
  onState,
}: PlayerSessionOptions): PlayerSession {
  let position = Number.isFinite(startAt) ? Math.max(0, startAt) : 0;
  let lastSavedAt = 0;
  let activeSegment: ActiveSkip | null = null;
  let nextTriggered = false;
  const autoSkipped = new Set<ActiveSkip['kind']>();

  const currentJob = () =>
    useLocalDownloads.getState().jobs.find(job => job.id === playbackKey);

  function emit(segment: ActiveSkip | null): void {
    if (sameSegment(activeSegment, segment)) {
      return;
    }
    activeSegment = segment;
    onState({activeSegment});
  }

  function save(force: boolean): void {
    if (position <= 0 || !currentJob()) {
      return;
    }
    const now = Date.now();
    if (!force && now - lastSavedAt < SAVE_INTERVAL_MS) {
      return;
    }
    lastSavedAt = now;
    effects.savePlayback(playbackKey, position);
  }

  function autoNext(): void {
    if (nextTriggered || !useSettingsStore.getState().autoNextEpisode) {
      return;
    }
    nextTriggered = true;
    effects.next();
  }

  function applySkip(segment: ActiveSkip): void {
    position = segment.end;
    effects.seek(segment.end);
    emit(null);
    if (segment.kind === 'outro') {
      autoNext();
    }
  }

  function canAutoSkip(segment: ActiveSkip): boolean {
    if (autoSkipped.has(segment.kind)) {
      return false;
    }
    const settings = useSettingsStore.getState();
    if (segment.kind === 'intro') {
      return settings.autoSkipIntro;
    }
    if (segment.kind === 'outro') {
      return settings.autoSkipOutro;
    }
    return false;
  }

  function evaluate(): void {
    const segment = activeSkip(currentJob()?.skip, position);
    if (segment && canAutoSkip(segment)) {
      autoSkipped.add(segment.kind);
      applySkip(segment);
      return;
    }
    emit(segment);
  }

  function onProgress(seconds: number, final = false): void {
    if (!Number.isFinite(seconds)) {
      return;
    }
    position = Math.max(0, seconds);
    save(final);
    evaluate();
  }

  function refresh(): void {
    evaluate();
  }

  function onEnded(): void {
    autoNext();
  }

  function onDuration(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return;
    }
    const job = currentJob();
    if (job && (!job.skip || job.skip.status === 'error')) {
      effects.refreshSkip(job.id, seconds);
    }
  }

  function skip(): void {
    if (!activeSegment) {
      return;
    }
    // Recompute the end from the current position so a manual skip uses the
    // same interval the view is showing.
    const segment = activeSkip(currentJob()?.skip, position) ?? activeSegment;
    if (segment.end <= position + END_TOLERANCE_SECONDS) {
      emit(null);
      return;
    }
    applySkip(segment);
  }

  function dispose(): void {
    save(true);
  }

  return {onProgress, onEnded, onDuration, refresh, skip, dispose};
}
