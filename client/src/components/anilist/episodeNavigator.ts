import {errorMessage} from '../../lib/errors';
import {useLocalDownloads} from '../../store/downloads';
import type {AnimeListStatus, AnimeToWatch} from '../../types/api';
import type {EpisodeStream} from '../../types/anilist';
import type {LocalDownload} from '../../types/downloads';

const NEXT_MISSING = 'Nessun episodio successivo.';

export interface EpisodeNavigatorContext {
  title: string;
  mediaId: number;
  /** AniList progress before opening this player. */
  progress: number;
  /** Episode currently open. */
  episode: number;
  status: AnimeListStatus;
  episodes: number;
  year?: number | null;
  episodeBase: string;
  url: string;
  offline: boolean;
}

export interface EpisodeNavigatorEffects {
  markWatched: (input: {
    mediaId: number;
    progress: number;
    status: 'CURRENT' | 'REPEATING';
  }) => Promise<void>;
  refetchEntry: (title: string) => Promise<AnimeToWatch | undefined>;
  removeWatched: (episode: number) => void;
  /** Resolve an arbitrary episode for the active source (AnimeUnity). */
  resolveEpisodeUrl?: (episode: number) => Promise<string>;
}

export type NavigationResult =
  | {plan: EpisodeStream; warning?: string}
  | {error: string};

export interface EpisodeNavigator {
  next: () => Promise<NavigationResult>;
  open: (target: number) => Promise<NavigationResult>;
}

function localDownload(mediaId: number, episode: number): LocalDownload | undefined {
  return useLocalDownloads
    .getState()
    .jobs.find(
      job =>
        job.mediaId === mediaId &&
        job.episode === episode &&
        job.status === 'done' &&
        Boolean(job.playUrl),
    );
}

function makePlan(
  source: Omit<EpisodeStream, 'mode' | 'url' | 'playUrl'>,
  mode: EpisodeStream['mode'],
  url: string,
  playUrl?: string,
): EpisodeStream {
  return {...source, mode, url, ...(playUrl ? {playUrl} : {})};
}

function statusOf(value: string): AnimeListStatus {
  return value === 'REPEATING'
    ? 'REPEATING'
    : value === 'PLANNING'
      ? 'PLANNING'
      : 'CURRENT';
}

/** AnimeUnity episodes have no `ep-N` fallback: the resolver provides the id. */
function isAnimeUnity(value: string): boolean {
  return /animeunity\.(?:to|cv|co)/i.test(value);
}

/**
 * Resolve what to play for one episode: a local file or a stream. The module
 * owns progress arithmetic, rewatch monotonicity, the offline policy and the
 * local-file cleanup; the caller only renders the plan.
 */
