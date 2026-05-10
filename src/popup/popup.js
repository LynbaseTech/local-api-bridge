import { MSG_TYPES } from "../shared/message-types.js";

const API =
  typeof browser !== "undefined"
    ? browser
    : typeof chrome !== "undefined"
    ? chrome
    : null;

async function getStatus() {
  if (!API?.runtime?.sendMessage)
    return { enabled: false, ip: "-", port: "-", ping: { ok: false } };
  return new Promise((res) =>
    API.runtime.sendMessage({ type: MSG_TYPES.GET_STATUS }, (r) => res(r))
  );
}

async function toggleEnabled(nextEnabled) {
  if (!API?.runtime?.sendMessage) return { ok: false };
  return new Promise((res) =>
    API.runtime.sendMessage(
      { type: MSG_TYPES.TOGGLE_ENABLED, enabled: nextEnabled },
      (r) => res(r)
    )
  );
}

async function pingService() {
  if (!API?.runtime?.sendMessage) return { ok: false };
  return new Promise((res) =>
    API.runtime.sendMessage({ type: MSG_TYPES.PING_SERVICE }, (r) => res(r))
  );
}

function renderStatus(s) {
  document.getElementById("status").textContent = s.enabled
    ? "已启用"
    : "已停用";
  document.getElementById("target").textContent = `${s.ip}:${s.port}`;
  const ping = s.ping || {};
  document.getElementById("ping").textContent = ping.ok
    ? `可达(${ping.status}) ${ping.ms}ms`
    : `不可达 ${ping.ms ?? "-"}ms`;
}

async function refresh() {
  try {
    const s = await getStatus();
    renderStatus(s);
  } catch (e) {
    console.warn(e);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  refresh();

  document.getElementById("toggleBtn").addEventListener("click", async () => {
    const s = await getStatus();
    const res = await toggleEnabled(!s.enabled);
    if (res?.ok) refresh();
  });

  document.getElementById("testBtn").addEventListener("click", async () => {
    const r = await pingService();
    alert(
      r?.ok
        ? `可达，状态 ${r.status}，耗时 ${r.ms}ms`
        : `不可达：${r?.error || "未知"}，耗时 ${r?.ms ?? "-"}ms`
    );
    refresh();
  });

  document.getElementById("optionsBtn").addEventListener("click", () => {
    try {
      API.runtime.openOptionsPage();
    } catch (e) {
      // 退化处理：直接打开 options.html
      window.open(API.runtime.getURL("src/options/options.html"), "_blank");
    }
  });
});
