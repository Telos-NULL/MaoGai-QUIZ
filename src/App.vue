<script setup>
import { triggerRef, nextTick } from "vue";
import SelectMenu from "./components/SelectMenu.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import HomeNotices from "./components/HomeNotices.vue";
import {
  ask,
  question,
  layer,
  showLayer,
  closeLayer,
  startNavigation,
  visit,
  back,
} from "./navigation";
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import {
  LockKeyhole,
  Settings,
  CircleAlert,
  ListRestart,
  Timer,
  House,
  BookOpen,
  History,
  Settings2,
  Bookmark,
  Cloud,
  RefreshCw,
  ArrowRight,
  Shuffle,
  Layers,
  ClipboardList,
  BookMarked,
  Target,
  ChevronRight,
  Star,
  Flag,
  Sun,
  CircleHelp,
  Check,
} from "@lucide/vue";
import {
  answered,
  complete,
  coverage,
  covered,
  filled,
  canResumeByProgress,
  remainingBlanks,
  relatives,
  duplicates,
  uniqueQuestions,
  recordSkip,
  recordAnswer,
  roundKey,
  daily,
  combo,
  dueAt,
  needsReview,
  strongPaper,
} from "./study";
import {
  records,
  bank,
  byId,
  chapters,
  types,
  shuffle,
  paper,
  uid,
} from "./core";
import {
  data,
  plain,
  replace,
  rows,
  counts,
  prefs,
  pinned,
  load,
  message,
  syncSuccess,
  clearSuccess,
  error,
  ready,
  notify,
  date,
  pct,
} from "./store";
import Sync from "./Sync.vue";
const nav = [
  ["首页", House],
  ["题库", BookOpen],
  ["错题", BookMarked],
  ["历史", History],
  ["我的", Settings2],
];
const modes = [
  ["章节练习", Layers, "按章巩固"],
  ["随机练习", Shuffle, "打乱题序"],
  ["专项练习", Target, "自由选题"],
  ["模拟考试", ClipboardList, "25 题 · 100 分"],
  ["背题模式", Bookmark, "直接看答案"],
  ["每日练习", Sun, "新题与复习"],
  ["错题强化", BookMarked, "集中纠错"],
  ["漏刷补齐", ListRestart, "补做跳过题"],
  ["收藏练习", Star, "我的收藏"],
  ["考前冲刺", Timer, "错漏与易错"],
];
const syncPanel = ref(null);
import {
  config as binding,
  bound,
  busy as syncing,
  cancelSync,
  phase,
  state as syncState,
  unlocked,
  run,
  trigger,
} from "./sync/engine";
watch(
  () => [binding.value.repo, binding.value.branch, prefs.value.activeProvider],
  clearSuccess,
);
const problem = computed(
  () =>
    bound.value &&
    ["需要处理", "等待重试", "写入待确认", "离线模式"].includes(
      syncState.value,
    ),
);
const wideScreen = matchMedia("(min-width: 961px)");
const expanded = ref(wideScreen.matches);
function resizeModes() {
  expanded.value = wideScreen.matches;
}
function syncNow() {
  if (syncing.value) return cancelSync();
  if (!unlocked.value) {
    go("同步");
    return;
  }
  run();
}
function setupCloud(p) {
  closeGuide(() => {
    go("同步");
    if (p) syncPanel.value.select(p);
  });
}
const page = ref("首页"),
  guide = ref(0),
  mode = ref(""),
  sel = ref([]),
  kind = ref("全部"),
  filter = ref("全部"),
  limit = ref(30),
  query = ref(""),
  showAll = ref(false),
  historyType = ref("全部"),
  detail = ref(null);
const custom = ref(false),
  nums = ref([15, 5, 5]),
  points = ref([4, 4, 4]),
  minutes = ref(30),
  active = ref(null),
  now = ref(Date.now()),
  card = ref(false),
  review = ref(false),
  reveal = ref(false);
const sessions = computed(() =>
  [...data.value.sessions].sort((a, b) => b.time - a.time),
);
const unique = (qs) => uniqueQuestions(qs, prefs.value.shareDuplicates);
const progress = computed(() =>
  coverage(data.value, rows.value, prefs.value.shareDuplicates),
);
const archived = (s) => filled(s, progress.value);
const closed = (s) => complete(s) || archived(s);
const pending = computed(() => sessions.value.filter((s) => !closed(s)));
const settled = (s, x) =>
  canResumeByProgress(s) && covered(s, x, progress.value);
const blank = (s, x) => !answered(s, x) && !settled(s, x);
const detailRows = computed(() =>
  detail.value
    ? rows.value
        .filter((r) =>
          relatives(detail.value.id, prefs.value.shareDuplicates).includes(
            r.id,
          ),
        )
        .reverse()
    : [],
);
const diagnostic = computed(() => {
  const p = progress.value;
  return {
    actual: new Set(p.current.map((x) => x.id)).size,
    unique: uniqueQuestions(p.current).length,
    filled: sessions.value.filter(archived).length,
    events:
      data.value.sessions.reduce(
        (n, s) =>
          n +
          (s.read || (s.exam && !s.done)
            ? 0
            : s.items.filter((x) => x.at && x.pick).length),
        0,
      ) - rows.value.length,
  };
});

function recalculate() {
  triggerRef(data);
  notify("已按答题历史重新计算");
}
async function cleanSkips() {
  if (
    !(await ask(
      "旧版跳题时可能将相邻题同时标为跳过。清除这些标记后，没有其他漏刷依据的题会回到未刷。将备份当前数据，保留作答和考试成绩。",
      "清除疑似标记",
      true,
    ))
  )
    return;
  if (syncing.value) return notify("请等待同步完成");
  try {
    const draft = plain(data.value);
    const report = coverage(draft, records(draft), prefs.value.shareDuplicates);
    const touched = new Set();
    for (const { s, x } of report.suspect) {
      delete x.skippedAt;
      touched.add(s);
    }
    if (!touched.size) return notify("没有需要清理的标记");
    for (const s of touched) {
      s.parents.push(s.rev);
      s.rev = uid();
    }
    await replace(draft, false);
    notify("已清除 " + report.suspect.length + " 条标记，已备份原进度");
  } catch (e) {
    notify(e.message);
  }
}
const recentTasks = computed(() =>
  pending.value.filter((s) => !s.track && s.name !== "顺序练习").slice(0, 3),
);

const roundNo = computed(() => data.value.round?.n || 1);
const cardFilter = ref("全部");
const cardItems = computed(() =>
  active.value.items
    .map((x, i) => ({ x, i }))
    .filter(
      ({ x }) =>
        cardFilter.value === "全部" ||
        (cardFilter.value === "标记" ? x.flag : blank(active.value, x)),
    ),
);
function nextBlank() {
  const s = active.value;
  const start = review.value ? lookPos.value : s.pos;
  for (let n = 1; n <= s.items.length; n++) {
    const i = (start + n) % s.items.length;
    if (blank(s, s.items[i])) return jump(i);
  }
  notify("已全部作答");
}
const nextSection = computed(() => {
  if (!active.value || data.value.round?.order) return null;
  const last = byId[active.value.items.at(-1).id].c;
  return progress.value.fresh.find((q) => q.c > last);
});
function continueSection() {
  if (active.value.name !== "章节练习" || !nextSection.value)
    return continueStudy();
  create(
    progress.value.fresh.filter((q) => q.c === nextSection.value.c),
    "章节练习",
  );
}
function continueStudy() {
  const p = progress.value;
  if (!p.target) return;
  const mixed = !!data.value.round?.order;
  const group = p.remaining.filter((q) => mixed || q.c === p.target.c);
  const ids = new Set(group.map((q) => q.id));
  const task = pending.value.find(
    (s) =>
      (!s.roundId || s.roundId === p.roundId) &&
      (s.track === roundNo.value ||
        (!data.value.round && s.name === "顺序练习")) &&
      s.items.some((x) => x.id === p.target.id && !x.at) &&
      s.items.every(
        (x) => x.at || x.skippedAt || ids.has(x.id) || settled(s, x),
      ),
  );
  if (task) {
    task.pos = task.items.findIndex((x) => x.id === p.target.id);
    open(task);
    return;
  }
  create(
    group,
    mixed ? "乱序学习" : chapter(p.target.c) + " · 顺序练习",
    false,
    null,
    true,
  );
}
async function newRound(random) {
  if (
    progress.value.target ||
    !(await ask(
      "仅重新计算本轮覆盖进度，保留历史、错题、收藏及考试成绩。",
      "开始新一轮",
    ))
  )
    return;
  data.value.round = {
    n: roundNo.value + 1,
    id: uid(),
    time: Date.now(),
    order: random ? shuffle(bank.map((q) => q.id)) : null,
  };
  continueStudy();
}

