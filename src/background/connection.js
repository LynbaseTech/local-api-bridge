import { MSG_TYPES } from "../shared/message-types.js";
import { handleWsConnect, handleWsMessage, handleWsDisconnect, handlePortDisconnect } from "./ws-manager.js";
import { getConfig, ensureConfigLoaded } from "../shared/config.js";
import { pushHistory, notifyFailure } from "../shared/logger.js";

const API = typeof browser !== "undefined" ? browser : chrome;

async function handleBridgeFetch(port, message) {
  await ensureConfigLoaded();
  const cfg = getConfig();

  const { requestId, method, path, headers = {}, body, isBase64Body } = message;
  const url = `http://${cfg.ip}:${cfg.port}${path.startsWith("/") ? path : "/" + path}`;
  const start = Date.now();

  let fetchBody = undefined;
  if (body !== undefined && body !== null) {
    if (isBase64Body) {
      const binaryStr = atob(body);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      fetchBody = bytes.buffer;
    } else if (typeof body === "string") {
      fetchBody = body;
    } else {
      fetchBody = JSON.stringify(body);
    }
  }

  try {
    const reqMethod = (method || "GET").toUpperCase();
    const fetchHeaders = new Headers(headers);
    if (fetchBody instanceof ArrayBuffer && !fetchHeaders.has("Content-Type")) {
      fetchHeaders.set("Content-Type", "application/octet-stream");
    }

    const resp = await fetch(url, {
      method: reqMethod,
      headers: fetchHeaders,
      body: fetchBody,
    });

    const respContentType = resp.headers.get("content-type") || "";
    const isBinary = /^(image|audio|video)\//.test(respContentType) ||
                     respContentType.includes("octet-stream") ||
                     respContentType.includes("zip");

    let respBody;
    if (isBinary) {
      const arrayBuffer = await resp.arrayBuffer();
      const uint8 = new Uint8Array(arrayBuffer);
      let binaryStr = "";
      for (let i = 0; i < uint8.length; i++) {
        binaryStr += String.fromCharCode(uint8[i]);
      }
      respBody = btoa(binaryStr);
    } else {
      respBody = await resp.text();
    }

    pushHistory({ ts: Date.now(), origin: port.sender?.origin, url, method: reqMethod, status: resp.status, ok: resp.ok, ms: Date.now() - start }, cfg.historyLimit);

    port.postMessage({
      type: MSG_TYPES.BRIDGE_FETCH_RESPONSE,
      requestId,
      ok: resp.ok,
      status: resp.status,
      body: respBody,
      headers: { "content-type": respContentType },
      isBinary,
      ms: Date.now() - start
    });
  } catch (err) {
    pushHistory({ ts: Date.now(), origin: port.sender?.origin, url, method: (method || "GET").toUpperCase(), status: 0, ok: false, error: String(err), ms: Date.now() - start }, cfg.historyLimit);
    notifyFailure("本地服务请求失败", `${method} ${url}\n${String(err)}`);
    port.postMessage({
      type: MSG_TYPES.BRIDGE_FETCH_RESPONSE,
      requestId,
      ok: false,
      error: String(err),
      ms: Date.now() - start
    });
  }
}

export function setupConnections() {
  API.runtime.onConnect.addListener((port) => {
    if (port.name !== "ws-bridge") return;
    
    port.onMessage.addListener((message) => {
      if (message.type === "PING") {
        port.postMessage({ type: "PONG" });
        return;
      }
      
      if (message.type === MSG_TYPES.BRIDGE_FETCH) {
        handleBridgeFetch(port, message);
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
