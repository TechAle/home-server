/**
 * SQLite store for skill ratings.
 *
 * The skills themselves are not duplicated here: they are the union of the
 * normalized `stacks` and `languages` tables written by the projects sync.
 * This store only keeps the user's rating/favourite for each slug, so a skill
 * that disappears and later comes back keeps its rating.
 */
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { SkillRecord } from "./types.js";

export interface SkillRatingUpdate {
  slug: string;
  score: number | null;
  favourite: boolean;
  description: string;
}

export interface SkillsStore {
  list(): SkillRecord[];
  upsertMany(entries: readonly SkillRatingUpdate[], updatedAt: string): void;
  close(): void;
}

interface AvailableRow {
  slug: string;
  name: string;
}

interface RatingRow {
  slug: string;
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
      score       REAL,
      favourite   INTEGER NOT NULL DEFAULT 0 CHECK (favourite IN (0, 1)),
      description TEXT    NOT NULL DEFAULT '',
      updated_at  TEXT    NOT NULL
    );
  `);

  // Older catalogs created the table before descriptions existed.
  const columns = db.prepare("PRAGMA table_info(skills)").all() as Array<{ name: string }>;
  if (!columns.some((column) => column.name === "description")) {
    db.exec("ALTER TABLE skills ADD COLUMN description TEXT NOT NULL DEFAULT ''");
  }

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
    "SELECT slug, score, favourite, description FROM skills",
  );
  const upsert = db.prepare(`
    INSERT INTO skills (slug, score, favourite, description, updated_at)
    VALUES (@slug, @score, @favourite, @description, @updated_at)
    ON CONFLICT(slug) DO UPDATE SET
      score = excluded.score,
      favourite = excluded.favourite,
      description = excluded.description,
      updated_at = excluded.updated_at
  `);

  const upsertAll = db.transaction(
    (entries: readonly SkillRatingUpdate[], updatedAt: string) => {
      for (const entry of entries) {
        upsert.run({
          slug: entry.slug,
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
      return (selectAvailable.all() as AvailableRow[]).map((row) => {
        const rating = ratings.get(row.slug);
        return {
          slug: row.slug,
          name: row.name,
          score: rating?.score ?? null,
          favourite: rating ? rating.favourite === 1 : false,
          description: rating?.description ?? "",
        };
      });
    },

    upsertMany(entries, updatedAt) {
      upsertAll(entries, updatedAt);
    },

    close() {
      db.close();
    },
  };
}
