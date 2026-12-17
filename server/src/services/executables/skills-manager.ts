/**
 * Portfolio skills ratings service.
 *
 * `GET /skills` is public (the portfolio reads it from another origin);
 * `POST /skills` is guarded by the session token and accepts a map keyed by
 * skill slug, the same shape returned by GET. Every update is validated before
 * anything is written, and the full updated catalog is returned.
 */
import type { Request } from "express";
import type { ProjectsConfig } from "../../config.js";
import type { Logger } from "../../registry.js";
import { route } from "../../rules.js";
import { createSkillsService, type SkillsService } from "../skills/service.js";

function readBody(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  if (body === undefined || body === null) return {};
  if (typeof body !== "object" || Array.isArray(body)) {
    throw Object.assign(new Error("Body must be an object keyed by skill slug."), {
      status: 400,
    });
  }
  return body as Record<string, unknown>;
}

export default class SkillsManager {
  private service: SkillsService | null = null;

  configureProjects(config: ProjectsConfig, _log: Logger): void {
    this.service = createSkillsService({ databasePath: config.databasePath });
  }

  skills = route("/skills", ["GET"])(async (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.setHeader("Access-Control-Allow-Origin", "*");
    return this.require().listRated();
  });

  /** Full catalog (unrated included) for the authenticated editor. */
  all = route("/skills/all", ["GET"])(async () => this.require().list());

  update = route("/skills", ["POST"])(async (req) => {
    return this.require().update(readBody(req));
  });

  private require(): SkillsService {
    if (!this.service) {
      throw Object.assign(new Error("Skills service is not configured."), {
        status: 503,
      });
    }
    return this.service;
  }
}
