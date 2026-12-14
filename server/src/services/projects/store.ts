/**
 * SQLite catalog. One row per repository, plus normalized stack/type tables
 * and one row per Markdown section.
 *
 * The store is replaced inside a transaction, so readers always see either the
 * previous catalog or the new one. Rows whose fetch failed are left untouched
 * by the sync (see `keepGithubIds`).
 */
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type {
  ProjectRecord,
  ProjectStackGroup,
  ProjectStatus,
  SyncState,
} from "./types.js";

export interface ProjectsStore {
  /** Upsert `projects` and delete rows not present in `projects`/`keepGithubIds`. */
  replaceAll(projects: readonly ProjectRecord[], keepGithubIds?: Iterable<number>): number;
  list(): ProjectRecord[];
  state(): SyncState;
  setState(patch: Partial<SyncState>): void;
  close(): void;
}

interface ProjectRow {
  id: string;
  github_id: number;
  name: string;
  tagline: string | null;
  description: string;
  highlight: string | null;
  priority: number;
  status: ProjectStatus;
  start_date: string | null;
  end_date: string | null;
  stack_groups: string | null;
  featured: number;
  cover: string | null;
  url: string;
  homepage: string | null;
  stars: number;
  language: string | null;
  pushed_at: string | null;
  synced_at: string;
}

/** Key used to deduplicate a technology across projects, symbols preserved. */
function nameKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Decode the JSON column written by the sync; tolerate old/foreign rows. */
function parseStackGroups(value: string | null): ProjectStackGroup[] {
  if (!value) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const groups: ProjectStackGroup[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const category = (item as { category?: unknown }).category;
    const technologies = (item as { technologies?: unknown }).technologies;
    if (typeof category !== "string" || !Array.isArray(technologies)) continue;
    groups.push({
      category,
      technologies: technologies.filter(
        (technology): technology is string => typeof technology === "string",
      ),
    });
  }
  return groups;
}

