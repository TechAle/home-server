/**
 * Entry point. Listens on port 5000 unless PORT is set.
 */
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { loadConfiguration } from "./config.js";
import { closeAuth } from "./services/auth/index.js";
import { attachNotificationSocket } from "./services/notifications/ws.js";

const config = await loadConfiguration();
const { app, registry } = await createApp(config);

const port = Number(process.env.PORT ?? 5000);
/** Loopback behind a reverse proxy (`HOST=127.0.0.1`), all interfaces otherwise. */
const host = (process.env.HOST ?? "").trim() || "0.0.0.0";

const server: Server = app.listen(port, host, () => {
  console.info(`[app] listening on http://${host}:${port}`);
  const { routes } = registry.snapshot();
  console.info(`[app] routes: ${routes.map((route) => `${route.method} ${route.url}`).join(", ")}`);
});

const notifications = attachNotificationSocket(server);

function shutdown(signal: string): void {
  console.info(`[app] ${signal} received, shutting down`);
  registry.stop();
  notifications.close();

  // Do not let a hung AniSaturn/AniList request block Docker's stop timeout.
  const force = setTimeout(() => {
    console.warn("[app] forced shutdown after 5s");
    server.closeAllConnections();
    closeAuth();
    process.exit(0);
  }, 5_000);
  force.unref();

  server.close(() => {
    clearTimeout(force);
    closeAuth();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
