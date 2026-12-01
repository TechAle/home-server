import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serverRoot } from "../../config.js";
import type { AppNotification } from "./hub.js";

const dataDir = join(serverRoot, "data");
let historyPath = join(dataDir, "notifications-history.json");

/** Tests can point this at a throwaway file. */
export function configureHistoryPath(path: string): void {
  historyPath = path;
}

export async function loadHistory(): Promise<AppNotification[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(historyPath, "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AppNotification =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as AppNotification).id === "string" &&
        typeof (item as AppNotification).title === "string" &&
        typeof (item as AppNotification).body === "string" &&
        typeof (item as AppNotification).createdAt === "string",
    );
  } catch {
    return [];
  }
}

export async function saveHistory(items: AppNotification[]): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const temporary = `${historyPath}.tmp`;
  await writeFile(temporary, JSON.stringify(items), "utf8");
  await rename(temporary, historyPath);
}