export function createProjectsStore(databasePath: string): ProjectsStore {
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const db = new Database(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id          TEXT    PRIMARY KEY,
      github_id   INTEGER NOT NULL UNIQUE,
      name        TEXT    NOT NULL,
      tagline     TEXT,
      description TEXT    NOT NULL DEFAULT '',
      highlight   TEXT,
      priority    INTEGER NOT NULL DEFAULT 1000,
      status      TEXT    NOT NULL DEFAULT 'active'
                          CHECK (status IN ('active', 'finished', 'paused')),
      start_date  TEXT,
      end_date    TEXT,
      stack_groups TEXT,
      featured    INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
      cover       TEXT,
      url         TEXT    NOT NULL,
      homepage    TEXT,
      stars       INTEGER NOT NULL DEFAULT 0,
      language    TEXT,
      pushed_at   TEXT,
      synced_at   TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stacks (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT    NOT NULL UNIQUE,
      name TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_stacks (
      project_id TEXT    NOT NULL
                           REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
      stack_id   INTEGER NOT NULL REFERENCES stacks(id) ON DELETE CASCADE,
      position   INTEGER NOT NULL,
      PRIMARY KEY (project_id, stack_id)
    );

    CREATE TABLE IF NOT EXISTS types (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT    NOT NULL UNIQUE,
      name TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_types (
      project_id TEXT    NOT NULL
                           REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
      type_id    INTEGER NOT NULL REFERENCES types(id) ON DELETE CASCADE,
      position   INTEGER NOT NULL,
      PRIMARY KEY (project_id, type_id)
    );

    CREATE TABLE IF NOT EXISTS languages (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT    NOT NULL UNIQUE,
      name TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_languages (
      project_id  TEXT    NOT NULL
                          REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
      language_id INTEGER NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
      position    INTEGER NOT NULL,
      PRIMARY KEY (project_id, language_id)
    );

    CREATE TABLE IF NOT EXISTS sections (
      project_id TEXT    NOT NULL
                           REFERENCES projects(id) ON UPDATE CASCADE ON DELETE CASCADE,
      slug       TEXT    NOT NULL,
      title      TEXT,
      markdown   TEXT    NOT NULL,
      position   INTEGER NOT NULL,
      PRIMARY KEY (project_id, slug)
    );

    CREATE TABLE IF NOT EXISTS sync_state (
      id              INTEGER PRIMARY KEY CHECK (id = 1),
      last_attempt_at TEXT,
      last_success_at TEXT,
      last_error      TEXT,
      repo_count      INTEGER NOT NULL DEFAULT 0
    );

    INSERT OR IGNORE INTO sync_state (id) VALUES (1);

    CREATE INDEX IF NOT EXISTS projects_order ON projects (priority, name COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS project_stacks_stack ON project_stacks (stack_id);
    CREATE INDEX IF NOT EXISTS project_types_type ON project_types (type_id);
    CREATE INDEX IF NOT EXISTS project_languages_language ON project_languages (language_id);
    CREATE INDEX IF NOT EXISTS sections_project ON sections (project_id, position);
  `);

  // Older catalogs lack these columns; SQLite has no ADD COLUMN IF NOT EXISTS.
  const ensureColumn = (table: string, column: string, type: string): void => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!columns.some((entry) => entry.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  };
  ensureColumn("projects", "tagline", "TEXT");
  ensureColumn("projects", "highlight", "TEXT");
  ensureColumn("projects", "start_date", "TEXT");
  ensureColumn("projects", "end_date", "TEXT");
  ensureColumn("projects", "stack_groups", "TEXT");

  const statements = {
    githubIds: db.prepare("SELECT github_id FROM projects"),
    deleteByGithubId: db.prepare("DELETE FROM projects WHERE github_id = ?"),
    deleteCollision: db.prepare("DELETE FROM projects WHERE id = ? AND github_id <> ?"),
    upsertProject: db.prepare(`
      INSERT INTO projects (
        id, github_id, name, tagline, description, highlight, priority, status, start_date, end_date, stack_groups, featured, cover,
        url, homepage, stars, language, pushed_at, synced_at
      ) VALUES (
        @id, @github_id, @name, @tagline, @description, @highlight, @priority, @status, @start_date, @end_date, @stack_groups, @featured, @cover,
        @url, @homepage, @stars, @language, @pushed_at, @synced_at
      )
      ON CONFLICT(github_id) DO UPDATE SET
        id = excluded.id,
        name = excluded.name,
        tagline = excluded.tagline,
        description = excluded.description,
        highlight = excluded.highlight,
        priority = excluded.priority,
        status = excluded.status,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        stack_groups = excluded.stack_groups,
        featured = excluded.featured,
        cover = excluded.cover,
        url = excluded.url,
        homepage = excluded.homepage,
        stars = excluded.stars,
        language = excluded.language,
        pushed_at = excluded.pushed_at,
        synced_at = excluded.synced_at
    `),
    deleteSections: db.prepare("DELETE FROM sections WHERE project_id = ?"),
    deleteStacks: db.prepare("DELETE FROM project_stacks WHERE project_id = ?"),
    deleteTypes: db.prepare("DELETE FROM project_types WHERE project_id = ?"),
    deleteLanguages: db.prepare("DELETE FROM project_languages WHERE project_id = ?"),
    insertSection: db.prepare(`
      INSERT INTO sections (project_id, slug, title, markdown, position)
      VALUES (?, ?, ?, ?, ?)
    `),
    seedStack: db.prepare(`
      INSERT INTO stacks (slug, name) VALUES (?, ?)
      ON CONFLICT(slug) DO UPDATE SET name = excluded.name
    `),
    seedType: db.prepare(`
      INSERT INTO types (slug, name) VALUES (?, ?)
      ON CONFLICT(slug) DO UPDATE SET name = excluded.name
    `),
    seedLanguage: db.prepare(`
      INSERT INTO languages (slug, name) VALUES (?, ?)
      ON CONFLICT(slug) DO UPDATE SET name = excluded.name
    `),
    findStack: db.prepare("SELECT id FROM stacks WHERE slug = ?"),
    findType: db.prepare("SELECT id FROM types WHERE slug = ?"),
    findLanguage: db.prepare("SELECT id FROM languages WHERE slug = ?"),
    linkStack: db.prepare(`
      INSERT INTO project_stacks (project_id, stack_id, position) VALUES (?, ?, ?)
    `),
    linkType: db.prepare(`
      INSERT INTO project_types (project_id, type_id, position) VALUES (?, ?, ?)
    `),
    linkLanguage: db.prepare(`
      INSERT INTO project_languages (project_id, language_id, position) VALUES (?, ?, ?)
    `),
    dropOrphanStacks: db.prepare(
      "DELETE FROM stacks WHERE id NOT IN (SELECT stack_id FROM project_stacks)",
    ),
    dropOrphanTypes: db.prepare(
      "DELETE FROM types WHERE id NOT IN (SELECT type_id FROM project_types)",
    ),
    dropOrphanLanguages: db.prepare(
      "DELETE FROM languages WHERE id NOT IN (SELECT language_id FROM project_languages)",
    ),
    selectProjects: db.prepare(`
      SELECT * FROM projects ORDER BY priority ASC, name COLLATE NOCASE ASC
    `),
    selectStacks: db.prepare(`
      SELECT ps.project_id, s.name
      FROM project_stacks ps
      JOIN stacks s ON s.id = ps.stack_id
      ORDER BY ps.project_id, ps.position
    `),
    selectTypes: db.prepare(`
      SELECT pt.project_id, t.name
      FROM project_types pt
      JOIN types t ON t.id = pt.type_id
      ORDER BY pt.project_id, pt.position
    `),
    selectLanguages: db.prepare(`
      SELECT pl.project_id, l.name
      FROM project_languages pl
      JOIN languages l ON l.id = pl.language_id
      ORDER BY pl.project_id, pl.position
    `),
    selectSections: db.prepare(`
      SELECT project_id, slug, title, markdown
      FROM sections
      ORDER BY project_id, position
    `),
    selectState: db.prepare("SELECT * FROM sync_state WHERE id = 1"),
    updateState: db.prepare(`
      UPDATE sync_state
      SET last_attempt_at = ?, last_success_at = ?, last_error = ?, repo_count = ?
      WHERE id = 1
    `),
  };

  const replace = db.transaction(
    (projects: readonly ProjectRecord[], keepGithubIds: Iterable<number>) => {
      const keep = new Set<number>(projects.map((project) => project.github_id));
      for (const githubId of keepGithubIds) keep.add(githubId);

      let removed = 0;
      for (const row of statements.githubIds.all() as Array<{ github_id: number }>) {
        if (keep.has(row.github_id)) continue;
        statements.deleteByGithubId.run(row.github_id);
        removed += 1;
      }

      for (const project of projects) {
        // A rename can collide with a row that still owns the target id.
        statements.deleteCollision.run(project.id, project.github_id);
        statements.upsertProject.run({
          id: project.id,
          github_id: project.github_id,
          name: project.name,
          tagline: project.tagline,
          description: project.description,
          highlight: project.highlight,
          priority: project.priority,
          status: project.status,
          start_date: project.start_date,
          end_date: project.end_date,
          stack_groups: JSON.stringify(project.stack_groups ?? []),
          featured: project.featured ? 1 : 0,
          cover: project.cover,
          url: project.url,
          homepage: project.homepage,
          stars: project.stars,
          language: project.language,
          pushed_at: project.pushed_at,
          synced_at: project.synced_at,
        });

        statements.deleteSections.run(project.id);
        statements.deleteStacks.run(project.id);
        statements.deleteTypes.run(project.id);
        statements.deleteLanguages.run(project.id);

        project.sections.forEach((section, position) => {
          statements.insertSection.run(
            project.id,
            section.id,
            section.title,
            section.markdown,
            position,
          );
        });

        const seenStacks = new Set<string>();
        let stackPosition = 0;
        for (const name of project.stack) {
          const key = nameKey(name);
          if (!key || seenStacks.has(key)) continue;
          seenStacks.add(key);
          statements.seedStack.run(key, name.trim());
          const row = statements.findStack.get(key) as { id: number };
          statements.linkStack.run(project.id, row.id, stackPosition);
          stackPosition += 1;
        }

        const seenTypes = new Set<string>();
        let typePosition = 0;
        for (const name of project.types) {
          const key = nameKey(name);
          if (!key || seenTypes.has(key)) continue;
          seenTypes.add(key);
          statements.seedType.run(key, name.trim());
          const row = statements.findType.get(key) as { id: number };
          statements.linkType.run(project.id, row.id, typePosition);
          typePosition += 1;
        }

        const seenLanguages = new Set<string>();
        let languagePosition = 0;
        for (const name of project.languages) {
          const key = nameKey(name);
          if (!key || seenLanguages.has(key)) continue;
          seenLanguages.add(key);
          statements.seedLanguage.run(key, name.trim());
          const row = statements.findLanguage.get(key) as { id: number };
          statements.linkLanguage.run(project.id, row.id, languagePosition);
          languagePosition += 1;
        }
      }

      statements.dropOrphanStacks.run();
      statements.dropOrphanTypes.run();
      statements.dropOrphanLanguages.run();
      return removed;
    },
  );

  function state(): SyncState {
    const row = statements.selectState.get() as SyncState;
    return {
      last_attempt_at: row.last_attempt_at,
      last_success_at: row.last_success_at,
      last_error: row.last_error,
      repo_count: row.repo_count,
    };
  }

  return {
    replaceAll(projects, keepGithubIds = []) {
      return replace(projects, keepGithubIds);
    },

    list() {
      const projects = new Map<string, ProjectRecord>();
      for (const row of statements.selectProjects.all() as ProjectRow[]) {
        projects.set(row.id, {
          id: row.id,
          github_id: row.github_id,
          name: row.name,
          tagline: row.tagline,
          description: row.description,
          highlight: row.highlight,
          stack: [],
          stack_groups: parseStackGroups(row.stack_groups),
          languages: [],
          types: [],
          priority: row.priority,
          status: row.status,
          start_date: row.start_date,
          end_date: row.end_date,
          featured: row.featured === 1,
          cover: row.cover,
          url: row.url,
          homepage: row.homepage,
          stars: row.stars,
          language: row.language,
          pushed_at: row.pushed_at,
          synced_at: row.synced_at,
          sections: [],
        });
      }

      for (const row of statements.selectStacks.all() as Array<{
        project_id: string;
        name: string;
      }>) {
        projects.get(row.project_id)?.stack.push(row.name);
      }
      for (const row of statements.selectTypes.all() as Array<{
        project_id: string;
        name: string;
      }>) {
        projects.get(row.project_id)?.types.push(row.name);
      }
      for (const row of statements.selectLanguages.all() as Array<{
        project_id: string;
        name: string;
      }>) {
        projects.get(row.project_id)?.languages.push(row.name);
      }
      for (const row of statements.selectSections.all() as Array<{
        project_id: string;
        slug: string;
        title: string | null;
        markdown: string;
      }>) {
        projects.get(row.project_id)?.sections.push({
          id: row.slug,
          title: row.title,
          markdown: row.markdown,
        });
      }

      return [...projects.values()];
    },

    state,

    setState(patch) {
      const next = { ...state(), ...patch };
      statements.updateState.run(
        next.last_attempt_at,
        next.last_success_at,
        next.last_error,
        next.repo_count,
      );
    },

    close() {
      db.close();
    },
  };
}
