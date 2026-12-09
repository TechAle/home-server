/**
 * Public portfolio catalog.
 *
 * `GET /projects` is public and reads SQLite only. `POST /projects/sync` is
 * protected by the session guard like every other route. The daily task plus
 * the boot-time `syncIfStale` keep the catalog current.
 */
import type { ProjectsConfig } from "../../config.js";
import type { Logger } from "../../registry.js";
import { route, scheduledTask } from "../../rules.js";
import {
  createProjectsService,
  SYNC_INTERVAL_MS,
  type ProjectsService,
} from "../projects/service.js";

export default class ProjectsManager {
  private service: ProjectsService | null = null;

  configureProjects(config: ProjectsConfig, log: Logger): void {
    this.service = createProjectsService({ config, log });
    // The interval restarts on every boot; this covers short-lived containers.
    void this.service.syncIfStale();
  }

  projects = route("/projects", ["GET"])(async (_req, res) => {
    // The global middleware sends no-store for authenticated data; this route
    // is public and safe to cache. The portfolio may live on another origin.
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=600");
    res.setHeader("Access-Control-Allow-Origin", "*");
    return this.require().catalog();
  });

  sync = route("/projects/sync", ["POST"])(async () => this.require().sync());

  dailySync = scheduledTask(SYNC_INTERVAL_MS)(async () => {
    // Fire every 24h regardless of the stored timestamp: `syncIfStale` at
    // boot can be a few seconds short of the interval and would skip a tick,
    // leaving a 48h gap.
    await this.service?.sync();
  });

  private require(): ProjectsService {
    if (!this.service) {
      throw Object.assign(new Error("Projects service is not configured."), {
        status: 503,
      });
    }
    return this.service;
  }
}
