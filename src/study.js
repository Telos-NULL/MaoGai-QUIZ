import { bank, byId, chapters, stats, shuffle, types } from "./core.js";
// Require exact question text, type, keyed options and answer. Never change source IDs.
const groups = new Map(),
  aliases = new Map();
for (const q of bank) {
  const key = JSON.stringify([q.t, q.k, q.o, q.a]);
  if (!groups.has(key)) groups.set(key, []);
  const group = groups.get(key);
  group.push(q.id);
  aliases.set(q.id, group);
}
export const duplicates = [...groups.values()].filter((g) => g.length > 1);
export const relatives = (id, share = true) => (share ? aliases.get(id) : [id]);
export function uniqueQuestions(qs, share = true) {
  if (!share) return qs;
  const seen = new Set();
  return qs.filter((q) => {
    const key = aliases.get(q.id)[0];
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function learningStats(rows, share = true) {
  if (!share) return stats(rows);
  const out = stats(rows.map((r) => ({ ...r, id: aliases.get(r.id)[0] })));
  for (const group of duplicates)
    if (out[group[0]]) for (const id of group) out[id] = out[group[0]];
  return out;
}
export const roundKey = (data) => data.round?.id ?? "initial";
export const inRound = (data, id, time) =>
  id != null ? id === roundKey(data) : time >= (data.round?.time || 0);
export function recordSkip(x, data) {
  if (x.at) return;
  x.skippedAt = Date.now();
  x.skipRoundId = roundKey(data);
}
export function recordAnswer(x, data, time = Date.now()) {
  x.at = time;
  x.roundId = roundKey(data);
  delete x.skippedAt;
  delete x.skipRoundId;
}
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
export function coverage(data, rows, share = true) {
  const current = rows.filter((r) => inRound(data, r.roundId, r.at));
  const done = learningStats(current, share),
    miss = new Set();
  const obsolete = [],
    suspect = [];
  for (const s of data.sessions) {
    if (s.read || (s.exam && !s.done)) continue;
    for (const [i, x] of s.items.entries()) {
      const skip = !!x.skippedAt && inRound(data, x.skipRoundId, x.skippedAt);
      if (done[x.id]) {
        if (skip) obsolete.push({ s, x });
        continue;
      }
      if (
        skip ||
        (s.exam && s.done && !x.pick && inRound(data, x.roundId, s.done))
      )
        miss.add(x.id);
      // Pre-fix jumps wrote the same timestamp to several adjacent questions.
      if (
        skip &&
        !s.exam &&
        !x.pick &&
        !x.skipRoundId &&
        [s.items[i - 1], s.items[i + 1]].some(
          (y) => y?.skippedAt === x.skippedAt && !y.skipRoundId,
        )
      )
        suspect.push({ s, x });
    }
  }
  const order = data.round?.order?.map((id) => byId[id]) || bank;
  const fresh = order.filter((q) => !done[q.id] && !miss.has(q.id));
  const remaining = uniqueQuestions(
    fresh.length ? fresh : order.filter((q) => miss.has(q.id)),
    share,
  );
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
    obsolete,
    suspect,
    share,
    roundId: roundKey(data),
    since: data.round?.time || 0,
    fresh,
    remaining,
    target,
    parts,
    current,
    total: Object.keys(done).length,
  };
}
// Snapshot grades remain immutable. A later submission can satisfy an old
// blank without being counted as a correct answer on the original sheet.
export function covered(s, x, p) {
  if (answered(s, x) || s.read) return false;
  const t = p.done[x.id];
  if (!t) return false;
  return !!(
    s.done ||
    s.track ||
    (s.name === "章节练习" &&
      !s.repeat &&
      !s.exam &&
      !s.timed &&
      (!s.roundId || s.roundId === p.roundId)) ||
    ["顺序练习", "漏刷补齐", "补刷未答", "未刷练习"].includes(s.name) ||
    t.last > s.start
  );
}
export function canResumeByProgress(s) {
  return (
    !s.exam &&
    !s.read &&
    !s.timed &&
    !s.repeat &&
    !s.eliminate &&
    s.name !== "连对挑战"
  );
}
export function filled(s, p) {
  return (
    !s.done &&
    canResumeByProgress(s) &&
    s.items.some((x) => !answered(s, x)) &&
    s.items.every((x) => answered(s, x) || covered(s, x, p))
  );
}
export function remainingBlanks(s, p) {
  return uniqueQuestions(
    s.items
      .filter((x) => !answered(s, x) && !covered(s, x, p))
      .map((x) => byId[x.id]),
    p.share,
  );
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
  pool = uniqueQuestions(pool);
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
