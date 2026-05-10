import { getConfig } from "../shared/config.js";
import { MSG_TYPES } from "../shared/message-types.js";
import { pushHistory, notifyFailure } from "../shared/logger.js";

// Maps connectionId to native WebSocket instance
const wsConnections = new Map();
// Maps connectionId to Chrome runtime Port
const extPorts = new Map();

export function handleWsConnect(port, message) {
  const cfg = getConfig();
  if (!cfg.enabled) {
    port.postMessage({ type: MSG_TYPES.WS_ERROR, error: "Bridge is disabled", connectionId: message.connectionId });
    return;
  }
  
  const { connectionId, path = "" } = message;
  const url = `ws://${cfg.ip}:${cfg.port}${path.startsWith("/") ? path : "/" + path}`;
  
  try {
    const ws = new WebSocket(url);
    wsConnections.set(connectionId, ws);
    extPorts.set(connectionId, port);
    
    ws.onopen = () => {
      pushHistory({ ts: Date.now(), origin: port.sender?.origin, url, method: "WS_OPEN", ok: true });
      port.postMessage({ type: MSG_TYPES.WS_OPEN, connectionId });
    };
    
    ws.onmessage = async (event) => {
      let data = event.data;
      if (data instanceof Blob) {
        data = await data.text(); // Convert blob to text for postMessage transfer
      }
      port.postMessage({ type: MSG_TYPES.WS_MESSAGE, connectionId, data });
    };
    
    ws.onerror = (error) => {
      pushHistory({ ts: Date.now(), origin: port.sender?.origin, url, method: "WS_ERROR", ok: false, error: "WebSocket Error" });
      port.postMessage({ type: MSG_TYPES.WS_ERROR, connectionId, error: "WebSocket Error" });
    };
    
    ws.onclose = (event) => {
      wsConnections.delete(connectionId);
      port.postMessage({ type: MSG_TYPES.WS_CLOSE, connectionId, code: event.code, reason: event.reason, wasClean: event.wasClean });
    };

  } catch (err) {
    notifyFailure("WebSocket Connection Failed", String(err));
    port.postMessage({ type: MSG_TYPES.WS_ERROR, connectionId, error: String(err) });
  }
}

export function handleWsMessage(connectionId, data) {
  const ws = wsConnections.get(connectionId);
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(data);
  }
}

export function handleWsDisconnect(connectionId) {
  const ws = wsConnections.get(connectionId);
  if (ws) {
    ws.close(1000, "Client Disconnected");
    wsConnections.delete(connectionId);
  }
  extPorts.delete(connectionId);
}

export function handlePortDisconnect(port) {
  // Find all connections associated with this port and close them
  for (const [connectionId, p] of extPorts.entries()) {
    if (p === port) {
      handleWsDisconnect(connectionId);
    }
  }
}
