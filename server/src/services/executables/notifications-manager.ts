import { route } from "../../rules.js";
import { broadcast, recentNotifications, subscriberCount } from "../notifications/hub.js";

/** Test/status helpers for the in-app debug panel. */
export default class NotificationsManager {
  test = route("/notifications/test", ["POST"])(async () =>
    broadcast({
      type: "test",
      title: "Notifica di test",
      body: "Se vedi questo messaggio, il client è iscritto al server.",
    }),
  );

  status = route("/notifications/status", ["GET"])(async () => ({
    subscribers: subscriberCount(),
    recent: recentNotifications(),
  }));
}
