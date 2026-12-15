/**
 * GitHub reader. Two kinds of calls:
 * - the REST API lists the public repositories (pagination, token aware);
 * - raw.githubusercontent.com serves the project file without burning the
 *   60 req/h API quota.
 */
import type { RepoSource } from "./document.js";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
const PER_PAGE = 100;
const MAX_PAGES = 5;
const MAX_FILE_BYTES = 200 * 1024;

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface GithubRepo extends RepoSource {
  default_branch: string;
  fork: boolean;
  private: boolean;
}

export interface GithubOptions {
  user: string;
  token?: string;
  fetcher?: Fetcher;
  timeoutMs?: number;
}

export class GithubError extends Error {
  override name = "GithubError";

  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function headers(token: string, accept: string): Record<string, string> {
  const values: Record<string, string> = {
    Accept: accept,
    "User-Agent": "home-server-projects",
  };
  if (token) values.Authorization = `Bearer ${token}`;
  return values;
}

function request(fetcher: Fetcher, timeoutMs: number): Fetcher {
  return (url, init = {}) =>
    fetcher(url, {...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs)});
}

export async function listRepos({
  user,
  token = "",
  fetcher = fetch,
  timeoutMs = 10_000,
}: GithubOptions): Promise<GithubRepo[]> {
  if (!user) return [];

  const call = request(fetcher, timeoutMs);
  const repos: GithubRepo[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url =
      `${API}/users/${encodeURIComponent(user)}/repos` +
      `?type=owner&sort=updated&per_page=${PER_PAGE}&page=${page}`;
    const response = await call(url, {
      headers: headers(token, "application/vnd.github+json"),
    });
    if (!response.ok) {
      throw new GithubError(`GitHub repository list failed with ${response.status}`, response.status);
    }

    const payload: unknown = await response.json();
    if (!Array.isArray(payload)) {
      throw new GithubError("GitHub repository list is not an array", 502);
    }

    for (const item of payload) {
      const repo = normalizeRepo(item);
      if (!repo) continue;
      // Forks can opt in too: only repos with a portfolio.md are kept later.
      if (repo.private) continue;
      repos.push(repo);
    }

    if (payload.length < PER_PAGE) break;
  }

  return repos;
}

/** Returns the file text, or null when the repository has no such file. */
export async function fetchPortfolioFile(
  repo: GithubRepo,
  file: string,
  { user, token = "", fetcher = fetch, timeoutMs = 10_000 }: GithubOptions,
): Promise<string | null> {
  const path = file
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const url = `${RAW}/${encodeURIComponent(user)}/${encodeURIComponent(repo.name)}/${repo.default_branch}/${path}`;

  // Raw content is public: never send the API token to a different host.
  const response = await request(fetcher, timeoutMs)(url, {
    headers: headers("", "text/plain"),
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new GithubError(`GitHub file ${repo.name}/${file} failed with ${response.status}`, response.status);
  }

  const text = await response.text();
  if (Buffer.byteLength(text, "utf8") > MAX_FILE_BYTES) {
    throw new GithubError(`${repo.name}/${file} is larger than ${MAX_FILE_BYTES} bytes`, 413);
  }
  return text;
}

/** Run `task` over `items` with at most `limit` in flight, keeping the order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  };

  const workers = Math.min(Math.max(1, limit), items.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

function normalizeRepo(value: unknown): GithubRepo | null {
  if (!value || typeof value !== "object") return null;
  const repo = value as Record<string, unknown>;
  if (typeof repo.id !== "number" || typeof repo.name !== "string") return null;
  if (typeof repo.html_url !== "string") return null;

  return {
    id: repo.id,
    name: repo.name,
    default_branch: typeof repo.default_branch === "string" ? repo.default_branch : "main",
    html_url: repo.html_url,
    homepage: typeof repo.homepage === "string" ? repo.homepage : null,
    description: typeof repo.description === "string" ? repo.description : null,
    stargazers_count: typeof repo.stargazers_count === "number" ? repo.stargazers_count : 0,
    language: typeof repo.language === "string" ? repo.language : null,
    pushed_at: typeof repo.pushed_at === "string" ? repo.pushed_at : null,
    archived: repo.archived === true,
    fork: repo.fork === true,
    private: repo.private === true,
  };
}
