import {errorMessage} from '../../lib/errors';
import {useLocalDownloads} from '../../store/downloads';
import type {AnimeDownload, AnimeListStatus, AnimeToWatch} from '../../types/api';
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
  getEntry: (title: string) => AnimeToWatch | undefined;
  getServerDownloads: () => Promise<AnimeDownload[]>;
  removeWatched: (episode: number) => void;
}

export type NavigationResult =
  | {plan: EpisodeStream; warning?: string}
  | {error: string};

export interface EpisodeNavigator {
  next: () => Promise<NavigationResult>;
  open: (target: number) => Promise<NavigationResult>;
  openSaved: (job: LocalDownload) => NavigationResult;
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

function serverDownload(
  downloads: AnimeDownload[],
  episode: number,
): AnimeDownload | undefined {
  return downloads.find(
    job =>
      job.episode === episode &&
      job.status === 'done' &&
      Boolean(job.playUrl),
  );
}

function statusOf(value: string): AnimeListStatus {
  return value === 'REPEATING'
    ? 'REPEATING'
    : value === 'PLANNING'
      ? 'PLANNING'
      : 'CURRENT';
}

/**
 * Resolve what to play for one episode: a local file, a server file or a
 * stream. The module owns progress arithmetic, rewatch monotonicity, the
 * offline policy and the local-file cleanup; the caller only renders the plan.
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
    let downloads: AnimeDownload[] = [];
    if (!context.offline) {
      const [refetched, listed] = await Promise.all([
        effects.refetchEntry(context.title).catch(() => undefined),
        effects.getServerDownloads().catch(() => []),
      ]);
      entry = refetched;
      downloads = listed;
    }

    const nextBase = base(entry);
    const nextEpisodes = entry?.episodes ?? context.episodes;
    const downloadedUrl =
      localDownload(context.mediaId, nextEpisode)?.playUrl ??
      serverDownload(downloads, nextEpisode)?.playUrl;

    if (downloadedUrl) {
      const plan: EpisodeStream = {
        title: context.title,
        url: nextBase ? `${nextBase}/ep-${nextEpisode}` : '',
        mediaId: context.mediaId,
        progress: newProgress,
        episode: nextEpisode,
        status: nextStatus,
        mode: 'file',
        playUrl: downloadedUrl,
        episodes: nextEpisodes,
        episodeBase: nextBase,
      };
      effects.removeWatched(context.episode);
      return warning ? {plan, warning} : {plan};
    }

    if (context.offline) {
      return {error: 'Episodio successivo non scaricato.'};
    }

    const nextUrl =
      entry?.link[0] ?? (nextBase ? `${nextBase}/ep-${nextEpisode}` : '');
    if (!nextUrl) {
      return {
        error: 'Episodio segnato come visto, ma il successivo non è ancora disponibile.',
      };
    }

    const plan: EpisodeStream = {
      title: context.title,
      url: nextUrl,
      mediaId: context.mediaId,
      progress: newProgress,
      episode: nextEpisode,
      status: nextStatus,
      mode: 'stream',
      episodes: nextEpisodes,
      episodeBase: nextBase,
    };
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
        plan: {
          title: context.title,
          url: nextBase ? `${nextBase}/ep-${target}` : '',
          mediaId: context.mediaId,
          progress: context.progress,
          episode: target,
          status: context.status,
          mode: 'file',
          playUrl: local.playUrl,
          episodes: context.episodes,
          episodeBase: nextBase,
        },
      };
    }

    if (context.offline) {
      return {error: 'Episodio non scaricato.'};
    }

    const downloads = await effects.getServerDownloads().catch(() => []);
    const server = serverDownload(downloads, target);
    const nextBase = base();
    if (server?.playUrl) {
      return {
        plan: {
          title: context.title,
          url: nextBase ? `${nextBase}/ep-${target}` : '',
          mediaId: context.mediaId,
          progress: context.progress,
          episode: target,
          status: context.status,
          mode: 'file',
          playUrl: server.playUrl,
          episodes: context.episodes,
          episodeBase: nextBase,
        },
      };
    }

    if (!nextBase) {
      return {error: 'Link episodio non disponibile.'};
    }

    return {
      plan: {
        title: context.title,
        url: `${nextBase}/ep-${target}`,
        mediaId: context.mediaId,
        progress: context.progress,
        episode: target,
        status: context.status,
        mode: 'stream',
        episodes: context.episodes,
        episodeBase: nextBase,
      },
    };
  }

  function openSaved(job: LocalDownload): NavigationResult {
    if (!job.playUrl) {
      return {error: 'Download non disponibile.'};
    }

    const entry = effects.getEntry(job.title);
    const episodeBase = entry?.episodeBase ?? job.episodeBase;
    return {
      plan: {
        title: job.title,
        url: episodeBase ? `${episodeBase}/ep-${job.episode}` : '',
        mediaId: entry?.mediaId ?? job.mediaId,
        progress: entry?.progress ?? job.animeProgress,
        episode: job.episode,
        status: entry?.status ?? statusOf(job.animeStatus),
        mode: 'file',
        playUrl: job.playUrl,
        episodes: entry?.episodes ?? Math.max(job.episode, job.animeProgress),
        episodeBase,
      },
    };
  }

  return {next, open, openSaved};
}
