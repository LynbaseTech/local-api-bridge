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
const listeners = new Set();

function addMessageListener(fn) {
  listeners.add(fn);
}

function connectToBackground() {
  if (port) return;
  port = API.runtime.connect({ name: "ws-bridge" });
  
  port.onMessage.addListener((msg) => {
    if (msg.type === "PONG") return;
    if (msg.type === MSG_TYPES.BRIDGE_FETCH_RESPONSE) {
      window.postMessage({
        __FROM_EXTENSION__: "LOCAL_BRIDGE",
        requestId: msg.requestId,
        response: {
          ok: msg.ok,
          status: msg.status,
          body: msg.body,
          headers: msg.headers || {},
          isBinary: msg.isBinary,
          error: msg.error,
          ms: msg.ms
        },
      }, "*");
      return;
    }
    for (const fn of listeners) {
      fn(msg);
    }
  });

  port.onDisconnect.addListener(() => {
    console.warn("Local API Bridge: Disconnected from background, reconnecting...");
    port = null;
    clearInterval(pingInterval);
    // Notify page that connections are dropped
    for (const fn of listeners) {
      fn({ type: "WS_DISCONNECT_ALL" });
    }
    setTimeout(connectToBackground, 1000);
  });

  // Keep-alive heartbeat
  pingInterval = setInterval(() => {
    if (port) {
      port.postMessage({ type: "PING" });
    }
  }, 20000); // 20s
}

function sendMessageToBackground(msg) {
  if (!port) connectToBackground();
  if (port) port.postMessage(msg);
}

function setupPageBridge() {
  connectToBackground();

  // Extension -> Page
  addMessageListener((msg) => {
    window.postMessage({
      __FROM_EXTENSION__: "LOCAL_BRIDGE",
      payload: msg
    }, "*");
  });

  // Page -> Extension
  window.addEventListener("message", (ev) => {
    if (!ev.data || ev.data.__FROM_PAGE__ !== "LOCAL_BRIDGE") return;
    
    const payload = ev.data.payload;
    if (!payload) return;

    if (payload.type === MSG_TYPES.BRIDGE_FETCH) {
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
