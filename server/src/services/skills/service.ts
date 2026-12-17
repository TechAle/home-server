/**
 * Portfolio skills service: lists every technology from the current project
 * stacks/languages with its rating and favourite flag, and applies batch
 * updates from the POST /skills endpoint.
 */
import { createSkillsStore } from "./store.js";
import type { SkillRecord, SkillsCatalog } from "./types.js";

export interface SkillsServiceOptions {
  databasePath: string;
  now?: () => Date;
}

export interface SkillsService {
  /** Every current stack/language, including unrated ones (editor). */
  list(): SkillsCatalog;
  /** Only skills with a score, for the public portfolio endpoint. */
  listRated(): SkillsCatalog;
  update(input: unknown): SkillsCatalog;
  close(): void;
}

function badRequest(message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status: 400 });
}

/** Same normalization used by the projects store for stack/language slugs. */
function normalizeSlug(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function readScore(value: unknown): number | null {
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 1 ||
    value > 5 ||
    !Number.isInteger(value * 2)
  ) {
    throw badRequest("score must be between 1 and 5 in 0.5 steps, or null");
  }
  return value;
}

const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_NAME_LENGTH = 80;

function readName(value: unknown, rawKey: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw badRequest(`name for "${rawKey}" must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw badRequest(`name for "${rawKey}" must be at most ${MAX_NAME_LENGTH} characters`);
  }
  return trimmed;
}

function readDescription(value: unknown): string {
  if (value === null) return "";
  if (typeof value !== "string") {
    throw badRequest("description must be a string");
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
    throw badRequest(`description must be at most ${MAX_DESCRIPTION_LENGTH} characters`);
  }
  return trimmed;
}

function toCatalog(records: readonly SkillRecord[]): SkillsCatalog {
  const catalog: SkillsCatalog = {};
  for (const record of records) {
    catalog[record.slug] = {
      name: record.name,
      score: record.score,
      favourite: record.favourite,
      description: record.description,
    };
  }
  return catalog;
}

export function createSkillsService({
  databasePath,
  now = () => new Date(),
}: SkillsServiceOptions): SkillsService {
  const store = createSkillsStore(databasePath);

  function list(): SkillsCatalog {
    return toCatalog(store.list());
  }

  function listRated(): SkillsCatalog {
    return toCatalog(store.list().filter((skill) => skill.score !== null));
  }

  function update(input: unknown): SkillsCatalog {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw badRequest("Body must be an object keyed by skill slug.");
    }

    const current = store.list();
    const bySlug = new Map(current.map((skill) => [skill.slug, skill]));
    const pending = new Map<string, SkillRecord>();

    for (const [rawKey, rawValue] of Object.entries(input as Record<string, unknown>)) {
      const slug = normalizeSlug(rawKey);
      if (!slug) throw badRequest("Skill slug cannot be empty.");
      if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) {
        throw badRequest(`Skill "${rawKey}" must be an object.`);
      }

      const value = rawValue as Record<string, unknown>;
      const existing = bySlug.get(slug);
      let next: SkillRecord;
      if (existing) {
        next = { ...(pending.get(slug) ?? existing) };
        if ("name" in value) next.name = readName(value.name, rawKey);
      } else {
        if (!("name" in value)) {
          throw badRequest(`Unknown skill: ${rawKey}`);
        }
        next = {
          slug,
          name: readName(value.name, rawKey),
          score: null,
          favourite: false,
          description: "",
          custom: true,
        };
      }
      if ("score" in value) next.score = readScore(value.score);
      if ("favourite" in value) {
        if (typeof value.favourite !== "boolean") {
          throw badRequest(`favourite for "${rawKey}" must be true or false.`);
        }
        next.favourite = value.favourite;
      }
      if ("description" in value) {
        next.description = readDescription(value.description);
      }
      pending.set(slug, next);
    }

    if (pending.size > 0) {
      store.upsertMany([...pending.values()], now().toISOString());
    }
    return list();
  }

  return {
    list,
    listRated,
    update,
    close() {
      store.close();
    },
  };
}
