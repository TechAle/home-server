import { route } from "../../rules.js";
import { broadcast, notificationStatus } from "../notifications/hub.js";

/** ntfy bridge: test route and status for the debug screen. */
export default class NotificationsManager {
  test = route("/notifications/test", ["POST"])(async () =>
    broadcast({
      type: "test",
      title: "Notifica di test",
      body: "Se ricevi questa notifica, il server ha pubblicato su ntfy.",
    }),
  );

  status = route("/notifications/status", ["GET"])(async () => notificationStatus());
}
