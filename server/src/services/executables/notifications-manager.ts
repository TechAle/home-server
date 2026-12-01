import { route } from "../../rules.js";
import {
  broadcast,
  getRecentNotifications,
  pollNotifications,
} from "../notifications/hub.js";

/** Notification history, polling and debug helpers. */
export default class NotificationsManager {
  test = route("/notifications/test", ["POST"])(async () =>
    broadcast({
      type: "test",
      title: "Notifica di test",
      body: "Se ricevi questa notifica, il client è iscritto al server.",
    }),
  );

  /** POST { since?: ISO timestamp } -> notifications created at/after it. */
  poll = route("/notifications/poll", ["POST"])(async req => {
    const body: unknown = req.body;
    const payload =
      body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const since =
      typeof payload.since === "string" && payload.since.trim()
        ? payload.since.trim()
        : undefined;

    return {
      notifications: await pollNotifications(since),
      serverTime: new Date().toISOString(),
    };
  });

  status = route("/notifications/status", ["GET"])(async () => ({
    recent: await getRecentNotifications(),
    serverTime: new Date().toISOString(),
  }));
}
