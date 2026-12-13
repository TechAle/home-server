/**
 * Express guard: every route loaded after this middleware needs a valid
 * session token, except the public routes listed below.
 *
 * The client sends it as `Authorization: Bearer <token>`.
 */
import type { NextFunction, Request, Response } from "express";
import { verifyDownload } from "../anime/download-token.js";
import { authenticate } from "./index.js";

const PUBLIC_ROUTES = new Map<string, Set<string>>();

function allow(method: string, path: string): void {
  const methods = PUBLIC_ROUTES.get(path) ?? new Set<string>();
  methods.add(method);
  PUBLIC_ROUTES.set(path, methods);
}

allow("POST", "/auth/login");
allow("POST", "/auth/register");
allow("GET", "/anilist/oauth/callback");
// The portfolio catalog is public; its sync endpoint is not.
allow("GET", "/projects");

/** Express routes ignore case and a trailing slash; the guard must too. */
function publicPath(path: string): string {
  const normalized = path.replace(/\/+$/, "").toLowerCase();
  return normalized || "/";
}

function isPublic(method: string, path: string): boolean {
  // Express serves HEAD from a GET handler.
  const normalizedMethod = method === "HEAD" ? "GET" : method;
  return PUBLIC_ROUTES.get(publicPath(path))?.has(normalizedMethod) ?? false;
}

export function bearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return "";
  return header.slice("Bearer ".length).trim();
}

export function requireAuth() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (isPublic(req.method, req.path)) {
      next();
      return;
    }

    // <video> range requests cannot carry the Bearer header, so the media route
    // accepts a short-lived HMAC-signed URL instead.
    if (
      (req.method === "GET" || req.method === "HEAD") &&
      req.path.startsWith("/downloads/")
    ) {
      const file = req.path.slice("/downloads/".length);
      if (verifyDownload(file, req.query.expires, req.query.sig)) {
        next();
        return;
      }
    }

    // The player WebView cannot send headers either: the opaque stream id is
    // the capability (random UUID, expires after six hours).
    if (
      (req.method === "GET" || req.method === "HEAD") &&
      req.path.startsWith("/anime/stream/")
    ) {
      next();
      return;
    }

    const token = bearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Missing API key." });
      return;
    }

    const user = authenticate(token);
    if (!user) {
      res.status(401).json({ error: "Invalid or expired API key." });
      return;
    }

    res.locals.user = user;
    next();
  };
}
