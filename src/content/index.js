const API = typeof browser !== "undefined" ? browser : chrome;

const MSG_TYPES = {
  BRIDGE_FETCH: "BRIDGE_FETCH",
  BRIDGE_FETCH_RESPONSE: "BRIDGE_FETCH_RESPONSE",
  WS_CONNECT: "WS_CONNECT",
  WS_DISCONNECT: "WS_DISCONNECT",
  WS_MESSAGE: "WS_MESSAGE",
  WS_ERROR: "WS_ERROR",
  WS_OPEN: "WS_OPEN",
  WS_CLOSE: "WS_CLOSE",
};

let port = null;
let pingInterval = null;
let wasConnected = false; // 标记是否曾经成功连接过
const listeners = new Set();

function addMessageListener(fn) {
  listeners.add(fn);
}

function connectToBackground() {
  if (port) return true;
  try {
    port = API.runtime.connect({ name: "ws-bridge" });
  } catch (e) {
    port = null;
    // SW 尚未就绪，静默重试
    setTimeout(connectToBackground, 1000);
    return false;
  }

  port.onMessage.addListener((msg) => {
    if (msg.type === "PONG") return;
    if (msg.type === MSG_TYPES.BRIDGE_FETCH_RESPONSE) {
      window.postMessage(
        {
          __FROM_EXTENSION__: "LOCAL_BRIDGE",
          requestId: msg.requestId,
          response: {
            ok: msg.ok,
            status: msg.status,
            body: msg.body,
            headers: msg.headers || {},
            isBinary: msg.isBinary,
            error: msg.error,
            ms: msg.ms,
          },
        },
        "*",
      );
      return;
    }
    for (const fn of listeners) {
      fn(msg);
    }
  });

  port.onDisconnect.addListener(() => {
    const wasPrevConnected = wasConnected;
    port = null;
    clearInterval(pingInterval);
    if (wasPrevConnected) {
      console.warn(
        "Local API Bridge: Disconnected from background, reconnecting...",
      );
      for (const fn of listeners) {
        fn({ type: "WS_DISCONNECT_ALL" });
      }
    }
    wasConnected = false;
    setTimeout(connectToBackground, 1000);
  });

  wasConnected = true;

  pingInterval = setInterval(() => {
    if (port) {
      port.postMessage({ type: "PING" });
    }
  }, 20000);
  return true;
}

function sendMessageToBackground(msg) {
  if (!port) connectToBackground();
  if (port) port.postMessage(msg);
}

function setupPageBridge() {
  // 尝试连接 background（失败静默，SW 就绪后自动成功）
  connectToBackground();

  // Extension -> Page
  addMessageListener((msg) => {
    window.postMessage(
      {
        __FROM_EXTENSION__: "LOCAL_BRIDGE",
        payload: msg,
      },
      "*",
    );
  });

  // Page -> Extension
  window.addEventListener("message", (ev) => {
    if (!ev.data || ev.data.__FROM_PAGE__ !== "LOCAL_BRIDGE") return;

    const payload = ev.data.payload;
    if (!payload) return;

    if (payload.type === MSG_TYPES.BRIDGE_FETCH) {
      if (!port) connectToBackground();
      if (port) {
        port.postMessage({ ...payload, requestId: ev.data.requestId });
      }
    } else {
      sendMessageToBackground(payload);
    }
  });
}

// 1. Setup message routing
setupPageBridge();

// 2. Inject API script into the page context
const script = document.createElement("script");
script.src = chrome.runtime.getURL("src/inject/api.js");
script.onload = () => script.remove();
(document.head || document.documentElement).appendChild(script);
