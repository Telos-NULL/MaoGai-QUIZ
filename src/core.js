import bank from "./questions.json" with { type: "json" };
export { bank };
export const byId = Object.fromEntries(bank.map((q) => [q.id, q]));
export const chapters = [
  "导论",
  "毛泽东思想及其历史地位",
  "新民主主义革命理论",
  "社会主义改造理论",
  "社会主义建设道路初步探索的理论成果",
  "中国特色社会主义理论体系的形成发展",
  "邓小平理论",
  "“三个代表”重要思想",
  "科学发展观",
];
export const types = ["单选", "判断", "多选"];
export const uid = () => crypto.randomUUID();
export const empty = () => ({
  schema: "maogai-2023/1",
  sessions: [],
  stars: {},
});
export function shuffle(xs) {
  const arr = [...xs];
  for (let i = arr.length - 1; i > 0; i--) {
    let j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export function paper(pool, counts = [15, 5, 5]) {
  return types.flatMap((k, i) => {
    const list = pool.filter((q) => q.k === k);
    if (
      !Number.isInteger(counts[i]) ||
      counts[i] < 0 ||
      counts[i] > list.length
    )
      throw Error(k + "题可用 " + list.length + " 道，请调整题量或范围");
    return shuffle(list).slice(0, counts[i]);
  });
}
export function validate(data) {
  const fail = () => {
    throw Error("进度文件格式不兼容或数据不完整，未导入");
  };
  if (
    data?.schema !== empty().schema ||
    !Array.isArray(data.sessions) ||
    !data.stars ||
    typeof data.stars !== "object"
  )
    fail();
  const r = data.round;
  if (
    r &&
    (!Number.isSafeInteger(r.n) ||
      r.n < 2 ||
      !Number.isFinite(r.time) ||
      typeof r.id !== "string" ||
      (r.order != null &&
        (!Array.isArray(r.order) ||
          r.order.length !== bank.length ||
          new Set(r.order).size !== bank.length ||
          r.order.some(
            (id) => typeof id !== "string" || !Object.hasOwn(byId, id),
          ))))
  )
    fail();
  if (
    data.rule &&
    (!Number.isFinite(data.rule.time) ||
      ![0, 1, 2, 3, 5].includes(data.rule.value))
  )
    fail();
  if (
    data.dismissed &&
    Object.entries(data.dismissed).some(
      ([id, t]) => !Object.hasOwn(byId, id) || !Number.isFinite(t),
    )
  )
    fail();
  for (const [id, s] of Object.entries(data.stars))
    if (
      !Object.hasOwn(byId, id) ||
      typeof s?.on !== "boolean" ||
      !Number.isFinite(s.time)
    )
      fail();
  for (const s of data.sessions) {
    if (
      !s?.id ||
      typeof s.id !== "string" ||
      typeof s.name !== "string" ||
      !Number.isFinite(s.start) ||
      !Number.isFinite(s.time) ||
      !Array.isArray(s.items) ||
      !s.items.length ||
      !Number.isInteger(s.pos) ||
      !s.items[s.pos] ||
      !Array.isArray(s.parents) ||
      !s.rev
    )
      fail();
    if (
      (s.exam || s.timed) &&
      (!Number.isFinite(s.until) ||
        !Array.isArray(s.points) ||
        s.points.length !== 3 ||
        !s.points.every(Number.isFinite))
    )
      fail();
    for (const x of s.items) {
      const q = byId[x?.id];
      if (
        !Object.hasOwn(byId, x?.id) ||
        typeof x.order !== "string" ||
        [...x.order].sort().join("") !== Object.keys(q.o).join("") ||
        typeof x.pick !== "string" ||
        !/^[ABCD]*$/.test(x.pick) ||
        !x.event ||
        [x.roundId, x.skipRoundId].some(
          (v) => v != null && typeof v !== "string",
        ) ||
        (x.skippedAt != null && !Number.isFinite(x.skippedAt)) ||
        (x.at && !Number.isFinite(x.at))
      )
        fail();
    }
  }
  return data;
}
// Record ancestry at checkpoints so edits to one task on two devices can coexist.
export function merge(a, b) {
  validate(a);
  validate(b);
  const out = structuredClone(a);
  // A round advances monotonically; break simultaneous starts deterministically.
  for (const key of ["round", "rule"]) {
    const x = out[key],
      y = b[key];
    if (
      y &&
      (!x ||
        (y.n || 0) > (x.n || 0) ||
        (y.n === x.n &&
          (y.time > x.time ||
            (y.time === x.time && (y.id || y.value) > (x.id || x.value)))))
    )
      out[key] = y;
  }
  for (const [id, time] of Object.entries(b.dismissed || {})) {
    const map = (out.dismissed ??= {});
    map[id] = Math.max(map[id] || 0, time);
  }
  for (const [id, star] of Object.entries(b.stars)) {
    if (!out.stars[id] || star.time > out.stars[id].time) out.stars[id] = star;
  }
  for (const s of b.sessions) {
    const group = out.sessions.filter((t) => t.id === s.id);
    if (group.some((t) => t.rev === s.rev || t.parents.includes(s.rev)))
      continue;
    out.sessions = out.sessions.filter(
      (t) => t.id !== s.id || !s.parents.includes(t.rev),
    );
    out.sessions.push(s);
  }
  return out;
}
export function records(data) {
  const map = new Map();
  for (const s of data.sessions) {
    if (s.read || (s.exam && !s.done)) continue;
    for (const x of s.items)
      if (x.at && x.pick) {
        const prev = map.get(x.event);
        if (!prev || prev.at < x.at)
          map.set(x.event, { ...x, name: s.name, ok: x.pick === byId[x.id].a });
      }
  }
  return [...map.values()].sort((a, b) => a.at - b.at);
}
export function stats(rows) {
  const out = {};
  for (const r of rows) {
    const t = (out[r.id] ??= { count: 0, wrong: 0, streak: 0 });
    t.count++;
    if (!r.ok) t.lastWrong = r.at;
    t.wrong += Number(!r.ok);
    t.streak = r.ok ? t.streak + 1 : 0;
    t.last = r.at;
  }
  return out;
}

export function serializeProgress(data, compact = false) {
  return JSON.stringify(data, null, compact ? 0 : 2) + "\n";
}
export const examScore = (s) =>
  s.items.reduce(
    (v, x) =>
      v + (x.pick === byId[x.id].a ? s.points[types.indexOf(byId[x.id].k)] : 0),
    0,
  );

// Only unpublished revisions from this page can be coalesced. An export or sync
// snapshot may become the parent of edits from a different device.
let unpublished = new WeakMap();
export function checkpoint() {
  unpublished = new WeakMap();
}
export function revise(s) {
  if (unpublished.get(s) !== s.rev) s.parents.push(s.rev);
  s.rev = uid();
  unpublished.set(s, s.rev);
}
