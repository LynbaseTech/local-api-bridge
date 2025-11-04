const API =
  typeof browser !== "undefined"
    ? browser
    : typeof chrome !== "undefined"
    ? chrome
    : null;
const qs = (id) => document.getElementById(id);

async function getCfg() {
  if (!API?.runtime?.sendMessage) return null;
  return new Promise((res) =>
    API.runtime.sendMessage({ type: "GET_CFG" }, (r) => res(r))
  );
}

async function setCfg(cfg) {
  if (!API?.runtime?.sendMessage) return { ok: false };
  return new Promise((res) =>
    API.runtime.sendMessage({ type: "SET_CFG", cfg }, (r) => res(r))
  );
}

async function pingService() {
  if (!API?.runtime?.sendMessage) return { ok: false };
  return new Promise((res) =>
    API.runtime.sendMessage({ type: "PING_SERVICE" }, (r) => res(r))
  );
}

async function getHistory(limit = 100) {
  if (!API?.runtime?.sendMessage) return [];
  return new Promise((res) =>
    API.runtime.sendMessage({ type: "GET_HISTORY", limit }, (r) => res(r))
  );
}

async function clearHistory() {
  if (!API?.runtime?.sendMessage) return { ok: false };
  return new Promise((res) =>
    API.runtime.sendMessage({ type: "CLEAR_HISTORY" }, (r) => res(r))
  );
}

function toCsv(items) {
  if (!items?.length) return "";
  const headers = Object.keys(items[0]);
  const esc = (v) => {
    if (v == null) return "";
    const s = String(v).replace(/\"/g, '""');
    if (/[,\n\"]/i.test(s)) return '"' + s + '"';
    return s;
  };
  const lines = [headers.join(",")].concat(
    items.map((it) => headers.map((h) => esc(it[h])).join(","))
  );
  return lines.join("\n");
}

function download(filename, content, mime = "text/plain") {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function init() {
  const cfg = await getCfg();
  if (cfg) {
    qs("ip").value = cfg.ip || "";
    qs("port").value = cfg.port || "";
    qs("enabled").checked = !!cfg.enabled;
    qs("allowedOrigins").value = (cfg.allowedOrigins || []).join("\n");
  }

  qs("saveBtn").addEventListener("click", async () => {
    const newCfg = {
      ip: qs("ip").value.trim() || "127.0.0.1",
      port: Number(qs("port").value) || 5000,
      enabled: qs("enabled").checked,
      allowedOrigins: qs("allowedOrigins")
        .value.split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
    };
    const res = await setCfg(newCfg);
    alert(res?.ok ? "保存成功" : "保存失败");
  });

  qs("testBtn").addEventListener("click", async () => {
    const res = await pingService();
    if (res?.ok) alert(`可达，状态 ${res.status}，耗时 ${res.ms}ms`);
    else alert(`不可达：${res?.error || "未知错误"}，耗时 ${res?.ms ?? "-"}ms`);
  });

  qs("loadHistory").addEventListener("click", async () => {
    const items = await getHistory(100);
    qs("historyOutput").textContent = JSON.stringify(items, null, 2);
  });

  qs("exportJson").addEventListener("click", async () => {
    const items = await getHistory(500);
    download(
      "local-api-bridge-history.json",
      JSON.stringify(items, null, 2),
      "application/json"
    );
  });

  qs("exportCsv").addEventListener("click", async () => {
    const items = await getHistory(500);
    download("local-api-bridge-history.csv", toCsv(items), "text/csv");
  });

  qs("clearHistory").addEventListener("click", async () => {
    const ok = confirm("确认清除所有历史记录？");
    if (!ok) return;
    const res = await clearHistory();
    if (res?.ok) qs("historyOutput").textContent = "";
    alert(res?.ok ? "已清除" : "清除失败");
  });
}

document.addEventListener("DOMContentLoaded", () => {
  // 在普通网页预览时，API 不存在；尽量避免报错
  try {
    init();
  } catch (e) {
    console.warn(e);
  }
});
