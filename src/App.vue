<script setup>
import { nextTick } from "vue";
import SelectMenu from "./components/SelectMenu.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";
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
import { bank, byId, chapters, types, shuffle, paper, uid } from "./core";
import {
  data,
  rows,
  counts,
  prefs,
  pinned,
  load,
  message,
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
  ["每日练习", Sun, "优先未做"],
];
const syncPanel = ref(null);
import {
  config as binding,
  bound,
  label as providerLabel,
  busy as syncing,
  cancelSync,
  phase,
  elapsed,
  state as syncState,
  unlocked,
  run,
  trigger,
} from "./sync/engine";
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
const pending = computed(() => sessions.value.filter((s) => !s.done));
const latest = computed(() => pending.value[0]);
const list = computed(() =>
  sessions.value.filter(
    (s) =>
      historyType.value === "全部" ||
      (historyType.value === "考试"
        ? s.exam
        : historyType.value === "未完成"
          ? !s.done
          : !s.exam),
  ),
);
const learned = computed(() => Object.keys(counts.value).length);
const today = computed(
  () =>
    rows.value.filter(
      (r) =>
        new Date(r.at).toDateString() === new Date(now.value).toDateString(),
    ).length,
);
const wrong = (id) =>
  counts.value[id]?.wrong > 0 && counts.value[id].streak < 3;
const star = (id) => data.value.stars[id]?.on;
function toggle(id) {
  data.value.stars[id] = { on: !star(id), time: Date.now() };
}
const allFilters = [
  "全部",
  "未做",
  "错题",
  "易错",
  "收藏",
  "已掌握",
  "非全选多选",
];
const pool = computed(() =>
  bank.filter((q) => {
    const t = counts.value[q.id];
    return (
      (!sel.value.length || sel.value.includes(q.c)) &&
      (kind.value === "全部" || q.k === kind.value) &&
      {
        全部: true,
        未做: !t,
        错题: wrong(q.id),
        易错: wrong(q.id) && t.wrong >= 3,
        收藏: star(q.id),
        已掌握: t?.streak >= 3,
        非全选多选: q.k === "多选" && q.a !== "ABCD",
      }[filter.value] &&
      (!query.value ||
        [q.t, ...Object.values(q.o), q.id]
          .join(" ")
          .includes(query.value.trim()))
    );
  }),
);
const visible = ref(30);
watch(pool, () => (visible.value = 30));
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
const exam = computed(() => mode.value === "模拟考试");
const remaining = computed(() =>
  Math.max(0, Math.ceil((active.value?.until - now.value) / 1000)),
);
const chapter = (i) => (i ? "第" + "一二三四五六七八"[i - 1] + "章" : "导论");
const count = (s) =>
  s.items.filter((x) => (s.read ? x.seen : x.at || (x.pick && s.exam))).length;
const right = (s) =>
  s.items.filter((x) => x.at && x.pick === byId[x.id].a).length;