const list = computed(() =>
  sessions.value.filter(
    (s) =>
      historyType.value === "全部" ||
      (historyType.value === "考试"
        ? s.exam
        : historyType.value === "未完成"
          ? !closed(s)
          : !s.exam),
  ),
);

const matchingTasks = computed(() =>
  pending.value
    .filter(
      (s) =>
        s.name === mode.value &&
        (!sel.value.length ||
          s.items.every((x) => sel.value.includes(byId[x.id].c))) &&
        (mode.value !== "每日练习" ||
          new Date(s.start).toDateString() ===
            new Date(now.value).toDateString()),
    )
    .slice(0, 3),
);
const today = computed(
  () =>
    rows.value.filter(
      (r) =>
        new Date(r.at).toDateString() === new Date(now.value).toDateString(),
    ).length,
);
const wrong = (id) => needsReview(data.value, id, counts.value[id]);
const mastered = (id) =>
  counts.value[id]?.streak >= (data.value.rule?.value || 3);
const due = (id) => counts.value[id] && dueAt(counts.value[id]) <= now.value;
const dueList = computed(() =>
  unique(bank.filter((q) => due(q.id))).sort(
    (a, b) => dueAt(counts.value[a.id]) - dueAt(counts.value[b.id]),
  ),
);
const wrongList = computed(() => unique(bank.filter((q) => wrong(q.id))));
function dismiss(id) {
  for (const other of relatives(id, prefs.value.shareDuplicates))
    (data.value.dismissed ??= {})[other] = Date.now();
}
const rank = (q) =>
  (wrong(q.id) ? 100 : 0) +
  (progress.value.miss.has(q.id) ? 80 : 0) +
  (due(q.id) ? 30 : 0) +
  (counts.value[q.id]?.wrong || 0);
const weak = computed(() =>
  chapters
    .map((_, i) => {
      const list = rows.value.filter((r) => byId[r.id].c === i);
      return {
        i,
        n: list.length,
        rate: list.filter((r) => r.ok).length / (list.length || 1),
      };
    })
    .filter((x) => x.n)
    .sort((a, b) => a.rate - b.rate),
);
const extraModes = [
  "未刷练习",
  "易错强化",
  "待巩固练习",
  "智能复习",
  "遗忘复习",
  "错题消灭",
  "薄弱章节",
  "强化考试",
  "限时挑战",
  "连对挑战",
];
const presets = {
  错题强化: "错题",
  漏刷补齐: "漏刷",
  收藏练习: "收藏",
  未刷练习: "未刷",
  易错强化: "易错",
  待巩固练习: "待巩固",
  智能复习: "到期复习",
  遗忘复习: "到期复习",
  错题消灭: "错题",
  考前冲刺: "考前冲刺",
};
const retries = computed(() => {
  const s = active.value;
  const select = (fn) => s.items.filter(fn).map((x) => byId[x.id]);
  return [
    ["重练错题", select((x) => answered(s, x) && x.pick !== byId[x.id].a)],
    ["补刷未答", remainingBlanks(s, progress.value)],
    ["练习标记", select((x) => x.flag)],
  ];
});
const star = (id) => data.value.stars[id]?.on;
function toggle(id) {
  data.value.stars[id] = { on: !star(id), time: Date.now() };
}
const allFilters = [
  "全部",
  "未刷",
  "漏刷",
  "历史错题",
  "当前答错",
  "待巩固",
  "到期复习",
  "考前冲刺",
  "错题",
  "易错",
  "收藏",
  "已掌握",
  "非全选多选",
];
const filtered = computed(() =>
  bank.filter((q) => {
    const t = counts.value[q.id];
    return (
      (!sel.value.length || sel.value.includes(q.c)) &&
      (kind.value === "全部" || q.k === kind.value) &&
      {
        全部: true,
        未刷: !progress.value.done[q.id] && !progress.value.miss.has(q.id),
        漏刷: progress.value.miss.has(q.id),
        历史错题: !!t?.wrong,
        当前答错: t?.streak === 0,
        待巩固: wrong(q.id) && t.streak > 0,
        到期复习: filter.value === "到期复习" && due(q.id),
        考前冲刺:
          filter.value === "考前冲刺" &&
          (wrong(q.id) || progress.value.miss.has(q.id) || due(q.id)),
        错题: wrong(q.id),
        易错: wrong(q.id) && t.wrong >= 3,
        收藏: star(q.id),
        已掌握: mastered(q.id),
        非全选多选: q.k === "多选" && q.a !== "ABCD",
      }[filter.value] &&
      (!query.value ||
        [q.t, ...Object.values(q.o), q.id]
          .join(" ")
          .includes(query.value.trim()))
    );
  }),
);
const pool = computed(() =>
  page.value === "错题" ? unique(filtered.value) : filtered.value,
);
const fullChapter = computed(
  () =>
    page.value === "组卷" &&
    mode.value === "章节练习" &&
    sel.value.length === 1 &&
    progress.value.parts[sel.value[0]].count ===
      progress.value.parts[sel.value[0]].size,
);
const candidates = computed(() => {
  const qs = exam.value ? uniqueQuestions(pool.value) : unique(pool.value);
  if (
    mode.value === "章节练习" &&
    filter.value === "全部" &&
    !limit.value &&
    kind.value === "全部"
  ) {
    const rest = qs.filter((q) => !progress.value.done[q.id]);
    return rest;
  }
  return qs;
});
const visible = ref(30);
watch([kind, filter, sel, query], () => (visible.value = 30), { deep: true });
const item = computed(
    () => active.value?.items[review.value ? lookPos.value : active.value.pos],
  ),
  q = computed(() => byId[item.value?.id]);
const shown = computed(
  () =>
    review.value ||
    active.value?.read ||
    reveal.value ||
    (!active.value?.exam && item.value?.at),
);
const exam = computed(() => ["模拟考试", "强化考试"].includes(mode.value));
const remaining = computed(() =>
  Math.max(0, Math.ceil((active.value?.until - now.value) / 1000)),
);
const chapter = (i) => (i ? "第" + "一二三四五六七八"[i - 1] + "章" : "导论");
function taskName(s) {
  const c = byId[s.items[0].id].c;
  return s.name === "章节练习" && s.items.every((x) => byId[x.id].c === c)
    ? chapter(c) + " · " + s.name
    : s.name;
}
function taskProgress(s) {
  const c = byId[s.items[0].id].c;
  const part = progress.value.parts[c];
  if (
    s.name === "章节练习" &&
    !s.repeat &&
    (!s.roundId || s.roundId === progress.value.roundId) &&
    s.items.every((x) => byId[x.id].c === c) &&
    (s.wholeChapter || s.items.length === part.size)
  )
    return part;
  return {
    count: s.items.filter((x) => !blank(s, x)).length,
    size: s.items.length,
  };
}
function taskLabel(s) {
  const { count, size } = taskProgress(s);
  return "已完成 " + count + " / " + size + " · 剩余 " + (size - count) + " 题";
}
const count = (s) => s.items.filter((x) => answered(s, x)).length;
const right = (s) =>
  s.items.filter((x) => x.at && x.pick === byId[x.id].a).length;
import { examScore as marks, revise } from "./core";
const duration = (sec) =>
  Math.floor(sec / 60) + "分" + Math.floor(sec % 60) + "秒";
const answer = (x) =>
  [...x.order]
    .map((v, i) =>
      byId[x.id].a.includes(v)
        ? byId[x.id].k === "判断"
          ? byId[x.id].o[v]
          : "ABCD"[i]
        : "",
    )
    .join("");
