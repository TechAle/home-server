import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serverRoot } from "../../config.js";

/** mediaId -> highest episode already notified. */
export type NotifiedState = Record<string, number>;

const dataDir = join(serverRoot, "data");
const statePath = join(dataDir, "notifications-state.json");

export async function loadNotifiedState(): Promise<NotifiedState> {
  try {
    const parsed: unknown = JSON.parse(await readFile(statePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const state: NotifiedState = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const episode = Number(value);
      if (Number.isInteger(episode) && episode >= 0) state[key] = episode;
    }
    return state;
  } catch {
    // Missing or corrupt state: start from scratch, never crash the scheduler.
    return {};
  }
}

export async function saveNotifiedState(state: NotifiedState): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const temporary = `${statePath}.tmp`;
  await writeFile(temporary, JSON.stringify(state), "utf8");
  await rename(temporary, statePath);
}
