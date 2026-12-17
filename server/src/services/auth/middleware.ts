/**
 * Express guard: every route loaded after this middleware needs a valid
 * session token, except the public routes listed below.
 *
 * The client sends it as `Authorization: Bearer <token>`.
 */
import type { NextFunction, Request, Response } from "express";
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
// The portfolio reads skill ratings from another origin; editing is protected.
allow("GET", "/skills");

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