// Only grade submitted multi-select answers. Use the displayed order for letters.
const multiResult = computed(() => {
  if (
    !shown.value ||
    active.value.read ||
    q.value.k !== "多选" ||
    !answered(active.value, item.value)
  )
    return null;
  const { order, pick } = item.value;
  const result = { picked: "", missed: "", wrong: "", states: {} };
  [...order].forEach((key, i) => {
    const chosen = pick.includes(key);
    const right = q.value.a.includes(key);
    const letter = "ABCD"[i];
    if (chosen) result.picked += letter;
    if (right && !chosen) result.missed += letter;
    if (!right && chosen) result.wrong += letter;
    result.states[key] = right
      ? chosen
        ? "correct"
        : "missed"
      : chosen
        ? "bad"
        : "";
  });
  return result;
});
const fields = {
  page,
  mode,
  sel,
  kind,
  filter,
  limit,
  query,
  showAll,
  historyType,
  custom,
  nums,
  points,
  minutes,
  review,
  reveal,
};
function snapshot() {
  const state = {
    scroll: window.scrollY,
    visible: visible.value,
    look: lookPos.value,
    session: ["练习", "结果"].includes(page.value) ? active.value : null,
  };
  for (const [k, r] of Object.entries(fields))
    state[k] = Array.isArray(r.value) ? [...r.value] : r.value;
  return state;
}
async function restore(state) {
  clearTimeout(autoTimer);
  const s = state.session;
  const session =
    s &&
    (sessions.value.find(
      (x) => x === s || (x.id === s.id && x.rev === s.rev),
    ) ||
      sessions.value.find((x) => x.id === s.id && x.parents.includes(s.rev)));
  active.value = session || null;
  for (const [k, r] of Object.entries(fields)) r.value = state[k];
  if (["练习", "结果"].includes(page.value)) {
    if (!session) page.value = "历史";
    else if (closed(session) && !review.value) page.value = "结果";
    else if (!closed(session)) {
      review.value = false;
      page.value = "练习";
    }
  }
  lookPos.value = state.look;
  lastTick = Date.now();
  tick();
  await nextTick();
  visible.value = state.visible;
  await nextTick();
  window.scrollTo(0, state.scroll);
}
function go(p, replace = false) {
  if (!replace && (p === page.value || !visit(p === "首页"))) return false;
  clearTimeout(autoTimer);
  page.value = p;
  card.value = false;
  detail.value = null;
  reveal.value = false;
  if (["题库", "错题", "组卷"].includes(p)) {
    sel.value = [];
    kind.value = "全部";
    filter.value = p === "错题" ? "错题" : "全部";
    query.value = "";
    showAll.value = false;
  }
  window.scrollTo(0, 0);
  return true;
}
function setup(m, i) {
  go("组卷");
  mode.value = m;
  custom.value = false;
  nums.value = [15, 5, 5];
  points.value = [4, 4, 4];
  minutes.value = 30;
  limit.value = m === "每日练习" ? prefs.value.goal : m === "随机练习" ? 30 : 0;
  if (i != null) sel.value = [i];
  if (presets[m]) filter.value = presets[m];
  if (m === "薄弱章节" && weak.value.length) sel.value = [weak.value[0].i];
  if (m === "限时挑战") minutes.value = 5;
  if (m === "考前冲刺") limit.value = 30;
}
function start() {
  try {
    let qs = [...candidates.value];
    if (!exam.value && (!Number.isInteger(limit.value) || limit.value < 0))
      throw Error("请填写有效题量");
    if (exam.value) {
      if (
        nums.value.some((n) => !Number.isSafeInteger(n) || n < 0) ||
        !nums.value.some(Boolean)
      )
        throw Error("请填写有效题量");
      if (
        !Number.isInteger(minutes.value) ||
        minutes.value < 1 ||
        points.value.some((n) => !(n > 0))
      )
        throw Error("请填写有效时长和分值");
      qs =
        mode.value === "强化考试"
          ? strongPaper(qs, nums.value, rank)
          : paper(qs, nums.value);
    } else {
      if (["随机练习", "每日练习", "专项练习"].includes(mode.value))
        qs = shuffle(qs);
      if (mode.value === "每日练习")
        qs = daily(qs, limit.value || qs.length, progress.value, due, wrong);
      if (["错题强化", "易错强化", "考前冲刺"].includes(mode.value))
        qs.sort((a, b) => rank(b) - rank(a));
      if (mode.value === "智能复习")
        qs.sort(
          (a, b) => dueAt(counts.value[a.id]) - dueAt(counts.value[b.id]),
        );
      if (mode.value === "遗忘复习")
        qs.sort((a, b) => counts.value[a.id].last - counts.value[b.id].last);
      if (["连对挑战", "限时挑战"].includes(mode.value)) qs = shuffle(qs);
      if (
        mode.value === "限时挑战" &&
        (!Number.isInteger(minutes.value) ||
          minutes.value < 1 ||
          minutes.value > 1440)
      )
        throw Error("限时范围为 1 至 1440 分钟");
      if (limit.value) qs = qs.slice(0, Math.max(0, limit.value));
    }
    create(qs, mode.value, exam.value);
  } catch (e) {
    notify(e.message);
  }
}
function create(qs, name, isExam = false, source = null, track = false) {
  if (layer.value || page.value === "练习") return;
  if (!qs.length) return notify("当前范围没有可练习的题目");
  const time = Date.now(),
    mins = source?.mins || minutes.value;
  const s = {
    id: uid(),
    rev: uid(),
    parents: [],
    start: time,
    time,
    seconds: 0,
    pos: 0,
    name,
    exam: isExam,
    track: track ? roundNo.value : 0,
    roundId: roundKey(data.value),
    wholeChapter:
      name === "章节练习" &&
      sel.value.length === 1 &&
      filter.value === "全部" &&
      !limit.value &&
      kind.value === "全部",
    repeat:
      (name === "章节练习" &&
        (filter.value !== "全部" || !!limit.value || kind.value !== "全部")) ||
      !!source ||
      name === "重新练习本章" ||
      name === "单题练习" ||
      name === "重练错题",
    timed: name === "限时挑战",
    eliminate: name === "错题消灭",
    read: name === "背题模式",
    mins,
    until: time + mins * 60000,
    points: [...(source?.points || points.value)],
    items: qs.map((q, i) => ({
      event: uid(),
      id: q.id,
      order:
        source?.items[i].order ||
        (prefs.value.random && q.k !== "判断"
          ? shuffle([...Object.keys(q.o)]).join("")
          : Object.keys(q.o).join("")),
      pick: "",
    })),
  };
  data.value.sessions.push(s);
  open(data.value.sessions.at(-1));
}
let lastTick = Date.now(),
  autoTimer,
  interval;
