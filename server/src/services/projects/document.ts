/**
 * Project file format: YAML frontmatter + Markdown body.
 *
 * ```md
 * ---
 * name: Home Server
 * stack: [TypeScript, Express]
 * ---
 *
 * ## Il problema
 * ...
 * ```
 *
 * The body is never converted: it is stored as Markdown and split into
 * sections on `##` headings. The split tracks fenced code blocks, so a `##`
 * inside ``` or ~~~ stays inside its section.
 */
import { parse as parseYaml } from "yaml";
import {
  PROJECT_STATUSES,
  type ProjectRecord,
  type ProjectSection,
  type ProjectStatus,
} from "./types.js";

/** The GitHub fields a project file can inherit as defaults. */
export interface RepoSource {
  id: number;
  name: string;
  html_url: string;
  homepage: string | null;
  description: string | null;
  stargazers_count: number;
  language: string | null;
  pushed_at: string | null;
  archived: boolean;
}

export class ProjectDocumentError extends Error {
  override name = "ProjectDocumentError";
}

export interface SplitDocument {
  /** Raw YAML between the `---` fences (empty when the file has none). */
  frontmatter: string;
  body: string;
}

export function splitDocument(raw: string): SplitDocument {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");

  if (lines[0]?.trim() !== "---") {
    return { frontmatter: "", body: text };
  }

  const closing = lines.findIndex(
    (line, index) => index > 0 && (line.trim() === "---" || line.trim() === "..."),
  );
  if (closing === -1) {
    throw new ProjectDocumentError("frontmatter starts with --- but is never closed");
  }

  return {
    frontmatter: lines.slice(1, closing).join("\n"),
    body: lines.slice(closing + 1).join("\n").replace(/^\n+/, ""),
  };
}

export function parseFrontmatter(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  let value: unknown;
  try {
    value = parseYaml(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new ProjectDocumentError(`invalid YAML frontmatter: ${message}`);
  }
  if (value === null || value === undefined) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ProjectDocumentError("frontmatter must be a YAML mapping");
  }
  return value as Record<string, unknown>;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}##[ \t]+(.*)$/;

interface DraftSection {
  title: string | null;
  lines: string[];
}

/**
 * Split the Markdown body on level-2 headings. Content before the first one
 * becomes the intro section (`title: null`). Ids are slugs, deduplicated.
 */
