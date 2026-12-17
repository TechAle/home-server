/**
 * SQLite store for skill ratings.
 *
 * Project skills come from the normalized `stacks` and `languages` tables
 * written by the projects sync; custom skills (e.g. Git, Prolog) live only in
 * `skills` with `custom = 1`. A rating row keeps the user's score, favourite
 * and description, so a skill that disappears and later comes back keeps them.
 */
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { SkillRecord } from "./types.js";

export interface SkillsStore {
  list(): SkillRecord[];
  upsertMany(entries: readonly SkillRecord[], updatedAt: string): void;
  close(): void;
}

interface AvailableRow {
  slug: string;
  name: string;
}

interface RatingRow {
  slug: string;
  name: string | null;
  custom: number;
  score: number | null;
  favourite: number;
  description: string;
}

export function createSkillsStore(databasePath: string): SkillsStore {
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const db = new Database(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");

  db.exec(`
    CREATE TABLE IF NOT EXISTS skills (
      slug        TEXT    PRIMARY KEY,
      name        TEXT,
      custom      INTEGER NOT NULL DEFAULT 0 CHECK (custom IN (0, 1)),
      score       REAL,
      favourite   INTEGER NOT NULL DEFAULT 0 CHECK (favourite IN (0, 1)),
      description TEXT    NOT NULL DEFAULT '',
      updated_at  TEXT    NOT NULL
    );
  `);

  // Older catalogs created the table before descriptions and custom skills.
  const columns = db.prepare("PRAGMA table_info(skills)").all() as Array<{ name: string }>;
  const ensureColumn = (column: string, type: string): void => {
    if (!columns.some((entry) => entry.name === column)) {
      db.exec(`ALTER TABLE skills ADD COLUMN ${column} ${type}`);
    }
  };
  ensureColumn("description", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("name", "TEXT");
  ensureColumn("custom", "INTEGER NOT NULL DEFAULT 0");

  const selectAvailable = db.prepare(`
    SELECT slug, MIN(name) AS name
    FROM (
      SELECT slug, name FROM stacks
      UNION ALL
      SELECT slug, name FROM languages
    )
    GROUP BY slug
    ORDER BY name COLLATE NOCASE ASC
  `);
  const selectRatings = db.prepare(
    "SELECT slug, name, custom, score, favourite, description FROM skills",
  );
  const upsert = db.prepare(`
    INSERT INTO skills (slug, name, custom, score, favourite, description, updated_at)
    VALUES (@slug, @name, @custom, @score, @favourite, @description, @updated_at)
    ON CONFLICT(slug) DO UPDATE SET
      name = excluded.name,
      custom = excluded.custom,
      score = excluded.score,
      favourite = excluded.favourite,
      description = excluded.description,
      updated_at = excluded.updated_at
  `);

  const upsertAll = db.transaction(
    (entries: readonly SkillRecord[], updatedAt: string) => {
      for (const entry of entries) {
        upsert.run({
          slug: entry.slug,
          name: entry.name,
          custom: entry.custom ? 1 : 0,
          score: entry.score,
          favourite: entry.favourite ? 1 : 0,
          description: entry.description,
          updated_at: updatedAt,
        });
      }
    },
  );

  return {
    list() {
      const ratings = new Map<string, RatingRow>();
      for (const row of selectRatings.all() as RatingRow[]) {
        ratings.set(row.slug, row);
      }
      const available = selectAvailable.all() as AvailableRow[];
      const availableSlugs = new Set(available.map((row) => row.slug));
      const records: SkillRecord[] = available.map((row) => {
        const rating = ratings.get(row.slug);
        return {
          slug: row.slug,
          name: rating?.name?.trim() || row.name,
          score: rating?.score ?? null,
          favourite: rating ? rating.favourite === 1 : false,
          description: rating?.description ?? "",
          custom: rating?.custom === 1,
        };
      });
      for (const rating of ratings.values()) {
        if (rating.custom !== 1 || availableSlugs.has(rating.slug)) continue;
        records.push({
          slug: rating.slug,
          name: rating.name?.trim() || rating.slug,
          score: rating.score,
          favourite: rating.favourite === 1,
          description: rating.description,
          custom: true,
        });
      }
      records.sort((a, b) => a.name.localeCompare(b.name, "it", { sensitivity: "base" }));
      return records;
    },

    upsertMany(entries, updatedAt) {
      upsertAll(entries, updatedAt);
    },

    close() {
      db.close();
    },
  };
}
