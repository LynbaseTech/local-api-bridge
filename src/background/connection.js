import { MSG_TYPES } from "../shared/message-types.js";
import { handleWsConnect, handleWsMessage, handleWsDisconnect, handlePortDisconnect } from "./ws-manager.js";
import { getConfig } from "../shared/config.js";

const API = typeof browser !== "undefined" ? browser : chrome;

export function setupConnections() {
  API.runtime.onConnect.addListener((port) => {
    if (port.name !== "ws-bridge") return;
    
    port.onMessage.addListener((message) => {
      if (message.type === "PING") {
        // Reply with PONG for keep-alive
        port.postMessage({ type: "PONG" });
        return;
      }
      
      const cfg = getConfig();
      const origin = port.sender?.origin;
      const allowed = Array.isArray(cfg.allowedOrigins) ? cfg.allowedOrigins : [];
      if (allowed.length && origin && !allowed.includes(origin)) {
        port.postMessage({ type: MSG_TYPES.WS_ERROR, connectionId: message.connectionId, error: "Origin not allowed" });
        return;
      }

      switch (message.type) {
        case MSG_TYPES.WS_CONNECT:
          handleWsConnect(port, message);
          break;
        case MSG_TYPES.WS_MESSAGE:
          handleWsMessage(message.connectionId, message.data);
          break;
        case MSG_TYPES.WS_DISCONNECT:
          handleWsDisconnect(message.connectionId);
          break;
      }
    });

    port.onDisconnect.addListener(() => {
      handlePortDisconnect(port);
    });
  });
}
