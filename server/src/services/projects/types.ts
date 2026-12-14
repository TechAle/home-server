/** Types shared by the GitHub reader, the SQLite store and the /projects API. */

export type ProjectStatus = "active" | "finished" | "paused";

export const PROJECT_STATUSES: readonly ProjectStatus[] = ["active", "finished", "paused"];

/** A `##` block of the project file. `title` is null for the intro. */
export interface ProjectSection {
  id: string;
  title: string | null;
  markdown: string;
}

/** One category of the stack, e.g. `dati: [NumPy, pandas]`. */
export interface ProjectStackGroup {
  category: string;
  technologies: string[];
}

/**
 * One catalog entry. Columns are snake_case because they map 1:1 to the
 * SQLite schema and to the public JSON.
 */
export interface ProjectRecord {
  /** Repository name, lowercased: the public id and URL segment. */
  id: string;
  /** Immutable GitHub id: survives renames, matches rows across syncs. */
  github_id: number;
  name: string;
  /** One-line text under the card title. */
  tagline: string | null;
  description: string;
  /** Notable fact for the card, e.g. "Tirocinio · Milano". */
  highlight: string | null;
  stack: string[];
  /** Grouped source stack; `stack` stays flat for existing consumers. */
  stack_groups: ProjectStackGroup[];
  languages: string[];
  types: string[];
  priority: number;
  status: ProjectStatus;
  /** Editorial date: YYYY, YYYY-MM or YYYY-MM-DD. Null when unknown. */
  start_date: string | null;
  /** Null while the project is ongoing. */
  end_date: string | null;
  featured: boolean;
  cover: string | null;
  url: string;
  homepage: string | null;
  stars: number;
  language: string | null;
  pushed_at: string | null;
  /** When this row was last read from GitHub (ISO 8601, TEXT in SQLite). */
  synced_at: string;
  sections: ProjectSection[];
}

/**
 * Public JSON: the internal `github_id`, `synced_at` and flat stack stay in
 * SQLite; `stack` is exposed as the grouped categories.
 */
export type PublicProject = Omit<
  ProjectRecord,
  "github_id" | "synced_at" | "stack" | "stack_groups"
> & {
  stack: ProjectStackGroup[];
};

export interface SyncState {
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  repo_count: number;
}

export interface ProjectsCatalog {
  /** Last successful sync, or null before the first one. */
  updated_at: string | null;
  projects: PublicProject[];
}

export interface SyncSummary {
  synced: boolean;
  count: number;
  removed: number;
  skipped: string[];
  synced_at: string | null;
}
