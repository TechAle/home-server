/**
 * Catalog service: reads GitHub, fills SQLite, serves the public JSON.
 *
 * `syncIfStale` is the boot hook. Containers restart far more often than once
 * a day, and `scheduledTask` restarts its interval from zero on every boot, so
 * the scheduled run alone could never fire in production.
 */
import type { ProjectsConfig } from "../../config.js";
import type { Logger } from "../../registry.js";
import { parseProjectFile } from "./document.js";
import {
  fetchPortfolioFile,
  GithubError,
  listRepos,
  mapLimit,
  type Fetcher,
} from "./github.js";
import { createProjectsStore } from "./store.js";
import type {
  ProjectRecord,
  ProjectsCatalog,
  PublicProject,
  SyncSummary,
} from "./types.js";

export const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FETCH_CONCURRENCY = 6;

export interface ProjectsServiceOptions {
  config: ProjectsConfig;
  log?: Logger;
  fetcher?: Fetcher;
  now?: () => Date;
}

export interface ProjectsService {
  /** Public payload: rows from SQLite, never a GitHub call. */
  catalog(): ProjectsCatalog;
  /** Full sync; concurrent callers share the same run. */
  sync(): Promise<SyncSummary>;
  /** Sync only when the last success is older than 24h. */
  syncIfStale(): Promise<void>;
  close(): void;
}

/**
 * Drop the columns that only the sync needs. The flat stack is internal: the
 * public API exposes `stack` as the grouped categories (one shape, no duplicate
 * `stack_groups` field).
 */
function toPublic({
  github_id: _githubId,
  synced_at: _syncedAt,
  stack,
  stack_groups: stackGroups,
  ...project
}: ProjectRecord): PublicProject {
  return {
    ...project,
    stack:
      stackGroups.length > 0
        ? stackGroups
        : stack.length > 0
          ? [{ category: "stack", technologies: stack }]
          : [],
  };
}

export function createProjectsService({
  config,
  log = console,
  fetcher = fetch,
  now = () => new Date(),
}: ProjectsServiceOptions): ProjectsService {
  const store = createProjectsStore(config.databasePath);
  let inFlight: Promise<SyncSummary> | null = null;

  function catalog(): ProjectsCatalog {
    return {
      updated_at: store.state().last_success_at,
      projects: store.list().map(toPublic),
    };
  }

  async function runSync(): Promise<SyncSummary> {
    const startedAt = now().toISOString();
    store.setState({ last_attempt_at: startedAt });

    if (!config.user) {
      // No GitHub login configured: keep the (empty) catalog without network.
      return {
        synced: false,
        count: store.list().length,
        removed: 0,
        skipped: [],
        synced_at: store.state().last_success_at,
      };
    }

    try {
      const repos = await listRepos({
        user: config.user,
        token: config.token,
        fetcher,
      });

      const existing = new Set(store.list().map((project) => project.github_id));
      const keep = new Set<number>();
      const skipped: string[] = [];

      const parsed = await mapLimit(repos, FETCH_CONCURRENCY, async (repo) => {
        try {
          const raw = await fetchPortfolioFile(repo, config.file, {
            user: config.user,
            token: config.token,
            fetcher,
          });
          // A missing file means "not a portfolio project": drop the row.
          if (raw === null) return null;
          return parseProjectFile(repo, raw, startedAt);
        } catch (error) {
          skipped.push(repo.name);
          // Keep the previous row for transient network/YAML failures.
          if (existing.has(repo.id)) keep.add(repo.id);
          log.warn?.(
            `[projects] ${repo.name}: ${error instanceof Error ? error.message : String(error)}`,
          );
          return null;
        }
      });

      const projects = parsed.filter(
        (project): project is ProjectRecord => project !== null,
      );
      const removed = store.replaceAll(projects, keep);
      const syncedAt = now().toISOString();
      store.setState({
        last_success_at: syncedAt,
        last_error: null,
        repo_count: projects.length,
      });
      log.info?.(
        `[projects] synced ${projects.length} project(s), removed ${removed}, skipped ${skipped.length}`,
      );

      return {
        synced: true,
        count: projects.length,
        removed,
        skipped,
        synced_at: syncedAt,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      store.setState({ last_error: message });
      log.error?.(`[projects] sync failed: ${message}`);
      throw new GithubError("GitHub sync failed.", 502);
    }
  }

  function sync(): Promise<SyncSummary> {
    if (inFlight) return inFlight;
    inFlight = runSync().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  async function syncIfStale(): Promise<void> {
    if (!config.user) return;
    const lastSuccess = store.state().last_success_at;
    const lastMs = lastSuccess ? Date.parse(lastSuccess) : 0;
    if (Number.isFinite(lastMs) && now().getTime() - lastMs < SYNC_INTERVAL_MS) {
      return;
    }
    try {
      await sync();
    } catch {
      // runSync already logged and stored the error.
    }
  }

  return {
    catalog,
    sync,
    syncIfStale,
    close() {
      store.close();
    },
  };
}
