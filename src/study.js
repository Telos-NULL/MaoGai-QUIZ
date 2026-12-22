import { bank, byId, chapters, stats, shuffle, types } from "./core.js";
export const answered = (s, x) =>
  s.read ? !!x.seen : !!x.pick && !!(s.exam || x.at);
export const complete = (s) =>
  !!s.done ||
  (!s.exam && !s.timed && !s.eliminate && s.items.every((x) => answered(s, x)));
export const dueAt = (t) =>
  t.last +
  (t.streak ? [0, 1, 3, 7, 15, 30][Math.min(5, t.streak)] * 86400000 : 600000);
export function needsReview(data, id, t) {
  const limit = data.rule?.value ?? 3;
  return (
    !!t?.wrong &&
    t.lastWrong > (data.dismissed?.[id] || 0) &&
    (!limit || t.streak < limit)
  );
}
// Empty answers in old exams were timestamped on hand-in. An unfinished
// practice sheet without explicit skips is not evidence of a missed question.
export function coverage(data, rows) {
  const since = data.round?.time || 0;
  const current = rows.filter((r) => r.at >= since);
  const done = stats(current),
    miss = new Set();
  for (const s of data.sessions) {
    if (s.read || (s.exam && !s.done)) continue;
    for (const x of s.items) {
      if (done[x.id]) continue;
      if (x.skippedAt >= since || (s.exam && s.done >= since && !x.pick))
        miss.add(x.id);
    }
  }
  const order = data.round?.order?.map((id) => byId[id]) || bank;
  const fresh = order.filter((q) => !done[q.id] && !miss.has(q.id));
  const remaining = fresh.length ? fresh : order.filter((q) => miss.has(q.id));
  const target = remaining[0];
  const parts = chapters.map((_, i) => {
    const qs = bank.filter((q) => q.c === i);
    return {
      size: qs.length,
      count: qs.filter((q) => done[q.id]).length,
      miss: qs.filter((q) => miss.has(q.id)).length,
    };
  });
  return {
    done,
    miss,
    fresh,
    remaining,
    target,
    parts,
    current,
    total: Object.keys(done).length,
  };
}
export function daily(pool, n, progress, due, wrong) {
  const chosen = new Set();
  function add(list, quota) {
    for (const q of list) {
      if (quota <= 0 || chosen.size >= n) break;
      if (!chosen.has(q)) {
        chosen.add(q);
        quota--;
      }
    }
  }
  const mixed = shuffle(pool);
  add(
    mixed.filter((q) => !progress.done[q.id]),
    Math.round(n * 0.5),
  );
  add(
    mixed.filter((q) => due(q.id)),
    Math.round(n * 0.3),
  );
  add(
    mixed.filter((q) => wrong(q.id)),
    Math.round(n * 0.2),
  );
  add(mixed, n);
  return [...chosen];
}
export function strongPaper(pool, nums, rank) {
  return types.flatMap((type, i) => {
    const group = shuffle(pool.filter((q) => q.k === type));
    if (group.length < nums[i]) throw Error(type + "题数量不足，请扩大范围");
    return group.sort((a, b) => rank(b) - rank(a)).slice(0, nums[i]);
  });
}
export function combo(s) {
  let run = 0,
    best = 0;
  for (const x of s.items.filter((x) => x.at).sort((a, b) => a.at - b.at)) {
    run = x.pick === byId[x.id].a ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { run, best };
}