watch(
  () => (page.value === "练习" && !review.value ? active.value : null),
  (s) => (pinned.value = s),
  { flush: "sync" },
);
function touch(s = active.value) {
  s.time = Date.now();
  revise(s);
}
function open(s, look = false) {
  cardFilter.value = "全部";
  if (
    !look &&
    !closed(s) &&
    canResumeByProgress(s) &&
    !blank(s, s.items[s.pos])
  ) {
    const next = s.items.findIndex((x) => blank(s, x));
    if (next >= 0) s.pos = next;
  }
  if (!go(closed(s) && !look ? "结果" : "练习")) return;
  active.value = s;
  review.value = look;
  lastTick = now.value = Date.now();
  if (closed(s) && !look) return;
  if (look) {
    lookPos.value = 0;
    return;
  }
  touch();
  if (s.read) item.value.seen = true;
  tick();
}
const lookPos = ref(0);
async function checkDraft() {
  const s = active.value,
    x = item.value;
  if (
    s.exam ||
    s.read ||
    review.value ||
    x.at ||
    !x.pick ||
    q.value.k !== "多选" ||
    reveal.value
  )
    return true;
  let action = prefs.value.multiLeave;
  if (action === "ask") {
    const result = await ask(
      "这道多选题尚未提交。已选 " +
        [...x.order]
          .map((k, i) => (x.pick.includes(k) ? "ABCD"[i] : ""))
          .join("、")
          .replace(/、+/g, "、")
          .replace(/^、|、$/g, "") +
        "。",
      "提交并继续",
      false,
      "暂时跳过",
    );
    if (!result || active.value !== s || s.done || x !== item.value)
      return false;
    action = result === true ? "auto" : "draft";
  }
  if (action === "auto") {
    submit();
    clearTimeout(autoTimer);
    if (s.done) return false;
  }
  return true;
}
const questionMeta = ref(null);
async function jump(i, forward = false) {
  if (card.value) return closeLayer(() => jump(i, forward));
  if (i < 0 || i >= active.value.items.length) return;
  if (!review.value && i === active.value.pos) return;
  clearTimeout(autoTimer);
  if (!(await checkDraft())) return;
  const viewed = reveal.value;
  reveal.value = false;
  card.value = false;
  if (review.value) lookPos.value = i;
  else {
    const s = active.value;
    if (!s.read && !s.exam && forward) {
      if (blank(s, item.value)) recordSkip(item.value, data.value);
      while (i < s.items.length && settled(s, s.items[i])) i++;
      if (i >= s.items.length) {
        reveal.value = viewed;
        touch();
        return finish(s, false, true);
      }
    }
    active.value.pos = i;
    touch();
    if (active.value.read) item.value.seen = true;
  }
  await nextTick();
  questionMeta.value?.scrollIntoView({ block: "start", behavior: "instant" });
}
function choose(k) {
  if (
    (active.value.exam || active.value.timed) &&
    Date.now() >= active.value.until &&
    !review.value
  ) {
    finish(active.value, true);
    return;
  }
  if (shown.value || !k) return;
  const x = item.value;
  if (q.value.k === "多选")
    x.pick = x.pick.includes(k)
      ? x.pick.replace(k, "")
      : [...x.pick, k].sort().join("");
  else x.pick = k;
  touch();
  if (!active.value.exam && q.value.k !== "多选") submit();
}
function submit() {
  if (shown.value || active.value.exam || !item.value.pick) return;
  if (active.value.timed && Date.now() >= active.value.until)
    return finish(active.value, true);
  item.value.event = uid();
  recordAnswer(item.value, data.value);
  touch();
  if (prefs.value.auto && item.value.pick === q.value.a)
    autoTimer = setTimeout(() => {
      if (active.value.track && complete(active.value)) finish(active.value);
      else jump(active.value.pos + 1, true);
    }, 750);
}
async function finish(s, timeout = false, draftChecked = false) {
  if (s.done) return;
  if (!draftChecked && !timeout && s === active.value && !(await checkDraft()))
    return;
  const n = s.items.filter((x) => blank(s, x)).length;
  if (
    !timeout &&
    !(s.track && !n) &&
    !(await ask(
      (n ? "还有 " + n + " 道未完成。" : "") +
        (s.exam ? "确认交卷？" : "结束本次练习？"),
      s.exam ? "交卷" : "结束练习",
      true,
    ))
  )
    return;
  if (s.done) return;
  const end = Math.min(Date.now(), s.exam || s.timed ? s.until : Infinity);
  if (!s.exam && !s.read && blank(s, s.items[s.pos]))
    recordSkip(s.items[s.pos], data.value);
  if (s.timed) s.seconds = (end - s.start) / 1000;
  if (s.exam) {
    for (const x of s.items) {
      recordAnswer(x, data.value, end);
      x.roundId =
        s.roundId ??
        (end >= (data.value.round?.time || 0)
          ? roundKey(data.value)
          : "initial");
      x.event = uid();
    }
    s.seconds = (end - s.start) / 1000;
  }
  s.done = end;
  touch(s);
  if (page.value === "练习" && s === active.value) {
    if (layer.value) closeLayer();
    go("结果", true);
  }
  if (s.exam ? binding.value.exam : binding.value.practice)
    trigger(s.exam ? "考试交卷" : "练习结束");
  if (timeout) notify(s.exam ? "考试时间已到，已自动交卷" : "挑战时间已到");
}
function tick() {
  const t = Date.now();
  if (
    page.value === "练习" &&
    !review.value &&
    !active.value.exam &&
    !document.hidden
  ) {
    active.value.seconds += Math.min(2, (t - lastTick) / 1000);
  }
  lastTick = now.value = t;
  for (const s of pending.value)
    if ((s.exam || s.timed) && s.until <= t) finish(s, true);
}
function key(e) {
  if (layer.value) {
    if (e.key === "Escape") {
      e.preventDefault();
      back();
    }
    return;
  }
  if (
    page.value !== "练习" ||
    guide.value ||
    detail.value ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return;
  const i = "abcd".indexOf(e.key.toLowerCase()),
    p = review.value ? lookPos.value : active.value.pos;
  if (e.key === "Escape") back();
  if (e.key === "ArrowLeft") jump(p - 1);
  if (e.key === "ArrowRight" || e.key === " ") {
    e.preventDefault();
    jump(p + 1, true);
  }
  if (e.key === "Enter") {
    e.preventDefault();
    submit();
  }
  if (e.key.toLowerCase() === "f") toggle(q.value.id);
  if (i >= 0 || /^[1-4]$/.test(e.key))
    choose(item.value.order[i >= 0 ? i : Number(e.key) - 1]);
}
function retryEliminate() {
  const left = retries.value.slice(0, 2).flatMap((x) => x[1]);
  create(shuffle(left), "错题消灭");
}
function showGuide() {
  clearTimeout(autoTimer);
  if (
    showLayer((system) => {
      if (system && guide.value > 1) {
        guide.value--;
        showGuide();
      } else {
        guide.value = 0;
        prefs.value.guide = true;
      }
    })
  )
    guide.value = guide.value || 1;
}
function closeGuide(after) {
  closeLayer(typeof after === "function" ? after : null);
}
function showDetail(q) {
  clearTimeout(autoTimer);
  if (showLayer(() => (detail.value = null))) detail.value = q;
}
function toggleCard() {
  if (card.value) return closeLayer();
  if (!matchMedia("(max-width:960px)").matches) {
    document.querySelector("aside")?.scrollIntoView({ block: "nearest" });
    return;
  }
  if (showLayer(() => (card.value = false))) {
    clearTimeout(autoTimer);
    card.value = true;
  }
}
let stopNavigation;
import { useUpdates } from "./updates";
const { version, checking, checkUpdate, waiting, later, upgrade } = useUpdates(
  computed(
    () =>
      ready.value &&
      !error.value &&
      !syncing.value &&
      !guide.value &&
      !layer.value &&
      ["我的", "首页", "历史", "题库", "错题", "结果"].includes(page.value),
  ),
);
onMounted(async () => {
  wideScreen.addEventListener("change", resizeModes);
  await load();
  stopNavigation = startNavigation(
    snapshot,
    restore,
    () =>
      page.value === "练习" &&
      active.value?.exam &&
      !active.value.done &&
      !review.value,
  );
  if (!prefs.value.guide) showGuide();
  tick();
  interval = setInterval(tick, 1000);
  window.addEventListener("keydown", key);
});
onUnmounted(() => {
  wideScreen.removeEventListener("change", resizeModes);
  stopNavigation?.();
  clearInterval(interval);
  window.removeEventListener("keydown", key);
});
import { themes, useTheme } from "./theme";
const { dark, hint, chooseTheme, cycleTheme } = useTheme();
const themeLabel = computed(
  () => themes.find((t) => t.id === prefs.value.themeMode).label,
);
const exams = computed(() => sessions.value.filter((s) => s.done && s.exam));
const recent = computed(() =>
  Array.from({ length: 7 }, (_, i) => {
    let d = new Date(now.value);
    d.setDate(d.getDate() - 6 + i);
    return {
      day: d.getDate(),
      n: rows.value.filter(
        (r) => new Date(r.at).toDateString() === d.toDateString(),
      ).length,
    };
  }),
);
</script>
<template>
  <div v-if="error" class="alert">{{ error }}</div>
  <template v-if="ready"
    ><ConfirmDialog v-if="question" />
    <header :inert="!!(guide || detail || card)">
      <div class="wrap flex">
        <strong class="brand" @click="go('首页')"
          ><img src="/icon.svg" />毛概刷题</strong
        >
        <nav>
          <button
            v-for="[name, icon] in nav"
            :class="{ selected: page === name }"
            @click="go(name)"
          >
            <component :is="icon" />{{ name }}
          </button>
        </nav>
        <div class="flex end">
          <button title="使用教程" @click="showGuide"><CircleHelp /></button
          ><button
            title="切换主题"
            :aria-label="'切换主题，当前' + themeLabel"
            class="theme-cycle"
            :class="{ motion: prefs.themeAnimation }"
            @click="cycleTheme"
          >
            <component
              v-for="theme in themes"
              :key="theme.id"
              :is="theme.icon"
              :class="{ shown: prefs.themeMode === theme.id }"
              aria-hidden="true"
            /></button
          ><button
            class="cloud-config"
            title="同步配置"
            aria-label="同步配置"
            @click="go('同步')"
          >
            <Settings /><span class="wide">同步配置</span></button
          ><button
            class="sync-shortcut"
            :class="{
              problem,
              unsent: bound && binding.dirty && !syncing,
            }"
            @click="syncNow"
            :title="syncing ? '停止同步 · ' + phase : '智能同步 · ' + syncState"
            :aria-label="syncing ? '停止同步' : bound ? '智能同步' : '同步'"
          >
            <RefreshCw v-if="syncing" class="spinning" /><LockKeyhole
              v-else-if="bound && !unlocked"
            /><Cloud v-else-if="!bound" /><CircleAlert
              v-else-if="problem"
            /><Check v-else-if="syncSuccess" class="synced" /><RefreshCw
              v-else
            />
            <span class="wide">{{
              syncing ? "停止同步" : bound ? "智能同步" : "同步"
            }}</span>
          </button>
        </div>
      </div>
    </header>
    <main
      :inert="!!(guide || detail)"
      class="wrap"
      :style="{ '--size': prefs.font + 'px' }"
    >
      <template v-if="page === '首页'">
        <HomeNotices
          :restoring="!syncPanel || syncPanel.working"
          @configure="go('同步')"
        />
        <div class="home-top">
          <div class="hero">
            <div class="eyebrow">毛概 · 2023 版　/　9 个章节</div>
            <div class="round-info">
              第 {{ roundNo }} 轮 ·
              {{ data.round?.order ? "乱序" : "顺序" }}学习
            </div>
            <template v-if="progress.target">
              <h1>
                {{
                  !progress.fresh.length
                    ? "补齐漏刷"
                    : chapter(progress.target.c)
                }}
                <span>· 原题 {{ progress.target.n }}</span>
              </h1>
              <div v-if="progress.target.c" class="subject">
                {{ chapters[progress.target.c] }}
              </div>
              <div class="coverage">
                本章 {{ progress.parts[progress.target.c].count }} /
                {{ progress.parts[progress.target.c].size }}　全库
                {{ progress.total }} / 960
              </div>
              <div class="coverage-track">
                <div
                  :style="{ width: (progress.total / bank.length) * 100 + '%' }"
                ></div>
              </div>
              <button class="orange" @click="continueStudy">
                {{
                  !progress.fresh.length
                    ? "补齐漏刷"
                    : progress.total || progress.miss.size
                      ? "继续刷题"
                      : "开始顺序练习"
                }}<ArrowRight />
              </button>
            </template>
            <template v-else>
              <h1>第 {{ roundNo }} 轮已完成</h1>
              <div>
                960 / 960　正确率
                {{
                  pct(
                    progress.current.filter((x) => x.ok).length,
                    progress.current.length,
                  )
                }}
              </div>
              <div>
                累计学习
                {{
                  duration(sessions.reduce((n, s) => n + (s.seconds || 0), 0))
                }}
              </div>
              <div class="flex">
                <button class="orange" @click="newRound(false)">
                  下一轮 · 顺序</button
                ><button class="orange" @click="newRound(true)">
                  下一轮 · 乱序
                </button>
              </div>
            </template>
            <svg class="art" viewBox="0 0 340 220" aria-hidden="true">
              <circle cx="181" cy="114" r="92" fill="#ffffff0c" />
              <circle
                cx="181"
                cy="114"
                r="108"
                fill="none"
                stroke="#ffffff20"
                stroke-dasharray="4 6"
              />
              <g transform="rotate(-10 160 110)">
                <path
                  d="M50 76l140-34 97 55v63l-144 36-93-55z"
                  fill="#0a2929"
                />
                <path
                  d="M55 117l139-34 88 51v18l-139 34-88-52z"
                  fill="#ff9467"
                />
                <path d="M143 166l139-34v15l-139 34z" fill="#ffecca" />
                <path
                  d="M49 82l135-32 98 53v22l-139 35-94-54z"
                  fill="#69b6a0"
                />
                <path d="M143 138l139-35v18l-139 35z" fill="#f9e7c3" />
                <path d="M49 82l133-36 100 57-139 35z" fill="#bcdfc6" />
                <path
                  d="M52 72q44-27 112 2 38-37 107 6l-110 39Q112 94 52 72"
                  fill="#fff4d9"
                />
                <path d="M164 74l-3 45 110-39q-63-49-107-6" fill="#ffdfb4" />
                <path
                  d="M85 68l53 19m-43-10 43 16m44-15 36-8m-36 16 49-12"
                  stroke="#997f5d"
                  stroke-width="2"
                  opacity=".5"
                />
                <path d="M218 99v39l-10-4-9 10v-38z" fill="#ff7448" />
              </g>
              <path
                d="M66 30v28m-14-14h28M287 36v17m-8-9h16"
                stroke="#ffe1a1"
                stroke-width="4"
                stroke-linecap="round"
              />
            </svg>
          </div>
          <div class="home-side">
            <div class="today-row flex">
              <span
                >今日已答 <b>{{ today }} / {{ prefs.goal }}</b></span
              ><button class="end" @click="setup('智能复习')">
                到期复习 · {{ dueList.length }} <ChevronRight />
              </button>
            </div>
            <div class="daily-meter">
              <progress
                :value="Math.min(today, prefs.goal)"
                :max="prefs.goal || 1"
                aria-label="今日目标完成度"
              />
            </div>
            <template v-if="recentTasks.length">
              <h2>最近练习</h2>
              <div class="panel">
                <button
                  class="line resume"
                  v-for="s in recentTasks"
                  @click="open(s)"
                >
                  <span
                    >{{ taskName(s)
                    }}<small v-if="!s.exam && !s.timed">{{
                      taskLabel(s)
                    }}</small></span
                  ><small v-if="s.exam || s.timed">{{
                    duration(Math.max(0, (s.until - now) / 1000))
                  }}</small
                  >继续<ChevronRight />
                </button>
              </div>
            </template>
            <div v-else class="study-summary">
              <h2>本轮进度</h2>
              <div
                v-for="[label, n] in [
                  ['已刷', progress.total],
                  ['未刷', progress.fresh.length],
                  ['漏刷', progress.miss.size],
                ]"
                class="flex"
              >
                <span>{{ label }}</span><b class="end">{{ n }} 题</b>
              </div>
            </div>
          </div>
          <div class="metrics panel">
            <div
              v-for="[label, v] in [
                ['学习进度', progress.total + ' / 960'],
                [
                  '累计正确率',
                  pct(rows.filter((r) => r.ok).length, rows.length),
                ],
                ['待纠错', wrongList.length + ' 题'],
                ['本轮漏刷', progress.miss.size + ' 题'],
              ]"
            >
              <small>{{ label }}</small><b>{{ v }}</b>
            </div>
          </div>
        </div>
        <h2>练习方式</h2>
        <div class="grid">
          <button
            class="tile"
            v-for="[m, icon, desc] in modes"
            @click="setup(m)"
          >
            <i><component :is="icon" /></i>
            <div>
              {{ m }}<small>{{ desc }}</small>
            </div>
            <ChevronRight class="end" />
          </button>
        </div>
        <details class="more-study panel" :open="expanded">
          <summary>更多练习与挑战</summary>
          <div class="flex">
            <button v-for="m in extraModes" @click="setup(m)">{{ m }}</button>
          </div>
        </details>
        <h2>章节进度</h2>
        <small
          >本轮未刷 {{ progress.fresh.length }} 题 · 漏刷
          {{ progress.miss.size }} 题 · 已刷
          {{ pct(progress.total, bank.length) }}</small
        >
        <div class="panel">
          <button
            class="line"
            v-for="(c, i) in chapters"
            @click="setup('章节练习', i)"
          >
            <small>{{ chapter(i) }}</small><span>{{ i ? c : "导论" }}</span
            ><progress
              :value="progress.parts[i].count"
              :max="progress.parts[i].size"
            /><small
              >{{ progress.parts[i].count }} /
              {{ progress.parts[i].size }}</small
            ><ChevronRight />
          </button>
        </div>
      </template>
      <template v-if="['组卷', '题库', '错题'].includes(page)">
        <div class="panel">
          <h2>
            {{ page === "组卷" ? mode : page + " · " + pool.length + " 题" }}
          </h2>
          <template v-if="page === '错题'">
            <div class="flex review-tabs">
              <button
                v-for="f in [
                  '错题',
                  '当前答错',
                  '待巩固',
                  '易错',
                  '历史错题',
                  '漏刷',
                  '已掌握',
                ]"
                :class="{ selected: filter === f }"
                @click="filter = f"
              >
                {{ f }}
              </button>
            </div>
            <small
              >错题 {{ wrongList.length }} · 本轮漏刷 {{ progress.miss.size }} ·
              已掌握 {{ bank.filter((q) => mastered(q.id)).length }}</small
            >
            <details>
              <summary>按章节查看</summary>
              <button
                class="line"
                v-for="(c, i) in chapters"
                @click="sel = [i]"
              >
                {{ chapter(i)
                }}<small class="end"
                  >错题 {{ wrongList.filter((q) => q.c === i).length }} · 漏刷
                  {{ progress.parts[i].miss }}</small
                >
              </button>
            </details>
          </template>
          <template v-if="page === '组卷'">
            <small v-if="presets[mode]">符合条件 {{ pool.length }} 题</small>
            <p v-if="mode === '智能复习' || mode === '遗忘复习'">
              答错 10 分钟后复习，连续答对后间隔 1、3、7、15、30 天。{{
                mode === "智能复习" ? "到期最久优先。" : "最久未练优先。"
              }}
            </p>
            <p v-if="mode === '每日练习'">
              约 50% 新题、30% 到期复习、20% 错题，数量不足自动补齐。
            </p>
            <p v-if="mode === '错题消灭'">
              结束每一轮后，可继续强化错题和未答题，直到本次题单全部答对。
            </p>
            <p v-if="mode === '薄弱章节'">
              {{
                weak.length
                  ? "优先选中正确率最低的章节，当前为 " +
                    chapter(weak[0].i) +
                    " · " +
                    Math.round(weak[0].rate * 100) +
                    "%"
                  : "尚无答题记录，可手动选择章节"
              }}
            </p>
            <p v-if="mode === '章节练习'">
              整章练习优先补齐本轮未完成题目。全章已完成后可以重新练习。
            </p>
            <label v-if="mode === '限时挑战'"
              >挑战时长
              <input
                type="number"
                min="1"
                max="1440"
                v-model.number="minutes"
              />
              分钟</label
            >
            <button v-for="s in matchingTasks" class="line" @click="open(s)">
              继续已有任务 · {{ taskName(s) }} · {{ date(s.start) }} ·
              {{ taskLabel(s) }}
            </button>
          </template>
          <template v-if="page !== '组卷'"
            ><input
              v-model="query"
              placeholder="搜索题干、选项或题号，如 1-20"
            /><label
              ><input type="checkbox" v-model="showAll" /> 展开全部答案</label
            ></template
          >
          <details :open="page === '组卷'">
            <summary>
              章节范围 ·
              {{ sel.length ? sel.map(chapter).join("、") : "全部章节" }}
            </summary>
            <div class="flex">
              <button @click="sel = []" :class="{ selected: !sel.length }">
                全部</button
              ><label v-for="(c, i) in chapters" :title="c"
                ><input type="checkbox" v-model="sel" :value="i" />{{
                  chapter(i)
                }}</label
              >
            </div>
          </details>
          <div v-if="page === '组卷' && exam">
            <h3>标准试卷 · 15 单选 / 5 判断 / 5 多选</h3>
            <p>多选须全部选对。考试中隐藏答案，退出后倒计时继续。</p>
            <label
              ><input
                type="checkbox"
                v-model="custom"
                @change="
                  nums = [15, 5, 5];
                  points = [4, 4, 4];
                "
              />
              自定义题量及分值</label
            >
            <div v-if="custom" class="flex" v-for="(t, i) in types">
              {{ t }} <input type="number" min="0" v-model.number="nums[i]" />题
              × <input type="number" min="1" v-model.number="points[i]" />分
            </div>
            <label
              >考试时间
              <input type="number" v-model.number="minutes" min="1" />
              分钟</label
            >
          </div>
          <div v-else class="flex">
            <SelectMenu
              title="题目类型"
              v-model="kind"
              :options="
                ['全部', ...types].map((value) => ({
                  value,
                  label: value + '题型',
                }))
              "
            />
            <SelectMenu
              v-if="page !== '组卷' || !presets[mode]"
              title="题目筛选"
              v-model="filter"
              :options="allFilters"
            />
            <label v-if="page === '组卷'"
              >题量 <input type="number" min="0" v-model.number="limit" /> 0
              为全部</label
            >
          </div>
          <div class="box" v-if="fullChapter">
            <strong>{{ chapter(sel[0]) }}本轮已完成</strong>
            <p>
              本章错题 {{ wrongList.filter((q) => q.c === sel[0]).length }} 题 ·
              漏刷 0 题
            </p>
            <div class="flex">
              <button
                class="primary"
                v-if="progress.target"
                @click="continueStudy"
              >
                继续刷题 · {{ chapter(progress.target.c) }}
              </button>
              <button
                @click="
                  create(
                    wrongList.filter((q) => q.c === sel[0]),
                    '重练错题',
                  )
                "
              >
                重练本章错题
              </button>
              <button
                @click="
                  create(
                    unique(bank.filter((q) => q.c === sel[0])),
                    '重新练习本章',
                  )
                "
              >
                重新练习本章
              </button>
            </div>
          </div>
          <small v-if="!pool.length">当前范围没有符合条件的题目。</small>
          <label
            ><input type="checkbox" v-model="prefs.random" />
            打乱选择题选项</label
          >
          <button
            class="primary"
            v-if="!fullChapter"
            :disabled="page === '组卷' ? !candidates.length : !pool.length"
            @click="
              page === '组卷'
                ? start()
                : create(
                    pool,
                    page === '错题' ? filter + '练习' : page + '练习',
                  )
            "
          >
            开始{{ page === "组卷" && exam ? "考试" : "练习" }} ·
            {{
              page === "组卷"
                ? exam
                  ? nums.reduce((a, b) => a + b, 0)
                  : Math.min(limit || candidates.length, candidates.length)
                : pool.length
            }}
            题 <ArrowRight />
          </button>
        </div>
        <template v-if="page !== '组卷'"
          ><div
            v-for="x in pool.slice(0, visible)"
            :key="x.id"
            class="panel question"
          >
            <div class="flex">
              <small>{{ chapter(x.c) }} · {{ x.n }} · {{ x.k }}</small
              ><button @click="showDetail(x)">
                答题记录 {{ counts[x.id]?.count || 0 }}</button
              ><button class="end" @click="toggle(x.id)">
                <Star :fill="star(x.id) ? 'orange' : 'none'" />
              </button>
            </div>
            <h3>{{ x.t }}</h3>
            <details :open="showAll">
              <summary>选项和答案</summary>
              <p v-for="(v, k) in x.o">{{ k }}　{{ v }}</p>
              <b>答案　{{ x.k === "判断" ? x.o[x.a] : x.a }}</b>
            </details>
            <small v-if="page === '错题' && counts[x.id]"
              >答错 {{ counts[x.id].wrong }} 次 · 连对
              {{ counts[x.id].streak }} 次 · 下次复习
              {{ date(dueAt(counts[x.id])) }}</small
            >
            <button
              v-if="page === '错题' && wrong(x.id)"
              @click="dismiss(x.id)"
            >
              移出错题本
            </button>
            <button @click="create([x], '单题练习')">练习本题</button>
          </div>
          <button v-if="pool.length > visible" @click="visible += 30">
            加载更多 · 还剩 {{ pool.length - visible }} 题
          </button></template
        >
      </template>
      <template v-if="page === '练习'">
        <div class="flex">
          <button @click="back">‹ 返回</button
          ><b>{{ review ? "回顾" : active.name }}</b
          ><strong
            class="end"
            :class="{ red: remaining <= 300 }"
            v-if="(active.exam || active.timed) && !review"
            >{{ duration(remaining) }}</strong
          ><button v-if="!review" @click="finish(active)">
            {{ active.exam ? "交卷" : "结束练习" }}
          </button>
        </div>
        <div class="exercise" :data-kind="q.k">
          <div class="panel">
            <p v-if="active.name === '连对挑战'">
              当前连对 {{ combo(active).run }} · 最佳 {{ combo(active).best }}
            </p>
            <div ref="questionMeta" class="flex exercise-meta">
              <strong class="kind-label">{{ q.k }}题</strong>
              <small>{{ chapter(q.c) }} · 原题 {{ q.n }}</small>
              <button
                class="end"
                aria-label="收藏本题"
                :aria-pressed="!!star(q.id)"
                @click="toggle(q.id)"
              >
                <Star :fill="star(q.id) ? 'orange' : 'none'" /></button
              ><button
                v-if="!review"
                aria-label="标记本题"
                :aria-pressed="!!item.flag"
                :class="{ selected: item.flag }"
                @click="
                  item.flag = !item.flag;
                  touch();
                "
              >
                <Flag />
              </button>
            </div>
            <h3 class="stem">
              {{ (review ? lookPos : active.pos) + 1 }}. {{ q.t }}
            </h3>
            <button
              v-for="(k, i) in item.order"
              :aria-pressed="item.pick.includes(k)"
              :class="[
                'option',
                {
                  selected:
                    item.pick.includes(k) &&
                    (q.k !== '多选' || !shown || !!multiResult),
                },
                multiResult
                  ? multiResult.states[k]
                  : {
                      correct: shown && q.a.includes(k),
                      bad:
                        shown &&
                        q.k !== '多选' &&
                        item.pick.includes(k) &&
                        !q.a.includes(k),
                    },
              ]"
              @click="choose(k)"
            >
              <b>{{ "ABCD"[i] }}</b>
              <span>{{ q.o[k] }}</span>
            </button>
            <div
              v-if="shown"
              class="box"
              :class="{
                'multi-error': multiResult?.missed || multiResult?.wrong,
              }"
            >
              <template
                v-if="multiResult && (multiResult.missed || multiResult.wrong)"
              >
                <strong>{{
                  multiResult.wrong ? "回答错误" : "回答不完整"
                }}</strong>
                <div>
                  你的答案 <b>{{ multiResult.picked }}</b>　正确答案
                  <b>{{ answer(item) }}</b>
                </div>
                <b v-if="multiResult.missed" class="missed-label"
                  >漏选 {{ multiResult.missed }}</b
                >
                <b v-if="multiResult.wrong" class="red"
                  >错选 {{ multiResult.wrong }}</b
                >
              </template>
              <template v-else>
                {{
                  active.read
                    ? "背题"
                    : !answered(active, item)
                      ? "未作答"
                      : item.pick === q.a
                        ? "回答正确"
                        : "回答错误"
                }}　正确答案 <b>{{ answer(item) }}</b>
              </template>
              <button @click="showDetail(q)">本题记录</button>
            </div>
            <div v-else-if="!active.exam" class="flex answer-actions">
              <button @click="reveal = true">查看答案</button>
              <template v-if="q.k === '多选'">
                <span role="status" class="pick-count">{{
                  item.pick ? "已选 " + item.pick.length + " 项" : "尚未选择"
                }}</span>
                <button
                  class="primary submit-answer"
                  :disabled="!item.pick"
                  @click="submit"
                >
                  提交答案
                </button>
              </template>
            </div>
            <div class="flex actions">
              <button @click="jump((review ? lookPos : active.pos) - 1)">
                上一题</button
              ><button @click="toggleCard">
                题卡 {{ (review ? lookPos : active.pos) + 1 }}/{{
                  active.items.length
                }}
              </button>
              <button
                class="primary end"
                v-if="(review ? lookPos : active.pos) < active.items.length - 1"
                @click="jump((review ? lookPos : active.pos) + 1, true)"
              >
                下一题</button
              ><button
                class="primary end"
                v-else
                @click="review ? back() : finish(active)"
              >
                {{ review ? "返回结果" : active.exam ? "交卷" : "完成" }}
              </button>
            </div>
          </div>
          <div v-if="card" class="card-mask" @click="closeLayer()"></div>
          <aside :class="['panel', { visible: card }]">
            <button v-if="card" class="card-close" @click="closeLayer()">
              关闭
            </button>
            <h3>答题卡 · {{ count(active) }} / {{ active.items.length }}</h3>
            <div class="flex card-filters">
              <button
                v-for="f in ['全部', '未答', '标记']"
                @click="cardFilter = f"
                :class="{ selected: cardFilter === f }"
              >
                {{ f }}
              </button>
              <button
                @click="jump(active.items.findIndex((x) => blank(active, x)))"
                :disabled="!active.items.some((x) => blank(active, x))"
              >
                首道未答
              </button>
              <button @click="nextBlank">下一未答</button>
            </div>
            <p v-if="active.items.some((x) => settled(active, x))">
              虚线框表示本轮已在其他题目或任务中补齐
            </p>
            <div class="tiles">
              <button
                v-for="{ x, i } in cardItems"
                :key="i"
                :class="{
                  marked: x.flag,
                  skipped: blank(active, x) && (x.skippedAt || active.done),
                  filled: settled(active, x),
                  current: i === (review ? lookPos : active.pos),
                  selected: active.exam && !review ? x.pick : x.seen,
                  correct:
                    (!active.exam || review) && x.at && x.pick === byId[x.id].a,
                  bad:
                    (!active.exam || review) &&
                    x.at &&
                    x.pick &&
                    x.pick !== byId[x.id].a,
                }"
                @click="jump(i)"
              >
                {{ i + 1 }}
              </button>
            </div>
          </aside>
        </div></template
      >
      <template v-if="page === '结果'"
        ><div class="panel">
          <small>{{ active.name }} · {{ date(active.start) }}</small>
          <h1>
            {{
              active.exam
                ? marks(active) + " 分"
                : active.read
                  ? "背题完成"
                  : "练习完成"
            }}
          </h1>
          <p
            v-if="
              (active.track || active.name === '章节练习') &&
              !data.round?.order &&
              active.items.every(
                (x) => byId[x.id].c === byId[active.items[0].id].c,
              )
            "
          >
            {{ chapter(byId[active.items[0].id].c) }} · 本章已刷
            {{ progress.parts[byId[active.items[0].id].c].count }} /
            {{ progress.parts[byId[active.items[0].id].c].size }} · 本章漏刷
            {{ progress.parts[byId[active.items[0].id].c].miss }}
          </p>
          <p v-if="active.read">
            已阅读 {{ count(active) }} / {{ active.items.length }} 题
          </p>
          <p v-else>
            用时 {{ duration(active.seconds) }}　共
            {{ active.items.length }} 题　已答 {{ count(active) }}　答对
            {{ right(active) }}　答错 {{ count(active) - right(active) }}　未答
            {{ active.items.length - count(active) }}<br />
            作答率 {{ pct(count(active), active.items.length) }}　已答正确率
            {{ pct(right(active), count(active)) }}
            <span v-if="active.name === '连对挑战'"
              >　最高连对 {{ combo(active).best }}</span
            >
          </p>
          <p
            v-if="!active.read && count(active) < active.items.length"
            class="box"
          >
            本次未答 {{ active.items.length - count(active) }} 题 · 本轮已覆盖
            {{
              active.items.filter((x) => covered(active, x, progress)).length
            }}
            题 · 仍需补刷 {{ retries[1][1].length }} 题
          </p>
          <p v-if="!active.read" v-for="k in types">
            {{ k }}　{{
              active.items.filter(
                (x) =>
                  byId[x.id].k === k &&
                  answered(active, x) &&
                  x.pick === byId[x.id].a,
              ).length
            }}
            / {{ active.items.filter((x) => byId[x.id].k === k).length }}
          </p>
          <div class="flex">
            <button class="primary" @click="open(active, true)">
              完整回顾
            </button>
            <template v-if="!active.read">
              <template v-for="[label, qs] in retries">
                <button v-if="qs.length" @click="create(qs, label)">
                  {{ label }} · {{ qs.length }}
                </button>
              </template>
              <template v-if="active.eliminate">
                <button
                  v-if="right(active) < active.items.length"
                  @click="retryEliminate"
                >
                  继续消灭剩余题</button
                ><strong v-else>本次错题已全部答对</strong>
              </template>
              <button
                v-if="
                  (active.track || active.name === '章节练习') &&
                  progress.target
                "
                @click="continueSection"
              >
                {{
                  !progress.fresh.length
                    ? "补齐漏刷"
                    : (
                          active.name === "章节练习"
                            ? !!nextSection
                            : !data.round?.order &&
                              progress.target.c > byId[active.items.at(-1).id].c
                        )
                      ? "继续下一章"
                      : "继续刷题"
                }}
              </button>
            </template>
            <button
              @click="
                create(
                  active.items.map((x) => byId[x.id]),
                  active.name,
                  active.exam,
                  active,
                )
              "
            >
              再做一次</button
            ><button @click="go('历史')">查看历史</button>
          </div>
        </div></template
      >
      <template v-if="page === '历史'"
        ><h2>答题历史</h2>
        <div class="flex">
          <button
            v-for="h in ['全部', '未完成', '练习', '考试']"
            :class="{ selected: h === historyType }"
            @click="historyType = h"
          >
            {{ h }}
          </button>
        </div>
        <p v-if="!list.length">
          还没有这类记录。开始练习后，这里会自动保存进度。
        </p>
        <button
          v-for="s in list"
          :key="s.rev"
          class="panel flex hist"
          @click="open(s)"
        >
          <div>
            <strong
              ><span
                v-if="sessions.some((t) => t.id === s.id && t.rev !== s.rev)"
                >分歧版本 · </span
              >{{ s.name }}
              {{
                archived(s) ? "· 已补齐" : complete(s) ? "" : "· 未完成"
              }}</strong
            ><small
              >{{ date(s.start) }} · {{ duration(s.seconds) }} ·
              {{ count(s) }} / {{ s.items.length }} 题</small
            >
          </div>
          <b class="end">{{
            s.done && s.exam
              ? marks(s) + " 分"
              : s.read || s.exam
                ? ""
                : pct(right(s), count(s))
          }}</b><ChevronRight /></button
      ></template>
      <template v-if="page === '我的'"
        ><div class="panel flex">
          <span>当前版本 {{ version }}</span
          ><button class="end" :disabled="checking" @click="checkUpdate(true)">
            {{ checking ? "检查中…" : "检查更新" }}
          </button>
        </div>
        <div class="panel">
          <h2>学习统计</h2>
          <p>
            累计已刷 {{ Object.keys(counts).length }} / 960　累计
            {{ rows.length }} 次答题　已掌握
            {{ bank.filter((q) => mastered(q.id)).length }}
            题　考试 {{ exams.length }} 次
          </p>
          <p v-if="exams.length">
            最高分 {{ Math.max(...exams.map(marks)) }}　平均分
            {{
              (exams.reduce((n, s) => n + marks(s), 0) / exams.length).toFixed(
                1,
              )
            }}<br />最近成绩　{{ exams.slice(0, 5).map(marks).join(" / ") }} 分
          </p>
          <div v-for="k in types" class="flex">
            {{ k }}正确率
            <b>{{
              pct(
                rows.filter((r) => r.ok && byId[r.id].k === k).length,
                rows.filter((r) => byId[r.id].k === k).length,
              )
            }}</b>
          </div>
          <details>
            <summary>各章节正确率</summary>
            <p v-for="(ch, i) in chapters">
              {{ chapter(i) }}　{{
                pct(
                  rows.filter((r) => r.ok && byId[r.id].c === i).length,
                  rows.filter((r) => byId[r.id].c === i).length,
                )
              }}　{{ ch }}
            </p>
          </details>
          <h3>近七天答题量</h3>
          <div class="chart">
            <div v-for="d in recent">
              {{ d.n
              }}<i
                :style="{
                  height:
                    4 +
                    (d.n / Math.max(1, ...recent.map((r) => r.n))) * 80 +
                    'px',
                }"
              ></i
              >{{ d.day }}日
            </div>
          </div>
        </div>
        <div class="panel">
          <details>
            <summary>检查学习进度</summary>
            <p>
              本轮已刷 {{ progress.total }} · 未刷 {{ progress.fresh.length }} ·
              漏刷 {{ progress.miss.size }}，合计
              {{ progress.total + progress.fresh.length + progress.miss.size }}
              / {{ bank.length }}
            </p>
            <p>
              实际提交过 {{ diagnostic.actual }} 个题号，按内容去重后
              {{ diagnostic.unique }} 题。已补齐
              {{ diagnostic.filled }} 个任务。
            </p>
            <p>
              已忽略 {{ progress.obsolete.length }} 条已补答的跳过标记，已合并
              {{ diagnostic.events }} 条重复作答事件。
            </p>
            <button @click="recalculate()">重新计算进度</button>
            <details v-if="progress.suspect.length">
              <summary>
                疑似旧版批量跳过 · {{ progress.suspect.length }} 条
              </summary>
              <p>{{ progress.suspect.map(({ x }) => x.id).join("、") }}</p>
              <button :disabled="syncing" @click="cleanSkips">
                清除疑似标记
              </button>
            </details>
            <details>
              <summary>查看重复题目 · {{ duplicates.length }} 组</summary>
              <button
                v-for="ids in duplicates"
                :key="ids[0]"
                @click="showDetail(byId[ids[0]])"
              >
                {{ ids.join(" ↔ ") }}
              </button>
            </details>
          </details>
        </div>
        <div class="panel">
          <h2>偏好设置</h2>
          <label
            ><input
              type="checkbox"
              v-model="prefs.shareDuplicates"
            />完全相同的题目共享进度</label
          >
          <p>保留全部原题号和历史成绩。关闭后按原题号独立统计。</p>
          <SelectMenu
            title="多选题切换"
            v-model="prefs.multiLeave"
            :options="[
              { value: 'ask', label: '提醒提交' },
              { value: 'auto', label: '自动提交' },
              { value: 'draft', label: '保留草稿' },
            ]"
          />
          <label
            >每日目标
            <input
              type="number"
              min="1"
              max="960"
              v-model.number="prefs.goal"
            />
            题</label
          >
          <label
            >答题字号
            <input type="range" min="16" max="28" v-model="prefs.font" />{{
              prefs.font
            }}
            px</label
          >
          <label
            ><input type="checkbox" v-model="prefs.random" /> 打乱选项</label
          >
          <label
            ><input type="checkbox" v-model="prefs.auto" />
            答对后自动下一题</label
          >
          <h3>错题移出规则</h3>
          <SelectMenu
            title="错题移出规则"
            :options="
              [1, 2, 3, 5, 0].map((value) => ({
                value,
                label: value ? '连续答对 ' + value + ' 次' : '仅手动移出',
              }))
            "
            :model-value="data.rule?.value ?? 3"
            @update:model-value="
              (value) => (data.rule = { value, time: Date.now() })
            "
          />
          <small
            >移出后保留历史，再次答错会重新加入。手动模式下连续答对 3
            次标记掌握。</small
          >
          <h3>外观设置</h3>
          <div class="theme-modes" role="group" aria-label="主题模式">
            <button
              v-for="theme in themes"
              :key="theme.id"
              :aria-pressed="theme.id === prefs.themeMode"
              @click="chooseTheme(theme.id, $event)"
            >
              <component :is="theme.icon" />{{ theme.label }}
            </button>
          </div>
          <small>当前外观 · {{ dark ? "深色" : "浅色" }}</small>
          <label
            ><input type="checkbox" v-model="prefs.themeAnimation" />
            主题切换动画</label
          >
          <div class="flex">
            <button @click="showGuide">使用教程</button
            ><button class="primary" @click="go('同步')">云端同步与备份</button>
          </div>
        </div></template
      >
      <Sync ref="syncPanel" v-show="page === '同步'" />
    </main>
    <div
      class="shade"
      role="dialog"
      aria-modal="true"
      aria-label="新手指南"
      v-if="guide"
    >
      <section role="dialog" aria-modal="true" class="panel modal">
        <div class="flex">
          <b>新手指南　{{ guide }} / 3</b
          ><button class="end" @click="closeGuide">跳过</button>
        </div>
        <template v-if="guide === 1"
          ><BookOpen class="big" />
          <h2>欢迎来到毛概刷题</h2>
          <p>
            从导论顺序练习，或按章节、题型选题。单选和判断点击即判，多选选好后点击「提交答案」。
          </p>
          <p>模拟考试共 25 题，交卷后统一判分。</p></template
        >
        <template v-if="guide === 2"
          ><History class="big" />
          <h2>随时回来，接着练习</h2>
          <p>
            答题进度自动保存在当前浏览器。「历史」里可以继续未完成的任务，或回顾每次考试。首页按本轮进度续刷，跳过的题可在漏刷补齐中练习。
          </p>
          <p>清除网站数据会丢失本地进度。可在「我的」中导出备份。</p></template
        >
        <template v-else
          ><Cloud class="big" />
          <h2>多设备自动同步</h2>
          <p>
            推荐使用 Gitee
            仓库级私人令牌，仅授权个人数据仓库。个人设备可选择「记住此设备」，下次打开自动解锁。默认每
            5
            分钟自动合并进度，也可以点右上角同步。公共仓库中的学习记录对外可见。
          </p>
          <div class="flex">
            <button @click="setupCloud('gitee')">Gitee · 推荐</button>
            <button @click="setupCloud('github')">GitHub</button>
          </div>
          <p>更换设备时绑定同一个仓库。不绑定也可以在本机刷题。</p></template
        >
        <div class="flex">
          <button v-if="guide > 1" @click="guide--">上一步</button
          ><button v-if="guide === 3" @click="setupCloud()">去绑定</button
          ><button
            class="primary end"
            @click="guide === 3 ? closeGuide() : guide++"
          >
            {{ guide === 3 ? "开始使用" : "下一步" }}<ArrowRight />
          </button>
        </div>
      </section>
    </div>
    <div
      v-if="detail"
      role="dialog"
      aria-modal="true"
      aria-label="答题记录"
      class="shade"
      @click.self="closeLayer()"
    >
      <section class="panel modal">
        <button @click="closeLayer()">关闭</button>
        <h3>{{ detail.t }}</h3>
        <p>
          {{ relatives(detail.id, prefs.shareDuplicates).join(" ↔ ") }} · 本轮{{
            progress.done[detail.id]
              ? "已刷"
              : progress.miss.has(detail.id)
                ? "漏刷"
                : "未刷"
          }}
          · 累计 {{ detailRows.length }} 次，答错
          {{ counts[detail.id]?.wrong || 0 }} 次
        </p>
        <p v-for="r in detailRows">
          {{ r.id }} ·
          {{
            r.roundId === progress.roundId ||
            (!r.roundId && r.at >= progress.since)
              ? "本轮"
              : "往轮"
          }}
          · {{ date(r.at) }} · {{ r.name }} ·
          {{ [...r.pick].map((k) => detail.o[k]).join("、") || "未答" }} ·
          {{ r.ok ? "正确" : "错误" }}
        </p>
        <p v-if="!counts[detail.id]">暂无作答记录</p>
      </section>
    </div>
  </template>
  <div class="theme-status" aria-live="polite">
    <div
      class="theme-hint"
      :key="hint"
      :class="{ motion: prefs.themeAnimation }"
    >
      {{ hint }}
    </div>
  </div>
  <section class="upgrade panel" v-if="waiting" aria-label="版本更新">
    <strong>发现新版本</strong>
    <p>已准备好更新，刷新后生效。</p>
    <div class="flex">
      <button @click="later">稍后更新</button
      ><button class="primary" @click="upgrade">立即更新</button>
    </div>
  </section>
  <Transition name="feedback"
    ><div v-if="message" role="alert" class="toast">
      <Check v-if="syncSuccess" />{{ message }}
    </div></Transition
  >
</template>
