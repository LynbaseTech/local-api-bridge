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
  // 1. Generic Classifier (Decoupled from specific business logic)
  // Trigger: Any state-changing request (POST/PUT/DELETE/PATCH) or explicitly marked
  const isTrigger = item.bridgeRole === "trigger" || ["POST", "PUT", "DELETE", "PATCH"].includes(item.method);
  
  // Related: Any explicitly marked related request, or GET requests that follow a trigger
  const isRelated = item.bridgeRole === "related" || item.method === "GET";

  // Find a recent active task (same origin and within 2 minutes)
  let activeTask = history.find(
    (h) =>
      h.type === "task" &&
      h.origin === item.origin &&
      item.ts - h.lastTs < 120000 &&
      !h.completed
  );

  if (isTrigger) {
    // --- Scheme 2: Task-based Grouping (Start New Task) ---
    const newTask = {
      type: "task",
      id: "task_" + Math.random().toString(36).slice(2, 9),
      ts: item.ts,
      lastTs: item.ts,
      origin: item.origin,
      method: item.method,
      url: item.url,
      status: item.status,
      ok: item.ok,
      steps: [], // Sub-requests
      count: 1,
    };
    history.unshift(newTask);
  } else if (activeTask && (isRelated || activeTask.steps.length < 50)) {
    // --- Scheme 2: Task-based Grouping (Append to Task) ---
    const steps = activeTask.steps;
    const lastStep = steps[steps.length - 1];

    // --- Scheme 1: Sequential Collapsing (Inside Task) ---
    if (
      lastStep &&
      lastStep.method === item.method &&
      lastStep.url === item.url &&
      lastStep.status === item.status
    ) {
      lastStep.count = (lastStep.count || 1) + 1;
      lastStep.lastTs = item.ts;
      lastStep.ms = item.ms;
      lastStep.avgMs = Math.round(((lastStep.avgMs || lastStep.ms) * (lastStep.count - 1) + item.ms) / lastStep.count);
    } else {
      steps.push({ ...item, count: 1, lastTs: item.ts, avgMs: item.ms });
    }
    activeTask.lastTs = item.ts;
    // Mark as completed if we see a successful view result
    if (item.url.includes("/view") && item.ok) activeTask.completed = true;
  } else {
    // --- Scheme 1: Sequential Collapsing (Standalone Request) ---
    const last = history[0];
    if (
      last &&
      last.type !== "task" &&
      last.method === item.method &&
      last.url === item.url &&
      last.status === item.status
    ) {
      last.count = (last.count || 1) + 1;
      last.lastTs = item.ts;
      last.ms = item.ms;
      last.avgMs = Math.round(((last.avgMs || last.ms) * (last.count - 1) + item.ms) / last.count);
    } else {
      history.unshift({
        ...item,
        type: "single",
        count: 1,
        lastTs: item.ts,
        avgMs: item.ms,
      });
    }
  }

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
