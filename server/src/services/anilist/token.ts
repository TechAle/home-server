import {
  chmodSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { serverRoot } from "../../config.js";

interface SavedAniListConfig {
  accessToken?: string;
  updatedAt?: string;
}

const configPath = join(serverRoot, "data", "anilist-config.json");
let loaded = false;
let saved: SavedAniListConfig | null = null;

function loadSaved(): SavedAniListConfig | null {
  if (loaded) return saved;
  loaded = true;
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath, "utf8"));
    saved = parsed && typeof parsed === "object" ? (parsed as SavedAniListConfig) : null;
  } catch {
    saved = null;
  }
  return saved;
}

/** Token saved from the Debug screen; empty means "use the .env token". */
export function runtimeAniListToken(): string {
  const value = loadSaved()?.accessToken;
  return typeof value === "string" ? value.trim() : "";
}

/** When the runtime token was last written (ISO), for the Debug polling. */
export function runtimeAniListTokenUpdatedAt(): string | null {
  const value = loadSaved()?.updatedAt;
  return typeof value === "string" ? value : null;
}

/** AniList access tokens are JWTs: header.payload.signature. */
export function isValidAniListToken(value: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
}

export function saveAniListToken(token: string): string {
  const value = token.trim();
  if (!value || !isValidAniListToken(value)) {
    throw Object.assign(new Error("Invalid AniList token."), { status: 400 });
  }

  saved = { accessToken: value, updatedAt: new Date().toISOString() };
  loaded = true;
  mkdirSync(dirname(configPath), { recursive: true, mode: 0o700 });
  const temporary = `${configPath}.tmp`;
  writeFileSync(temporary, JSON.stringify(saved), { encoding: "utf8", mode: 0o600 });
  renameSync(temporary, configPath);
  try {
    chmodSync(configPath, 0o600);
  } catch {
    // Best effort: the data directory is already private.
  }
  return value;
}

/** Drop the runtime override; the .env token (if any) becomes active again. */
export function clearAniListToken(): void {
  saved = {};
  loaded = true;
  try {
    mkdirSync(dirname(configPath), { recursive: true, mode: 0o700 });
    writeFileSync(configPath, "{}\n", { encoding: "utf8", mode: 0o600 });
  } catch {
    // Missing data directory: there is nothing to clear.
  }
}

/** Never expose the full token in API responses. */
export function previewAniListToken(token: string): string {
  return token ? `••••${token.slice(-4)}` : "";
}

/** Test helper. */
export function resetAniListTokenForTests(): void {
  loaded = true;
  saved = null;
}
