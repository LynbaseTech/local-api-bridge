const API = typeof browser !== "undefined" ? browser : chrome;

export const DEFAULT_CFG = {
  ip: "127.0.0.1",
  port: 8188,
  enabled: true,
  allowedOrigins: [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    "https://langd.studio",
    "https://www.langd.studio"
  ],
  historyLimit: 500,
};

let currentCfg = null;

export async function loadConfig() {
  const raw = await new Promise((res) =>
    API.storage.local.get(["bridge_cfg"], (r) => res(r))
  );
  currentCfg = raw.bridge_cfg || DEFAULT_CFG;
  return currentCfg;
}

export async function saveConfig(cfg) {
  currentCfg = { ...currentCfg, ...cfg };
  await new Promise((res) =>
    API.storage.local.set({ bridge_cfg: currentCfg }, () => res())
  );
  return currentCfg;
}

export function getConfig() {
  return currentCfg;
}

export async function ensureConfigLoaded() {
  if (!currentCfg) {
    await loadConfig();
  }
  return currentCfg;
}