export function createEpisodeNavigator({
  context,
  effects,
}: {
  context: EpisodeNavigatorContext;
  effects: EpisodeNavigatorEffects;
}): EpisodeNavigator {
  const base = (entry?: AnimeToWatch): string =>
    entry?.episodeBase ||
    context.episodeBase ||
    context.url.replace(/\/ep-\d+\/?$/, '');

  async function next(): Promise<NavigationResult> {
    const newProgress = Math.max(context.progress, context.episode);
    const nextEpisode = context.episode + 1;
    const nextStatus: 'CURRENT' | 'REPEATING' =
      context.status === 'REPEATING' ? 'REPEATING' : 'CURRENT';

    let warning: string | undefined;
    if (!context.offline) {
      try {
        await effects.markWatched({
          mediaId: context.mediaId,
          progress: newProgress,
          status: nextStatus,
        });
      } catch (error) {
        warning = `Episodio successivo aperto, ma il progresso non è stato salvato su AniList: ${errorMessage(error)}`;
      }
    }

    if (context.episodes > 0 && nextEpisode > context.episodes) {
      return {error: NEXT_MISSING};
    }

    let entry: AnimeToWatch | undefined;
    if (!context.offline) {
      entry = await effects
        .refetchEntry(context.title)
        .catch(() => undefined);
    }

    const nextBase = base(entry);
    const nextEpisodes = entry?.episodes ?? context.episodes;
    const downloadedUrl = localDownload(
      context.mediaId,
      nextEpisode,
    )?.playUrl;

    if (downloadedUrl) {
      const plan = makePlan(
        {
          title: context.title,
          mediaId: context.mediaId,
          progress: newProgress,
          episode: nextEpisode,
          status: nextStatus,
          episodes: nextEpisodes,
          year: context.year,
          episodeBase: nextBase,
        },
        'file',
        nextBase ? `${nextBase}/ep-${nextEpisode}` : '',
        downloadedUrl,
      );
      effects.removeWatched(context.episode);
      return warning ? {plan, warning} : {plan};
    }

    if (context.offline) {
      return {error: 'Episodio successivo non scaricato.'};
    }

    let nextUrl = entry?.link[0] ?? '';
    if (!nextUrl && effects.resolveEpisodeUrl) {
      nextUrl = await effects.resolveEpisodeUrl(nextEpisode).catch(() => '');
    }
    if (!nextUrl && nextBase && !isAnimeUnity(nextBase)) {
      nextUrl = `${nextBase}/ep-${nextEpisode}`;
    }
    if (!nextUrl) {
      return {
        error: 'Episodio segnato come visto, ma il successivo non è ancora disponibile.',
      };
    }

    const plan = makePlan(
      {
        title: context.title,
        mediaId: context.mediaId,
        progress: newProgress,
        episode: nextEpisode,
        status: nextStatus,
        episodes: nextEpisodes,
        year: context.year,
        episodeBase: nextBase,
      },
      'stream',
      nextUrl,
    );
    effects.removeWatched(context.episode);
    return warning ? {plan, warning} : {plan};
  }

  async function open(target: number): Promise<NavigationResult> {
    if (
      !Number.isInteger(target) ||
      target < 1 ||
      (context.episodes > 0 && target > context.episodes)
    ) {
      return {error: 'Episodio non valido.'};
    }

    const local = localDownload(context.mediaId, target);
    if (local?.playUrl) {
      const nextBase = base();
      return {
        plan: makePlan(
          {
            title: context.title,
            mediaId: context.mediaId,
            progress: context.progress,
            episode: target,
            status: context.status,
            episodes: context.episodes,
            year: context.year,
            episodeBase: nextBase,
          },
          'file',
          nextBase ? `${nextBase}/ep-${target}` : '',
          local.playUrl,
        ),
      };
    }

    if (context.offline) {
      return {error: 'Episodio non scaricato.'};
    }

    const nextBase = base();
    const resolved = effects.resolveEpisodeUrl
      ? await effects.resolveEpisodeUrl(target).catch(() => '')
      : '';
    const nextUrl =
      resolved ||
      (nextBase && !isAnimeUnity(nextBase) ? `${nextBase}/ep-${target}` : '');
    if (!nextUrl) {
      return {error: 'Link episodio non disponibile.'};
    }

    return {
      plan: makePlan(
        {
          title: context.title,
          mediaId: context.mediaId,
          progress: context.progress,
          episode: target,
          status: context.status,
          episodes: context.episodes,
          year: context.year,
          episodeBase: nextBase,
        },
        'stream',
        nextUrl,
      ),
    };
  }

  return {next, open};
}

/** Resolve a stored download, using the cached AniList entry when present. */
export function planSavedEpisode(
  job: LocalDownload,
  entry: AnimeToWatch | undefined,
): NavigationResult {
  if (!job.playUrl) {
    return {error: 'Download non disponibile.'};
  }

  const episodeBase = entry?.episodeBase ?? job.episodeBase;
  return {
    plan: makePlan(
      {
        title: job.title,
        mediaId: entry?.mediaId ?? job.mediaId,
        progress: entry?.progress ?? job.animeProgress,
        episode: job.episode,
        status: entry?.status ?? statusOf(job.animeStatus),
        episodes: entry?.episodes ?? Math.max(job.episode, job.animeProgress),
        year: entry?.year ?? job.year ?? null,
        episodeBase,
      },
      'file',
      episodeBase ? `${episodeBase}/ep-${job.episode}` : '',
      job.playUrl,
    ),
  };
}
