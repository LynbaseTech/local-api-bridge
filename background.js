// 注意：MV3 service worker 环境
// 提供跨浏览器 API 兼容（Firefox 使用 browser.*，Chromium 使用 chrome.*）
const API = typeof browser !== "undefined" ? browser : chrome;

const DEFAULT_CFG = {
  ip: "127.0.0.1",
  port: 5000,
  enabled: true,
  allowedOrigins: ["http://localhost:3000", "https://domain.com"],
  historyLimit: 500,
};

// In-memory cache for config + history (persisted to storage)
let cfg = null;
let history = [];

async function loadConfig() {
  const raw = await new Promise((res) =>
    API.storage.local.get(["bridge_cfg", "bridge_history"], (r) => res(r))
  );
  cfg = raw.bridge_cfg || DEFAULT_CFG;
  history = raw.bridge_history || [];
}

async function saveConfig() {
  await new Promise((res) =>
    API.storage.local.set({ bridge_cfg: cfg }, () => res())
  );
}

async function saveHistory() {
  await new Promise((res) =>
    API.storage.local.set({ bridge_history: history }, () => res())
  );
}

// utility: push history with limit
function pushHistory(item) {
  history.unshift(item);
  if (history.length > (cfg.historyLimit || 500))
    history.length = cfg.historyLimit || 500;
  // 修复：不应该在 push 时重载配置，应当保存历史
  saveHistory();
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

async function ensureLoaded() {
  if (!cfg) await loadConfig();
}

async function pingService() {
  await ensureLoaded();
  const target = `http://${cfg.ip}:${cfg.port}/`;
  const start = Date.now();
  try {
    const resp = await fetch(target, { method: "HEAD" });
    return { ok: resp.ok, status: resp.status, ms: Date.now() - start };
  } catch (err) {
    return { ok: false, error: String(err), ms: Date.now() - start };
  }
}

function notifyFailure(title, message) {
  try {
    API.notifications?.create("", {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title,
      message,
    });
  } catch (e) {
    // ignore
  }
}

// 处理来自 content_script 和页面的消息
API.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    await ensureLoaded();
    const type = message?.type;

    if (type === "GET_CFG") {
      sendResponse(cfg);
      return;
    }

    if (type === "SET_CFG") {
      const newCfg = Object.assign({}, cfg, message?.cfg || {});
      cfg = newCfg;
      await saveConfig();
      sendResponse({ ok: true, cfg });
      return;
    }

    if (type === "PING_SERVICE") {
      const res = await pingService();
      sendResponse(res);
      return;
    }

    if (type === "GET_HISTORY") {
      const limit = Number(message?.limit || 100);
      sendResponse(history.slice(0, limit));
      return;
    }

    if (type === "CLEAR_HISTORY") {
      history = [];
      await saveHistory();
      sendResponse({ ok: true });
      return;
    }

    if (type === "TOGGLE_ENABLED") {
      cfg.enabled = !!message?.enabled;
      await saveConfig();
      sendResponse({ ok: true, enabled: cfg.enabled });
      return;
    }

    if (type === "GET_STATUS") {
      const ping = await pingService();
      sendResponse({ enabled: cfg.enabled, ip: cfg.ip, port: cfg.port, ping });
      return;
    }

    if (type === "BRIDGE_FETCH") {
      const origin = originFromSender(sender);
      const allowed = Array.isArray(cfg.allowedOrigins)
        ? cfg.allowedOrigins
        : [];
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
      const url = `http://${cfg.ip}:${cfg.port}${
        path.startsWith("/") ? path : "/" + path
      }`;
      const start = Date.now();
      try {
        const resp = await fetch(url, {
          method,
          headers,
          body: body
            ? typeof body === "string"
              ? body
              : JSON.stringify(body)
            : undefined,
        });
        const text = await resp.text();
        const item = {
          ts: Date.now(),
          origin,
          url,
          method,
          status: resp.status,
          ok: resp.ok,
          ms: Date.now() - start,
        };
        pushHistory(item);
        sendResponse({
          ok: resp.ok,
          status: resp.status,
          body: text,
          headers: {},
          ms: item.ms,
        });
      } catch (err) {
        const item = {
          ts: Date.now(),
          origin,
          url,
          method,
          status: 0,
          ok: false,
          error: String(err),
          ms: Date.now() - start,
        };
        pushHistory(item);
        notifyFailure("本地服务请求失败", `${method} ${url}\n${String(err)}`);
        sendResponse({ ok: false, error: String(err), ms: item.ms });
      }
      return;
    }

    // 未知消息类型
    sendResponse({ ok: false, error: "Unknown message type" });
  })();
  // 让 sendResponse 在异步任务完成后仍可用
  return true;
});

// 启动时加载配置
loadConfig();
