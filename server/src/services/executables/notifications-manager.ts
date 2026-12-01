import { route } from "../../rules.js";
import { broadcast, notificationStatus } from "../notifications/hub.js";
import { saveNtfyConfig } from "../notifications/ntfy.js";

/** ntfy bridge: test, status and runtime topic editing for the Debug screen. */
export default class NotificationsManager {
  test = route("/notifications/test", ["POST"])(async () =>
    broadcast({
      type: "test",
      title: "Notifica di test",
      body: "Se ricevi questa notifica, il server ha pubblicato su ntfy.",
    }),
  );

  status = route("/notifications/status", ["GET"])(async () => notificationStatus());

  config = route("/notifications/config", ["PUT"])(async req => {
    const body: unknown = req.body;
    const payload =
      body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    saveNtfyConfig({ topic: payload.topic, url: payload.url });
    return notificationStatus();
  });
}