export function splitSections(markdown: string): ProjectSection[] {
  const text = markdown.replace(/\r\n?/g, "\n");
  const sections: ProjectSection[] = [];
  const used = new Set<string>();
  let fence: { char: string; length: number } | null = null;
  let current: DraftSection = { title: null, lines: [] };

  const flush = (): void => {
    const body = current.lines.join("\n").trim();
    if (current.title === null && !body) return;
    const title = current.title;
    const base = slugify(title ?? "intro");
    let id = base;
    for (let suffix = 2; used.has(id); suffix += 1) id = `${base}-${suffix}`;
    used.add(id);
    sections.push({ id, title, markdown: body });
  };

  for (const line of text.split("\n")) {
    if (fence) {
      current.lines.push(line);
      const closing = FENCE.exec(line);
      if (
        closing &&
        closing[1][0] === fence.char &&
        closing[1].length >= fence.length &&
        closing[2].trim() === ""
      ) {
        fence = null;
      }
      continue;
    }

    const opening = FENCE.exec(line);
    if (opening) {
      fence = { char: opening[1][0], length: opening[1].length };
      current.lines.push(line);
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const title = heading[1].replace(/[ \t]+#+[ \t]*$/, "").trim();
      current = { title, lines: [] };
      continue;
    }

    current.lines.push(line);
  }

  flush();
  return sections;
}

export function slugify(value: string): string {
  const slug = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

/**
 * Turn a repository file into a catalog row.
 * Returns null when the file opts out with `draft: true`.
 * Throws ProjectDocumentError when the frontmatter is invalid.
 */
export function parseProjectFile(
  repo: RepoSource,
  raw: string,
  syncedAt: string,
): ProjectRecord | null {
  const { frontmatter, body } = splitDocument(raw);
  const fm = parseFrontmatter(frontmatter);

  if (fm.draft === true) return null;

  const name = readString(fm, "name") ?? repo.name;
  const tagline = readString(fm, "tagline") ?? null;
  const description = readString(fm, "description") ?? (repo.description ?? "").trim();
  const highlight = readString(fm, "highlight") ?? null;
  const stack = readStringList(fm, "stack");
  const languages = readStringList(fm, "languages");
  const types = readStringList(fm, "types");
  const priority = readNumber(fm, "priority") ?? 1000;
  const featured = readBoolean(fm, "featured") ?? false;
  const cover = readString(fm, "cover") ?? null;
  const startDate = readDate(fm, "start_date");
  const endDate = readDate(fm, "end_date");
  const url = resolveProjectUrl(readString(fm, "url"), repo.html_url);
  const homepage =
    readString(fm, "live") ??
    readString(fm, "homepage") ??
    (repo.homepage?.trim() || null);

  return {
    id: repo.name.toLowerCase(),
    github_id: repo.id,
    name,
    tagline,
    description,
    highlight,
    stack,
    languages,
    types,
    priority,
    status: readStatus(fm, repo.archived),
    start_date: startDate,
    end_date: endDate,
    featured,
    cover,
    url,
    homepage,
    stars: repo.stargazers_count,
    language: repo.language,
    pushed_at: repo.pushed_at,
    synced_at: syncedAt,
    sections: splitSections(body),
  };
}

/**
 * `url` in the frontmatter is either absolute or a path inside the repo:
 * `/blob/main/src/report.pdf` becomes `<repo>/blob/main/src/report.pdf`.
 */
function resolveProjectUrl(raw: string | undefined, repoUrl: string): string {
  if (!raw) return repoUrl;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    throw new ProjectDocumentError("url must be an http(s) URL or a repository path");
  }
  return `${repoUrl.replace(/\/+$/, "")}/${raw.replace(/^\/+/, "")}`;
}

function readStatus(fm: Record<string, unknown>, archived: boolean): ProjectStatus {
  const raw = fm.status;
  if (raw !== undefined && raw !== null) {
    const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (!PROJECT_STATUSES.includes(value as ProjectStatus)) {
      throw new ProjectDocumentError(
        `status must be one of ${PROJECT_STATUSES.join(", ")} (received ${JSON.stringify(raw)})`,
      );
    }
    return value as ProjectStatus;
  }
  // `finished: true` is the spelling used before the status enum.
  if (fm.finished === true) return "finished";
  return archived ? "finished" : "active";
}

function readString(fm: Record<string, unknown>, key: string): string | undefined {
  const value = fm[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new ProjectDocumentError(`${key} must be a string`);
  }
  const trimmed = value.trim();
  return trimmed || undefined;
}

function readStringList(fm: Record<string, unknown>, key: string): string[] {
  const value = fm[key];
  if (value === undefined || value === null) return [];
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(value)) {
    throw new ProjectDocumentError(`${key} must be a list of strings`);
  }
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      throw new ProjectDocumentError(`${key} must be a list of strings`);
    }
    const trimmed = item.trim();
    if (trimmed) items.push(trimmed);
  }
  return items;
}

function readNumber(fm: Record<string, unknown>, key: string): number | undefined {
  const value = fm[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  throw new ProjectDocumentError(`${key} must be a number`);
}

function readBoolean(fm: Record<string, unknown>, key: string): boolean | undefined {
  const value = fm[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") {
    throw new ProjectDocumentError(`${key} must be true or false`);
  }
  return value;
}

const DATE = /^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/;

function readDate(fm: Record<string, unknown>, key: string): string | null {
  const value = readString(fm, key);
  if (!value) return null;
  if (!DATE.test(value)) {
    throw new ProjectDocumentError(`${key} must be YYYY, YYYY-MM or YYYY-MM-DD`);
  }
  return value;
}
