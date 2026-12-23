import { learningStats } from "./study.js";
import { ask } from "./navigation";
import { fingerprint, migrate } from "./sync/plan.js";
import { ref, watch, computed } from "vue";
import { protect, unprotect } from "./vault.js";
import { openDB } from "idb";
import {
  empty,
  records,
  validate,
  merge,
  serializeProgress,
  checkpoint,
} from "./core";
const db = openDB("MaoGai-QUIZ-2023", 1, {
  upgrade(d) {
    d.createObjectStore("kv");
  },
});
export const data = ref(empty()),
  message = ref(""),
  ready = ref(false),
  error = ref("");
export const rows = computed(() => records(data.value)),
  counts = computed(() =>
    learningStats(rows.value, prefs.value.shareDuplicates),
  );
export const plain = (x) => JSON.parse(JSON.stringify(x));
export const prefs = ref({
  shareDuplicates: true,
  multiLeave: "ask",
  themeMode: "system",
  themeAnimation: true,
  font: 18,
  auto: false,
  random: false,
  goal: 30,
  guide: false,
  ...migrate(),
});
let timer;
export const syncSuccess = ref(false);
export function clearSuccess() {
  if (syncSuccess.value) {
    clearTimeout(timer);
    message.value = "";
    syncSuccess.value = false;
  }
}
export function notify(text, success = false) {
  syncSuccess.value = success === true;
  message.value = text;
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      message.value = "";
      syncSuccess.value = false;
    },
    syncSuccess.value ? 2500 : 4500,
  );
}
const failure = () =>
  (error.value = "本地保存失败，请导出备份并检查浏览器存储权限与空间");
const slot = (p) => "binding-v2:" + p;
// Whitelist persisted preferences. Credentials and runtime fields never reach state.
function snapshot() {
  const {
    themeMode,
    themeAnimation,
    font,
    auto,
    random,
    goal,
    guide,
    activeProvider,
    providers,
  } = prefs.value;
  const safe = {
    shareDuplicates: prefs.value.shareDuplicates,
    multiLeave: prefs.value.multiLeave,
    themeMode,
    themeAnimation,
    font,
    auto,
    random,
    goal,
    guide,
    activeProvider,
    providers: {},
  };
  for (const p of ["github", "gitee"]) {
    const {
      uncertain,
      log,
      sha,
      dirty,
      last,
      checked,
      auto,
      minutes,
      start,
      online,
      focus,
      practice,
      exam,
    } = providers[p];
    safe.providers[p] = {
      publicApproved: providers[p].publicApproved === true,
      files: providers[p].files,
      transport: providers[p].transport,
      v2: providers[p].v2 || 0,
      uncertain,
      log,
      sha,
      dirty,
      last,
      checked,
      auto,
      minutes,
      start,
      online,
      focus,
      practice,
      exam,
    };
  }
  return plain({ data: data.value, prefs: safe });
}
async function migrateCredentials(d) {
  const updates = [];
  for (const p of ["github", "gitee"]) {
    const b = prefs.value.providers[p];
    let record = await d.get("kv", slot(p));
    if (!record && (b.repo || b.vault)) {
      record = await protect(
        p,
        plain({ repo: b.repo, branch: b.branch, vault: b.vault }),
        b.vault ? "legacy" : "address",
      );
      updates.push([slot(p), record]);
    }
    Object.assign(b, {
      mode: record?.mode || "",
      repo: "",
      branch: "",
      vault: null,
    });
  }
  const { github, gitee } = prefs.value.providers;
  if (!github.mode || !gitee.mode)
    prefs.value.activeProvider = github.mode ? "github" : "gitee";
  const tx = d.transaction("kv", "readwrite");
  for (const [key, record] of updates) tx.store.put(record, key);
  tx.store.put(snapshot(), "state");
  await tx.done;
}
export async function readCredential(provider, password) {
  const d = await db;
  return unprotect(provider, await d.get("kv", slot(provider)), password);
}
export async function saveCredential(
  provider,
  payload,
  mode,
  password,
  signal,
) {
  const d = await db;
  const value =
    mode && mode !== "session"
      ? await protect(provider, payload, mode, password)
      : null;
  signal?.throwIfAborted();
  const tx = d.transaction("kv", "readwrite");
  const abort = () => {
    try {
      tx.abort();
    } catch {
      /* Already committed */
    }
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    await Promise.all([
      value
        ? tx.store.put(value, slot(provider))
        : tx.store.delete(slot(provider)),
      tx.done,
    ]);
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}
export async function load() {
  try {
    const d = await db;
    const local = await d.get("kv", "state");
    if (local) {
      data.value = validate(local.data);
      const { dark, themeMode, themeAnimation, ...saved } = migrate(
        local.prefs,
      );
      Object.assign(prefs.value, saved, {
        themeMode: ["light", "dark", "system"].includes(themeMode)
          ? themeMode
          : typeof dark === "boolean"
            ? dark
              ? "dark"
              : "light"
            : "system",
        themeAnimation: themeAnimation !== false,
      });
      await migrateCredentials(d);
    }
    watch(
      () => fingerprint(data.value),
      () => {
        for (const b of Object.values(prefs.value.providers))
          if (b.repo || b.mode) b.dirty = true;
      },
    );
    watch(
      [data, prefs],
      () => {
        d.put("kv", snapshot(), "state").catch(failure);
      },
      { deep: true },
    );
    ready.value = true;
  } catch {
    failure();
  }
}
export const pinned = ref(null);
export async function replace(incoming, join, signal) {
  checkpoint();
  const d = await db;
  const before = plain(data.value);
  validate(incoming);
  signal?.throwIfAborted();
  await d.put("kv", before, "previous");
  signal?.throwIfAborted();
  if (!join) {
    if (fingerprint(data.value) !== fingerprint(before))
      throw Error("本地进度已更新，请重新确认覆盖");
    data.value = incoming;
    return;
  }
  // Reconcile against live state after the backup, retaining the active reactive object.
  const next = merge(plain(data.value), incoming);
  const live = new Map(data.value.sessions.map((s) => [s.rev, s]));
  next.sessions = next.sessions.map((s) => live.get(s.rev) || s);
  if (
    pinned.value &&
    live.has(pinned.value.rev) &&
    !next.sessions.includes(pinned.value)
  ) {
    const current = pinned.value;
    current.parents.push(current.rev);
    current.rev = crypto.randomUUID();
    next.sessions.push(current);
    notify("其他设备更新了本次练习，已保留两份进度");
  }
  data.value = next;
}
export async function undo() {
  const prev = await (await db).get("kv", "previous");
  if (!prev) return notify("暂无可恢复的备份");
  if (await ask("恢复上一次导入或拉取前的本地记录？", "恢复备份", true))
    await replace(prev, false);
}
export function download() {
  checkpoint();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([serializeProgress(data.value)], { type: "application/json" }),
  );
  a.download = "maogai-" + Date.now() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function date(time) {
  return new Date(time).toLocaleString("zh-CN", { hour12: false });
}
export const pct = (n, total) =>
  total ? Math.round((n * 1000) / total) / 10 + "%" : "—";
