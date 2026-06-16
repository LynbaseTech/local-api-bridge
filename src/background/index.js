import { ensureConfigLoaded, getConfig, saveConfig } from "../shared/config.js";
import { loadHistory, pushHistory, getHistory, clearHistory, notifyFailure } from "../shared/logger.js";
import { MSG_TYPES } from "../shared/message-types.js";
import { setupConnections } from "./connection.js";

const API = typeof browser !== "undefined" ? browser : chrome;

async function pingService() {
  await ensureConfigLoaded();
  const cfg = getConfig();
  const target = `http://${cfg.ip}:${cfg.port}/`;
  const start = Date.now();
  try {
    const resp = await fetch(target, { method: "HEAD" });
    return { ok: resp.ok, status: resp.status, ms: Date.now() - start };
  } catch (err) {
    return { ok: false, error: String(err), ms: Date.now() - start };
  }
}

function originFromSender(sender) {
  try {
    const url = sender?.tab?.url || sender?.url;
    if (!url) return null;
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch (e) {
    return null;
  }
}

async function refreshContentScripts() {
  await ensureConfigLoaded();
  const cfg = getConfig();
  const scriptId = "bridge-content-script";

  try {
    const existing = await API.scripting.getRegisteredContentScripts();
    if (existing.some(s => s.id === scriptId)) {
      await API.scripting.unregisterContentScripts({ ids: [scriptId] });
    }
  } catch (e) {
    console.warn("Failed to unregister scripts:", e);
  }

  if (!cfg.enabled || !cfg.allowedOrigins || cfg.allowedOrigins.length === 0) {
    return;
  }

  const matches = cfg.allowedOrigins.map((origin) => {
    try {
      const u = new URL(origin);
      return `${u.protocol}//${u.host}/*`;
    } catch (e) {
      return origin.includes("*") ? origin : `${origin}/*`;
    }
  });

  try {
    await API.scripting.registerContentScripts([
      {
        id: scriptId,
        matches: matches,
        js: ["src/content/index.js"],
        runAt: "document_start",
      },
    ]);
    console.log("Registered dynamic content scripts for:", matches);
  } catch (err) {
    console.error("Content script registration failed:", err);
  }
}

API.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    await ensureConfigLoaded();
    const cfg = getConfig();
    const type = message?.type;

    if (type === MSG_TYPES.GET_CFG) {
      sendResponse(cfg);
      return;
    }
    if (type === MSG_TYPES.SET_CFG) {
      const newCfg = await saveConfig(message.cfg || {});
      await refreshContentScripts();
      sendResponse({ ok: true, cfg: newCfg });
      return;
    }
    if (type === MSG_TYPES.PING_SERVICE) {
      const res = await pingService();
      sendResponse(res);
      return;
    }
    if (type === MSG_TYPES.GET_HISTORY) {
      const limit = Number(message?.limit || 100);
      sendResponse(getHistory(limit));
      return;
    }
    if (type === MSG_TYPES.CLEAR_HISTORY) {
      await clearHistory();
      sendResponse({ ok: true });
      return;
    }
    if (type === MSG_TYPES.TOGGLE_ENABLED) {
      const newCfg = await saveConfig({ enabled: !!message.enabled });
      await refreshContentScripts();
      sendResponse({ ok: true, enabled: newCfg.enabled });
      return;
    }
    if (type === MSG_TYPES.GET_STATUS) {
      const ping = await pingService();
      sendResponse({ enabled: cfg.enabled, ip: cfg.ip, port: cfg.port, ping });
      return;
    }

    if (type === MSG_TYPES.BRIDGE_FETCH) {
      const origin = originFromSender(sender);
      const allowed = Array.isArray(cfg.allowedOrigins) ? cfg.allowedOrigins : [];
      if (allowed.length && origin && !allowed.includes(origin)) {
        sendResponse({ ok: false, error: "Origin not allowed", origin });
        return;
      }

      if (!cfg.enabled) {
        sendResponse({ ok: false, error: "Bridge disabled" });
        return;
      }

      const opts = message;
      const path = opts.path || "";
      const method = (opts.method || "GET").toUpperCase();
      const headers = opts.headers || {};
      const body = opts.body;
      const url = `http://${cfg.ip}:${cfg.port}${path.startsWith("/") ? path : "/" + path}`;
      const start = Date.now();

      let fetchBody = undefined;
      if (body !== undefined && body !== null) {
        if (opts.isBase64Body) {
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
        const fetchHeaders = new Headers(headers);
        if (fetchBody instanceof ArrayBuffer && !fetchHeaders.has("Content-Type")) {
          fetchHeaders.set("Content-Type", "application/octet-stream");
        }

        const resp = await fetch(url, {
          method,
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

        pushHistory({ 
          ts: Date.now(), 
          origin, 
          url, 
          method, 
          status: resp.status, 
          ok: resp.ok, 
          ms: Date.now() - start,
          bridgeRole: message.bridgeRole,
          bridgeTaskName: message.bridgeTaskName
        }, cfg.historyLimit);

        sendResponse({
          ok: resp.ok,
          status: resp.status,
          body: respBody,
          headers: { "content-type": respContentType },
          isBinary,
          ms: Date.now() - start
        });
      } catch (err) {
        pushHistory({ 
          ts: Date.now(), 
          origin, 
          url, 
          method, 
          status: 0, 
          ok: false, 
          error: String(err), 
          ms: Date.now() - start,
          bridgeRole: message.bridgeRole,
          bridgeTaskName: message.bridgeTaskName
        }, cfg.historyLimit);
        notifyFailure("本地服务请求失败", `${method} ${url}\n${String(err)}`);
        sendResponse({ ok: false, error: String(err), ms: Date.now() - start });
      }
      return;
    }

    sendResponse({ ok: false, error: "Unknown message type" });
  })();
  return true;
});

// Init
(async () => {
  await ensureConfigLoaded();
  await loadHistory();
  await refreshContentScripts();
  setupConnections();
})();
