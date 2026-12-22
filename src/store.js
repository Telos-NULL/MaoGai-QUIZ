import { fingerprint, migrate } from "./sync/plan.js";
import { ref, watch, computed } from "vue";
import { openDB } from "idb";
import { empty, records, stats, validate, merge } from "./core";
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
  counts = computed(() => stats(rows.value));
export const plain = (x) => JSON.parse(JSON.stringify(x));
export const prefs = ref({
  dark: false,
  font: 18,
  auto: false,
  random: false,
  goal: 30,
  guide: false,
  ...migrate(),
});
let timer;
export function notify(text) {
  message.value = text;
  clearTimeout(timer);
  timer = setTimeout(() => (message.value = ""), 4500);
}
const failure = () =>
  (error.value = "本地保存失败，请导出备份并检查浏览器存储权限与空间");
export async function load() {
  try {
    const d = await db;
    const local = await d.get("kv", "state");
    if (local) {
      data.value = validate(local.data);
      Object.assign(prefs.value, migrate(local.prefs));
    }
    watch(
      () => fingerprint(data.value),
      () => {
        for (const b of Object.values(prefs.value.providers))
          if (b.repo) b.dirty = true;
      },
    );
    watch(
      [data, prefs],
      () => {
        d.put(
          "kv",
          plain({ data: data.value, prefs: prefs.value }),
          "state",
        ).catch(failure);
      },
      { deep: true },
    );
    ready.value = true;
  } catch {
    failure();
  }
}
export const pinned = ref(null);
export async function replace(incoming, join) {
  const d = await db;
  const before = plain(data.value);
  validate(incoming);
  await d.put("kv", before, "previous");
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
  if (confirm("恢复上一次导入或拉取前的本地记录？")) await replace(prev, false);
}
export function download() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data.value)], { type: "application/json" }),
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
