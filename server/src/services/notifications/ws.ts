import type { Server, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { authenticate } from "../auth/index.js";
import type { Logger } from "../../registry.js";
import { recentNotifications, subscriberCount, subscribe } from "./hub.js";

export interface NotificationSocket {
  close(): void;
}

function bearer(header: string | undefined): string {
  if (!header?.startsWith("Bearer ")) return "";
  return header.slice("Bearer ".length).trim();
}

/**
 * WebSocket endpoint `/notifications?token=…`.
 *
 * The connection itself is the subscription: the client connects after login
 * and receives every broadcast until it closes or logs out.
 */
export function attachNotificationSocket(
  server: Server,
  log: Logger = console,
): NotificationSocket {
  const wss = new WebSocketServer({ noServer: true });
  const alive = new WeakSet<WebSocket>();

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/notifications") {
      socket.destroy();
      return;
    }

    const token = url.searchParams.get("token") ?? bearer(req.headers.authorization);
    const user = authenticate(token);
    if (!user) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, ws => {
      const send = (payload: unknown): void => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
      };

      alive.add(ws);
      ws.on("pong", () => alive.add(ws));

      send({
        type: "hello",
        user: { id: user.id, username: user.username },
        serverTime: new Date().toISOString(),
        subscribers: subscriberCount() + 1,
      });

      const history = recentNotifications();
      if (history.length > 0) {
        send({ type: "history", notifications: history });
      }

      const unsubscribe = subscribe(send);
      ws.on("close", () => {
        unsubscribe();
        log.info?.(`[notifications] ${user.username} disconnected (${subscriberCount()} left)`);
      });
      ws.on("error", () => {
        unsubscribe();
        ws.terminate();
      });
      ws.on("message", data => {
        if (String(data) === "ping") send({ type: "pong", serverTime: new Date().toISOString() });
      });

      log.info?.(`[notifications] ${user.username} subscribed (${subscriberCount()} total)`);
    });
  };

  server.on("upgrade", onUpgrade);

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref();

  return {
    close() {
      clearInterval(heartbeat);
      server.off("upgrade", onUpgrade);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
