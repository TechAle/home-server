/**
 * Configuration — reads `server/configuration.json` (non-secret settings) and
 * `server/.env` (secrets).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

/** server/ — the folder that contains configuration.json, .env and templates/. */
export const serverRoot = fileURLToPath(new URL("../", import.meta.url));

export interface AniListConfig {
  api: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  accessToken: string;
}

export interface AuthConfig {
  /** SQLite file holding users and sessions. */
  databasePath: string;
  /** Static key required by POST /auth/register; empty disables registration. */
  registrationKey: string;
  /** How long a session token stays valid. */
  sessionTtlDays: number;
}

export interface ProjectsConfig {
  /** GitHub login whose public repositories become the catalog. */
  user: string;
  /** File read from every repository root. */
  file: string;
  /** Optional token: raises the 60 req/h unauthenticated GitHub limit. */
  token: string;
  /** SQLite file holding the portfolio catalog. */
  databasePath: string;
}

export interface AppConfig {
  anilist: AniListConfig;
  /** Optional second AniList app for requests arriving on localhost. */
  anilistLocal?: AniListConfig | null;
  auth: AuthConfig;
  projects: ProjectsConfig;
  templates: string;
}

interface ConfigurationFile {
  anilist?: {
    api?: string;
    clientId?: string;
    redirectUri?: string;
  };
  github?: {
    user?: string;
    portfolioFile?: string;
  };
}

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function loadConfiguration(root: string = serverRoot): Promise<AppConfig> {
  const raw = await readFile(join(root, "configuration.json"), "utf8");
  const config = JSON.parse(raw) as ConfigurationFile;

  dotenv.config({ path: join(root, ".env"), quiet: true });

  const api = config.anilist?.api ?? "https://graphql.anilist.co";
  const accessToken = process.env.ANILIST_ACCESS_TOKEN ?? "";
  const localClientId = (process.env.ANILIST_LOCAL_CLIENT_ID ?? "").trim();

  return {
    anilist: {
      api,
      clientId: config.anilist?.clientId ?? "",
      clientSecret: process.env.ANILIST_CLIENT_SECRET ?? "",
      redirectUri: config.anilist?.redirectUri ?? "",
      accessToken,
    },
    anilistLocal: localClientId
      ? {
          api,
          clientId: localClientId,
          clientSecret: (process.env.ANILIST_LOCAL_CLIENT_SECRET ?? "").trim(),
          redirectUri:
            (process.env.ANILIST_LOCAL_REDIRECT_URI ?? "").trim() ||
            "http://127.0.0.1:5000/anilist/oauth/callback",
          accessToken,
        }
      : null,
    auth: {
      databasePath: (process.env.DATABASE_PATH ?? "").trim() || join(root, "data", "home-server.db"),
      registrationKey: (process.env.REGISTRATION_KEY ?? "").trim(),
      sessionTtlDays: positiveNumber(process.env.SESSION_TTL_DAYS, 30),
    },
    projects: {
      user: (config.github?.user ?? "").trim(),
      file: (config.github?.portfolioFile ?? "portfolio.md").trim() || "portfolio.md",
      token: (process.env.GITHUB_TOKEN ?? "").trim(),
      databasePath:
        (process.env.PROJECTS_DATABASE_PATH ?? "").trim() ||
        join(root, "data", "projects.db"),
    },
    templates: join(root, "templates"),
  };
}