const marks = (s) =>
  s.items.reduce(
    (v, x) =>
      v + (x.pick === byId[x.id].a ? s.points[types.indexOf(byId[x.id].k)] : 0),
    0,
  );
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
    else if (session.done && !review.value) page.value = "结果";
    else if (!session.done) {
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
}
function start() {
  try {
    let qs = pool.value;
    if (exam.value) {
      if (
        !Number.isInteger(minutes.value) ||
        minutes.value < 1 ||
        points.value.some((n) => !(n > 0))
      )
        throw Error("请填写有效时长和分值");
      qs = paper(qs, nums.value);
    } else {
      if (["随机练习", "每日练习", "专项练习"].includes(mode.value))
        qs = shuffle(qs);
      if (mode.value === "每日练习")
        qs.sort(
          (a, b) => Number(!!counts.value[a.id]) - Number(!!counts.value[b.id]),
        );
      if (limit.value) qs = qs.slice(0, Math.max(0, limit.value));
    }
    create(qs, mode.value, exam.value);
  } catch (e) {
    notify(e.message);
  }
}
function create(qs, name, isExam = false, source = null) {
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
  s.parents.push(s.rev);
  s.rev = uid();
}
function open(s, look = false) {
  if (!go(s.done && !look ? "结果" : "练习")) return;
  active.value = s;
  review.value = look;
  lastTick = now.value = Date.now();
  if (s.done && !look) return;
  if (look) {
    lookPos.value = 0;
    return;
  }
  touch();
  if (s.read) item.value.seen = true;
  tick();
}
const lookPos = ref(0);
function jump(i) {
  if (card.value) return closeLayer(() => jump(i));
  if (i < 0 || i >= active.value.items.length) return;
  clearTimeout(autoTimer);
  reveal.value = false;
  card.value = false;
  if (review.value) lookPos.value = i;
  else {
    active.value.pos = i;
    touch();
    if (active.value.read) item.value.seen = true;
  }
  window.scrollTo(0, 0);
}
function choose(k) {
  if (active.value.exam && Date.now() >= active.value.until && !review.value) {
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
  item.value.event = uid();
  item.value.at = Date.now();
  touch();
  if (prefs.value.auto && item.value.pick === q.value.a)
    autoTimer = setTimeout(() => jump(active.value.pos + 1), 750);
}
async function finish(s, timeout = false) {
  if (s.done) return;
  const n = s.items.length - count(s);
  if (
    !timeout &&
    !(await ask(
      (n ? "还有 " + n + " 道未完成。" : "") +
        (s.exam ? "确认交卷？" : "结束本次练习？"),
      s.exam ? "交卷" : "结束练习",
      true,
    ))
  )
    return;
  if (s.done) return;
  const end = Math.min(Date.now(), s.exam ? s.until : Infinity);
  if (s.exam) {
    for (const x of s.items) {
      x.at = end;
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
  if (timeout) notify("考试时间已到，已自动交卷");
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
  for (const s of pending.value) if (s.exam && s.until <= t) finish(s, true);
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
    jump(p + 1);
  }
  if (e.key === "Enter") {
    e.preventDefault();
    submit();
  }
  if (e.key.toLowerCase() === "f") toggle(q.value.id);
  if (i >= 0 || /^[1-4]$/.test(e.key))
    choose(item.value.order[i >= 0 ? i : Number(e.key) - 1]);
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
onMounted(async () => {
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
            @click="syncNow"
            :title="syncing ? '停止同步 · ' + phase : '智能同步 · ' + syncState"
            :aria-label="syncing ? '停止同步' : bound ? '智能同步' : '同步'"
          >
            <span v-if="syncing">■</span><RefreshCw v-else />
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
        <div class="hero">
          <div class="eyebrow">
            毛泽东思想和中国特色社会主义理论体系概论　·　2023 版
          </div>
          <h1>{{ latest ? "继续上次练习" : "从导论开始学习" }}</h1>
          <div>
            {{
              latest
                ? latest.name +
                  "　" +
                  count(latest) +
                  " / " +
                  latest.items.length +
                  " 题"
                : "9 个章节　·　960 道题目"
            }}
          </div>
          <button
            class="orange"
            @click="latest ? open(latest) : create(bank, '顺序练习')"
          >
            {{ latest ? "继续练习" : "开始顺序练习" }}<ArrowRight />
          </button>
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
              <path d="M50 76l140-34 97 55v63l-144 36-93-55z" fill="#0a2929" />
              <path d="M55 117l139-34 88 51v18l-139 34-88-52z" fill="#ff9467" />
              <path d="M143 166l139-34v15l-139 34z" fill="#ffecca" />
              <path d="M49 82l135-32 98 53v22l-139 35-94-54z" fill="#69b6a0" />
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
        <div class="metrics panel">
          <div
            v-for="[label, v] in [
              ['学习进度', learned + ' / 960'],
              ['累计正确率', pct(rows.filter((r) => r.ok).length, rows.length)],
              ['今日答题', today + ' / ' + prefs.goal],
              ['待复习', bank.filter((q) => wrong(q.id)).length + ' 题'],
            ]"
          >
            <small>{{ label }}</small><b>{{ v }}</b>
          </div>
        </div>
        <div class="flex syncbar">
          <Cloud />
          <div class="cloudinfo">
            {{
              bound
                ? providerLabel + " · " + syncState
                : "进度自动保存在此浏览器"
            }}
            <small v-if="syncing">{{ phase }} · {{ elapsed }} 秒</small
            ><small v-else-if="bound"
              >{{
                binding.last
                  ? "上次 " + date(binding.last).split(" ").at(-1)
                  : "尚未同步"
              }}
              ·
              {{
                binding.auto ? "每 " + binding.minutes + " 分钟" : "手动"
              }}</small
            >
          </div>
          <button class="end primary" @click="syncNow">
            <span v-if="syncing">■ 停止同步</span
            ><template v-else
              ><RefreshCw v-if="bound" />{{
                !bound ? "绑定云端" : !unlocked ? "解锁同步" : "智能同步"
              }}</template
            >
          </button>
          <button title="同步设置" aria-label="同步设置" @click="go('同步')">
            <Settings2 />
          </button>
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
        <h2>章节进度</h2>
        <div class="panel">
          <button
            class="line"
            v-for="(c, i) in chapters"
            @click="setup('章节练习', i)"
          >
            <small>{{ chapter(i) }}</small><span>{{ i ? c : "导论" }}</span
            ><progress
              :value="bank.filter((x) => x.c === i && counts[x.id]).length"
              :max="bank.filter((x) => x.c === i).length"
            /><small
              >{{ bank.filter((x) => x.c === i && counts[x.id]).length }} /
              {{ bank.filter((x) => x.c === i).length }}</small
            ><ChevronRight />
          </button>
        </div>
      </template>
      <template v-if="['组卷', '题库', '错题'].includes(page)">
        <div class="panel">
          <h2>
            {{ page === "组卷" ? mode : page + " · " + pool.length + " 题" }}
          </h2>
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
              title="题目筛选"
              v-model="filter"
              :options="allFilters"
            />
            <label v-if="page === '组卷'"
              >题量 <input type="number" min="0" v-model.number="limit" /> 0
              为全部</label
            >
          </div>
          <label
            ><input type="checkbox" v-model="prefs.random" />
            打乱选择题选项</label
          >
          <button
            class="primary"
            @click="page === '组卷' ? start() : create(pool, page + '练习')"
          >
            开始{{ page === "组卷" && exam ? "考试" : "练习" }} ·
            {{
              page === "组卷"
                ? exam
                  ? nums.reduce((a, b) => a + b, 0)
                  : Math.min(limit || pool.length, pool.length)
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
            v-if="active.exam && !review"
            >{{ duration(remaining) }}</strong
          ><button v-if="!review" @click="finish(active)">
            {{ active.exam ? "交卷" : "结束练习" }}
          </button>
        </div>
        <div class="exercise">
          <div class="panel">
            <div class="flex">
              <small>{{ chapter(q.c) }} · 原题 {{ q.n }}　{{ q.k }}题</small
              ><button class="end" @click="toggle(q.id)">
                <Star :fill="star(q.id) ? 'orange' : 'none'" /></button
              ><button
                v-if="!review"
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
              :class="[
                'option',
                {
                  selected: item.pick.includes(k),
                  correct: shown && q.a.includes(k),
                  bad: shown && item.pick.includes(k) && !q.a.includes(k),
                },
              ]"
              @click="choose(k)"
            >
              <b>{{ "ABCD"[i] }}</b>{{ q.o[k]
              }}<Check v-if="item.pick.includes(k)" class="end" />
            </button>
            <div v-if="shown" class="box">
              {{
                active.read
                  ? "背题"
                  : !item.at
                    ? "未作答"
                    : item.pick === q.a
                      ? "回答正确"
                      : "回答错误"
              }}　正确答案 <b>{{ answer(item) }}</b>
              <button @click="showDetail(q)">本题记录</button>
            </div>
            <div v-else-if="!active.exam" class="flex">
              <button v-if="q.k === '多选'" class="primary" @click="submit">
                提交答案</button
              ><button @click="reveal = true">查看答案</button>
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
                @click="jump((review ? lookPos : active.pos) + 1)"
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
            <div class="tiles">
              <button
                v-for="(x, i) in active.items"
                :class="{
                  marked: x.flag,
                  current: i === (review ? lookPos : active.pos),
                  selected: active.exam && !review ? x.pick : x.seen,
                  correct:
                    (!active.exam || review) && x.at && x.pick === byId[x.id].a,
                  bad:
                    (!active.exam || review) && x.at && x.pick !== byId[x.id].a,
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
          <p v-if="active.read">
            已阅读 {{ count(active) }} / {{ active.items.length }} 题
          </p>
          <p v-else>
            用时 {{ duration(active.seconds) }}　共
            {{ active.items.length }} 题　已答
            {{ active.items.filter((x) => x.pick).length }}　答对
            {{ right(active) }}
          </p>
          <p v-if="!active.read" v-for="k in types">
            {{ k }}　{{
              active.items.filter(
                (x) => byId[x.id].k === k && x.pick === byId[x.id].a,
              ).length
            }}
            / {{ active.items.filter((x) => byId[x.id].k === k).length }}
          </p>
          <div class="flex">
            <button class="primary" @click="open(active, true)">完整回顾</button
            ><button
              v-if="!active.read"
              @click="
                create(
                  active.items
                    .filter((x) => x.pick !== byId[x.id].a)
                    .map((x) => byId[x.id]),
                  '错题重练',
                )
              "
            >
              重练错题和未答题</button
            ><button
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
              >{{ s.name }} {{ s.done ? "" : "· 未完成" }}</strong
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
      <template v-if="page === '我的'">
        <div class="panel">
          <h2>学习统计</h2>
          <p>
            累计 {{ rows.length }} 次答题　已掌握
            {{ Object.values(counts).filter((t) => t.streak >= 3).length }}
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
          <h2>偏好设置</h2>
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
            答题进度自动保存在当前浏览器。「历史」里可以继续未完成的任务，或回顾每次考试。错题连续答对
            3 次后自动移出。
          </p>
          <p>清除网站数据会丢失本地进度。可在「我的」中导出备份。</p></template
        >
        <template v-else
          ><Cloud class="big" />
          <h2>多设备自动同步</h2>
          <p>
            推荐使用 Gitee
            仓库级私人令牌，仅授权个人数据仓库。个人设备可选择「记住此设备」，下次打开自动解锁。默认每
            5 分钟自动合并进度，离开前也可以点首页的「智能同步」。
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
        <p v-for="r in rows.filter((r) => r.id === detail.id).reverse()">
          {{ date(r.at) }} · {{ r.name }} ·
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
  <div v-if="message" role="alert" class="toast">{{ message }}</div>
</template>
