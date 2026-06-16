import { MSG_TYPES } from "../shared/message-types.js";

const API = typeof browser !== "undefined" ? browser : chrome;

async function fetchCfg() {
  return new Promise((res) =>
    API.runtime.sendMessage({ type: MSG_TYPES.GET_CFG }, (r) => res(r))
  );
}

async function fetchHistory(limit = 100) {
  return new Promise((res) =>
    API.runtime.sendMessage({ type: MSG_TYPES.GET_HISTORY, limit }, (r) => res(r))
  );
}

document.addEventListener("DOMContentLoaded", async () => {
  const elAllowed = document.getElementById("allowedOrigins");
  const elIp = document.getElementById("ip");
  const elPort = document.getElementById("port");
  const elEnabled = document.getElementById("enabled");
  const elHistory = document.getElementById("historyOutput");

  let currentCfg = await fetchCfg();
  if (currentCfg) {
    elAllowed.value = Array.isArray(currentCfg.allowedOrigins)
      ? currentCfg.allowedOrigins.join("\n")
      : "";
    elIp.value = currentCfg.ip || "127.0.0.1";
    elPort.value = currentCfg.port || 5000;
    elEnabled.checked = currentCfg.enabled !== false;
  }

  document.getElementById("saveBtn").addEventListener("click", async () => {
    const rawOrigins = elAllowed.value.split("\n");
    const allowedOrigins = rawOrigins.map((o) => o.trim()).filter(Boolean);
    const ip = elIp.value.trim() || "127.0.0.1";
    const port = Number(elPort.value) || 5000;
    const enabled = elEnabled.checked;

    const newCfg = { allowedOrigins, ip, port, enabled };
    API.runtime.sendMessage({ type: MSG_TYPES.SET_CFG, cfg: newCfg }, (res) => {
      if (res?.ok) alert("已保存");
      else alert("保存失败");
    });
  });

  document.getElementById("testBtn").addEventListener("click", async () => {
    API.runtime.sendMessage({ type: MSG_TYPES.PING_SERVICE }, (r) => {
      alert(
        r?.ok
          ? `可达，状态 ${r.status}，耗时 ${r.ms}ms`
          : `不可达：${r?.error || "未知"}，耗时 ${r?.ms ?? "-"}ms`
      );
    });
  });

  async function loadHist() {
    const arr = await fetchHistory(100);
    elHistory.textContent = JSON.stringify(arr, null, 2);
    return arr;
  }

  document.getElementById("loadHistory").addEventListener("click", loadHist);

  document.getElementById("clearHistory").addEventListener("click", () => {
    API.runtime.sendMessage({ type: MSG_TYPES.CLEAR_HISTORY }, (r) => {
      if (r?.ok) {
        elHistory.textContent = "";
        alert("已清除");
      }
    });
  });

  document.getElementById("exportJson").addEventListener("click", async () => {
    const arr = await fetchHistory(1000);
    const blob = new Blob([JSON.stringify(arr, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "local-api-bridge-history.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("exportCsv").addEventListener("click", async () => {
    const arr = await fetchHistory(1000);
    if (!arr.length) return;
    const headers = ["ts", "origin", "method", "url", "status", "ok", "ms"];
    const rows = [headers.join(",")];
    for (const row of arr) {
      rows.push(
        headers
          .map((h) => {
            let val = row[h];
            if (val === undefined) val = "";
            return `"${String(val).replace(/"/g, '""')}"`;
          })
          .join(",")
      );
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "local-api-bridge-history.csv";
    a.click();
    URL.revokeObjectURL(url);
  });

  loadHist();
});
