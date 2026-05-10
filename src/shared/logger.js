const API = typeof browser !== "undefined" ? browser : chrome;

let history = [];

export async function loadHistory() {
  const raw = await new Promise((res) =>
    API.storage.local.get(["bridge_history"], (r) => res(r))
  );
  history = raw.bridge_history || [];
}

export async function saveHistory() {
  await new Promise((res) =>
    API.storage.local.set({ bridge_history: history }, () => res())
  );
}

export function pushHistory(item, limit = 500) {
  history.unshift(item);
  if (history.length > limit) history.length = limit;
  saveHistory();
}

export function getHistory(limit = 100) {
  return history.slice(0, limit);
}

export async function clearHistory() {
  history = [];
  await saveHistory();
}

export function notifyFailure(title, message) {
  try {
    API.notifications?.create("", {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title,
      message,
    });
  } catch (e) {
    console.error("Notification failed", e);
  }
}
