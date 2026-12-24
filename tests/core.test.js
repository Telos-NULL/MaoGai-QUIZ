import test from "node:test";
import assert from "node:assert/strict";
import {
  bank,
  types,
  paper,
  empty,
  merge,
  validate,
  records,
  stats,
} from "../src/core.js";
import { github } from "../src/github.js";
test("题库与标准试卷", () => {
  assert.equal(new Set(bank.map((q) => q.id)).size, 960);
  assert.deepEqual(
    types.map((t) => bank.filter((q) => q.k === t).length),
    [265, 501, 194],
  );
  const list = paper(bank);
  assert.equal(new Set(list).size, 25);
  assert.deepEqual(
    list.map((x) => x.k),
    types.flatMap((t, i) => Array([15, 5, 5][i]).fill(t)),
  );
  assert.throws(() => paper([]));
});
test("进度合并去重并保留分歧", () => {
  const a = empty(),
    b = empty();
  const s = {
    id: "session",
    name: "模拟",
    start: 1,
    time: 1,
    rev: "A",
    parents: [],
    pos: 0,
    items: [{ id: "0-1", event: "first", order: "ABCD", pick: "C", at: 1 }],
  };
  a.sessions.push(s);
  b.sessions.push({ ...s, parents: ["A"], rev: "B" });
  assert.equal(merge(a, b).sessions.length, 1);
  a.sessions[0].rev = "C";
  const both = merge(a, b);
  assert.equal(both.sessions.length, 2);
  assert.equal(records(both).length, 1);
  assert.equal(stats(records(both))["0-1"].streak, 1);
  assert.throws(() => validate({ schema: "unknown" }));
});
test("限定仓库地址并拒绝缺少仓库 ID 的响应", async () => {
  assert.throws(() => github("https://example.org/z/r", "test", "main"));
  const original = global.fetch;
  try {
    global.fetch = async () => Response.json({ private: false });
    await assert.rejects(github("zzz/test", "github_pat_test", "main").check());
  } finally {
    global.fetch = original;
  }
});
test("凭据加密解锁，错误密码拒绝访问", async () => {
  const { seal, unlock } = await import("../src/vault.js");
  const v = await seal("sample", "example-local-password");
  assert.equal(await unlock(v, "example-local-password"), "sample");
  await assert.rejects(unlock(v, "invalid"));
});
import { plan, migrate, retryDelay } from "../src/sync/plan.js";
import { client, detect } from "../src/sync/platform.js";
test("迁移旧版 GitHub 配置并隔离凭据、同步历史及间隔", () => {
  const old = {
    guide: true,
    repo: "name/data",
    branch: "personal",
    vault: { bytes: [2] },
    log: ["旧记录"],
    sha: "123",
    dirty: true,
  };
  const migrated = migrate(old);
  assert.deepEqual(migrated.providers.github.vault, old.vault);
  assert.equal(migrated.providers.gitee.vault, null);
  assert.equal(migrated.providers.gitee.minutes, 5);
  assert.equal(migrated.providers.github.sha, "123");
  assert.equal(migrated.providers.github.dirty, true);
  assert.equal(migrated.activeProvider, "github");
  assert.deepEqual(migrate(migrated), migrated);
  assert.equal(migrated.vault, undefined);
});
test("智能判断：无变化、单边更新、双向更新、远程文件意外消失", () => {
  const a = empty(),
    b = empty();
  assert.equal(plan(a, null).action, "已同步");
  a.stars["0-1"] = { time: 1, on: true };
  assert.equal(plan(a, null).action, "推送");
  assert.equal(plan(b, { data: a }).action, "拉取");
  b.stars["0-2"] = { time: 2, on: true };
  const r = plan(a, { data: b });
  assert.equal(r.action, "合并");
  assert.equal(plan(r.next, { data: r.next }).action, "已同步");
  assert.throws(() => plan(a, null, "old-sha"));
  assert.deepEqual(
    [0, 1, 2, 3, 15].map(retryDelay),
    [30000, 60000, 180000, 300000, 1800000],
  );
});
test("纯计时更新不提交", () => {
  const a = empty();
  a.sessions.push({
    id: "s",
    name: "test",
    start: 1,
    time: 1,
    rev: "r",
    parents: [],
    pos: 0,
    seconds: 0,
    items: [{ id: "0-1", event: "first", order: "ABCD", pick: "" }],
  });
  const b = structuredClone(a);
  b.sessions[0].seconds = 123;
  assert.equal(plan(b, { data: a }).upload, false);
});
test("平台识别及跨平台令牌保护", () => {
  assert.equal(detect("https://gitee.com/me/data.git"), "gitee");
  assert.throws(() => client("gitee", "https://github.com/me/data", "mock"));
  assert.throws(() => client("gitee", "me/data", "github_pat_sample"));
  assert.throws(() =>
    client("github", "https://github.com.example.org/me/data", "mock"),
  );
});

import { protect, unprotect } from "../src/vault.js";
test("绑定凭据的加密、身份隔离与完整性", async () => {
  const value = {
    repo: "test/private",
    repositoryId: "42",
    branch: "main",
    token: "fake",
  };
  const device = await protect("github", value, "device");
  assert.equal(device.key.extractable, false);
  assert.deepEqual(await unprotect("github", device), value);
  await assert.rejects(unprotect("gitee", device));
  new Uint8Array(device.bytes)[0] ^= 1;
  await assert.rejects(unprotect("github", device));
  const protectedValue = await protect(
    "gitee",
    value,
    "password",
    "sample-passphrase",
  );
  assert.equal(protectedValue.key, undefined);
  await assert.rejects(unprotect("gitee", protectedValue, "wrong"));
  assert.deepEqual(
    await unprotect("gitee", protectedValue, "sample-passphrase"),
    value,
  );
});
test("拒绝 Classic 令牌及错误平台，禁止路径越界", () => {
  assert.throws(() => client("github", "user/data", "ghp_test"));
  assert.throws(() => client("github", "user/data", "gitee-mock"));
  assert.throws(() => client("github", "user/..", "github_pat_test"));
  assert.throws(() => client("github", "user/data", "github_pat_test", ".."));
});

import { repoUrl } from "../src/sync/platform.js";
test("新旧 GitHub 源码仓库均不能用作进度仓库", () => {
  for (const owner of ["Telos-NULL", "zzzccchhh"]) {
    assert.throws(
      () => repoUrl("github", `https://github.com/${owner}/maogai-quiz.git`),
      /不能绑定网页源码仓库/,
    );
  }
  assert.equal(
    repoUrl("github", "Telos-NULL/MaoGai-Data"),
    "https://github.com/Telos-NULL/MaoGai-Data",
  );
});
test("仓库地址规范化、无分支时引导初始化、分页及非默认分支写入", async () => {
  assert.equal(
    repoUrl("github", " user/notes.git "),
    "https://github.com/user/notes",
  );
  assert.equal(
    repoUrl("gitee", "https://gitee.com/user/notes.git/"),
    "https://gitee.com/user/notes",
  );
  assert.throws(() =>
    repoUrl("github", "https://github.com/user/notes/tree/main"),
  );
  const original = global.fetch;
  const api = () =>
    client("github", "user/notes", "github_pat_mock", "notes/spring");
  let branches = [],
    writes = 0;
  try {
    global.fetch = async (url, options) => {
      const u = new URL(url);
      if (options.method === "PUT") {
        writes++;
        assert.equal(JSON.parse(options.body).branch, "notes/spring");
        return Response.json({ content: { sha: "new" } });
      }
      if (u.pathname.endsWith("/branches")) {
        const offset = (Number(u.searchParams.get("page")) - 1) * 100;
        return Response.json(branches.slice(offset, offset + 100));
      }
      if (u.pathname.includes("/branches/"))
        return Response.json({}, { status: 404 });
      return Response.json({
        private: true,
        id: 123,
        size: 0,
        default_branch: "study",
      });
    };
    await assert.rejects(api().check(true), /README/);
    await assert.rejects(api().check(), /README/);
    branches = [{ name: "study" }];
    await assert.rejects(api().check(), /分支不存在/);
    branches.push(
      ...Array.from({ length: 99 }, (_, i) => ({ name: "test" + i })),
      { name: "notes/spring" },
    );
    const c = api();
    const result = await c.check(true);
    assert.equal(result.defaultBranch, "study");
    assert.equal(result.branches.length, 101);
    assert.equal(writes, 0);
    await c.check();
    await c.write(empty());
    assert.equal(writes, 1);
  } finally {
    global.fetch = original;
  }
});

test("首次默认 Gitee，空列表须核实根目录才能确认缺失", async () => {
  assert.equal(migrate({}).activeProvider, "gitee");
  const before = globalThis.fetch;
  let root = [];
  try {
    globalThis.fetch = async (url) =>
      Response.json(String(url).includes("progress.json") ? [] : root);
    const api = client("gitee", "user/data", "mock", "master");
    await assert.rejects(api.read(), /无法确认/);
    root = [{ name: "progress.json", type: "dir" }];
    await assert.rejects(api.read(), /是目录/);
    root = [{ name: "progress.json", type: "file" }];
    await assert.rejects(api.read(), /已有/);
    root = [{ name: "README.md" }];
    assert.equal(await api.read(), null);
  } finally {
    globalThis.fetch = before;
  }
});

import {
  coverage,
  complete,
  needsReview,
  answered,
  dueAt,
  daily,
  strongPaper,
  combo,
} from "../src/study.js";
function practice(n) {
  const data = empty();
  data.sessions.push({
    id: "one",
    rev: "rev1",
    parents: [],
    start: 1,
    time: 100,
    pos: 0,
    name: "章节练习",
    items: bank.slice(0, n).map((q) => ({
      id: q.id,
      event: q.id,
      order: Object.keys(q.o).join(""),
      pick: q.a,
      at: 10,
    })),
  });
  return data;
}
test("导论完整作答后自动前进，其他练习的有效提交计入覆盖", () => {
  const d = practice(59);
  const s = d.sessions[0];
  assert.ok(complete(s));
  assert.equal(coverage(d, records(d)).target.id, "1-1");
  const extra = practice(60).sessions[0];
  extra.name = "随机练习";
  d.sessions.push(extra);
  assert.equal(coverage(d, records(d)).target.id, "1-2");
  assert.equal(coverage(d, records(d)).total, 60);
});
test("已交卷空答、未提交多选、背题和历史正确答案分开处理", () => {
  const d = practice(25),
    s = d.sessions[0];
  Object.assign(s, { exam: true, done: 22, until: 22, points: [4, 4, 4] });
  s.items[0].pick = "";
  s.items[1].pick = s.items[1].pick === "A" ? "B" : "A";
  assert.equal(records(d).length, 24);
  assert.equal(coverage(d, records(d)).miss.size, 1);
  assert.equal(stats(records(d))["0-2"].wrong, 1);
  const old = practice(1).sessions[0];
  Object.assign(old.items[0], { event: "earlier", at: 3 });
  d.sessions.push(old);
  assert.equal(coverage(d, records(d)).miss.size, 0);
  assert.equal(stats(records(d))["0-1"].wrong, 0);
  old.read = true;
  assert.equal(coverage(d, records(d)).miss.size, 1);
  delete s.done;
  assert.equal(records(d).length, 0);
  assert.equal(coverage(d, records(d)).miss.size, 0);
  const x = s.items[21];
  s.exam = false;
  delete x.at;
  x.pick = "A";
  x.skippedAt = 30;
  assert.equal(answered(s, x), false);
  assert.equal(coverage(d, records(d)).miss.has(x.id), true);
});
test("新题完成后补漏，新轮次保留历史且支持双端合并", () => {
  const d = practice(960),
    x = d.sessions[0].items[5];
  delete x.at;
  x.skippedAt = 12;
  const c = coverage(d, records(d));
  assert.equal(c.target.id, x.id);
  assert.equal(c.fresh.length, 0);
  x.at = 30;
  assert.equal(coverage(d, records(d)).target, undefined);
  const b = empty();
  b.round = { n: 2, id: "2", time: 40, order: bank.map((q) => q.id).reverse() };
  b.rule = { time: 42, value: 2 };
  b.dismissed = { "0-1": 43 };
  const joined = merge(d, b);
  assert.equal(records(joined).length, 960);
  assert.equal(coverage(joined, records(joined)).target.id, "8-77");
  assert.equal(coverage(joined, records(joined)).total, 0);
  assert.deepEqual(joined, merge(b, d));
  assert.equal(plan(joined, { data: d }).upload, true);
  assert.equal(plan(d, { data: joined }).download, true);
  b.round.order.pop();
  assert.throws(() => validate(b));
});
test("错题连续答对、手动移出、再次答错和复习间隔", () => {
  const d = empty(),
    t = { lastWrong: 10, wrong: 1, streak: 0, last: 10 };
  assert.ok(needsReview(d, "0-1", t));
  assert.equal(dueAt(t), 600010);
  t.streak = 3;
  assert.equal(needsReview(d, "0-1", t), false);
  assert.equal(dueAt(t), 604800010);
  d.rule = { value: 0, time: 11 };
  assert.ok(needsReview(d, "0-1", t));
  d.dismissed = { "0-1": 12 };
  assert.equal(needsReview(d, "0-1", t), false);
  t.lastWrong = 13;
  assert.ok(needsReview(d, "0-1", t));
});
test("每日题单无重复、强化考试保持比例、连对按提交时间", () => {
  const d = practice(50);
  const qs = daily(
    bank,
    30,
    coverage(d, records(d)),
    () => true,
    () => true,
  );
  assert.equal(new Set(qs).size, 30);
  assert.equal(
    daily(
      bank.slice(0, 4),
      30,
      { done: {} },
      () => false,
      () => false,
    ).length,
    4,
  );
  const exam = strongPaper(bank, [15, 5, 5], (q) => Number(q.id === "0-1"));
  assert.deepEqual(
    types.map((t) => exam.filter((q) => q.k === t).length),
    [15, 5, 5],
  );
  assert.ok(exam.includes(bank[0]));
  assert.equal(combo(d.sessions[0]).best, 50);
});
test("双平台识别公开、私有仓库，缺少可见性时停止", async () => {
  const before = global.fetch;
  try {
    for (const name of ["github", "gitee"]) {
      const api = client(
        name,
        "user/data",
        name === "github" ? "github_pat_test" : "token",
        "main",
      );
      for (const visibility of [true, false, undefined]) {
        global.fetch = async (url) =>
          Response.json(
            String(url).includes("/branches/")
              ? { name: "main" }
              : { id: 1, private: visibility, default_branch: "main" },
          );
        if (visibility == null) await assert.rejects(api.check(), /可见性/);
        else
          assert.equal(
            (await api.check()).visibility,
            visibility ? "私有" : "公共",
          );
      }
    }
  } finally {
    global.fetch = before;
  }
});

import {
  duplicates,
  uniqueQuestions,
  filled,
  remainingBlanks,
  recordAnswer,
  recordSkip,
} from "../src/study.js";
test("重复题共享进度可逆，原题、成绩与事件不变", () => {
  const d = practice(63),
    s = d.sessions[0];
  assert.equal(duplicates.length, 39);
  assert.equal(uniqueQuestions(bank).length, 921);
  s.items.push({ id: "1-29", pick: "", skippedAt: 4 });
  const before = JSON.stringify(d);
  for (const share of [true, false]) {
    const p = coverage(d, records(d), share);
    assert.equal(p.miss.has("1-29"), !share);
    assert.equal(p.total + p.fresh.length + p.miss.size, 960);
    assert.equal(filled(s, p), share);
    assert.equal(remainingBlanks(s, p).length, share ? 0 : 1);
    assert.equal(records(d).length, 63);
  }
  assert.equal(JSON.stringify(d), before);
});
test("新记录按轮次标识，旧记录按时间，补答清理跳过", () => {
  const d = practice(3),
    [x, y, z] = d.sessions[0].items;
  d.round = { id: "second", n: 2, time: 100 };
  x.roundId = "second";
  y.at = 110;
  y.roundId = "initial";
  z.at = 101;
  assert.deepEqual(
    coverage(d, records(d)).current.map((r) => r.id),
    [x.id, z.id],
  );
  delete y.at;
  y.pick = "";
  recordSkip(y, d);
  assert.ok(coverage(d, records(d)).miss.has(y.id));
  y.pick = "A";
  recordAnswer(y, d, 12);
  assert.equal(y.skippedAt, undefined);
  assert.equal(y.skipRoundId, undefined);
  assert.equal(coverage(d, records(d)).total, 3);
});
test("旧版批量跳过只作提示，考试空答被其他任务补齐后仍是原卷空答", () => {
  const d = practice(3),
    s = d.sessions[0];
  for (const x of s.items) {
    delete x.at;
    x.pick = "";
    x.skippedAt = 3;
  }
  s.items[2].skipRoundId = "initial";
  assert.equal(coverage(d, records(d)).suspect.length, 2);
  s.exam = true;
  s.done = 5;
  const copy = JSON.stringify(s);
  const other = practice(3).sessions[0];
  other.id = "other";
  other.rev = "other";
  d.sessions.push(other);
  const p = coverage(d, records(d));
  assert.equal(p.miss.size, 0);
  assert.equal(remainingBlanks(s, p).length, 0);
  assert.equal(s.items.filter((x) => answered(s, x)).length, 0);
  assert.equal(JSON.stringify(s), copy);
});

test("整章任务关联同轮较早的跨设备作答，主动重练和计时任务独立", () => {
  const d = practice(2),
    s = practice(2).sessions[0];
  s.start = 1000;
  s.items.forEach((x) => {
    delete x.at;
    x.pick = "";
  });
  const p = coverage(d, records(d));
  assert.equal(filled(s, p), true);
  for (const flags of [
    { repeat: true },
    { timed: true },
    { exam: true },
    { roundId: "another" },
  ])
    assert.equal(filled({ ...s, ...flags }, p), false);
});

import { renderBoard } from "../src/sync/board.js";
import { fileDefaults } from "../src/sync/plan.js";
import { serializeProgress } from "../src/core.js";
test("学习看板统计真实进度、分数和重复题，不输出任务名及令牌", () => {
  const d = practice(63);
  const s = d.sessions[0];
  s.name = "private-note";
  s.exam = true;
  s.done = 100;
  s.points = [4, 4, 4];
  const board = renderBoard(d, fileDefaults());
  assert.match(board, /64 \/ 960/);
  assert.match(board, /\| 1 \| 252 \| 252 \| 252 \|/);
  assert.doesNotMatch(board, /private-note|最近作答/);
  assert.match(
    renderBoard(d, { ...fileDefaults(), recent: true }, false),
    /63 \/ 960/,
  );
  assert.equal(renderBoard(d, fileDefaults()), board);
});
test("看板为完整 Markdown，预览与文件一致且无旧版区域标记", () => {
  const md = renderBoard(empty(), fileDefaults());
  assert.ok(md.startsWith("# 毛概刷题 · 学习档案\n"));
  assert.ok(
    md.includes("[进入刷题网页](https://telos-null.github.io/MaoGai-QUIZ/)"),
  );
  assert.ok(
    md.includes("[项目源码](https://github.com/Telos-NULL/MaoGai-QUIZ)"),
  );
  assert.doesNotMatch(md, /MAOGAI-QUIZ:|区域外/);
  assert.ok(md.endsWith("\n"));
});
test("两平台兼容单行及大型多行进度，README 创建及更新使用对应版本", async () => {
  const original = global.fetch;
  const d = practice(960);
  for (let i = 0; i < 8; i++)
    d.sessions.push({ ...d.sessions[0], id: "copy" + i, rev: "rev" + i });
  const pretty = serializeProgress(d);
  assert.ok(pretty.length > 1048576);
  try {
    for (const platform of ["gitee", "github"]) {
      const api = client(
        platform,
        "user/data",
        platform === "gitee" ? "mock" : "github_pat_test",
        "study",
      );
      const files = new Map([
        [
          "progress.json",
          {
            sha: "old",
            content: Buffer.from(JSON.stringify(d)).toString("base64"),
          },
        ],
      ]);
      global.fetch = async (url, opts) => {
        const key = new URL(url).pathname.split("/").pop();
        const current = files.get(key);
        if (opts.method === "GET")
          return current
            ? Response.json(current)
            : Response.json({}, { status: 404 });
        const body = JSON.parse(opts.body);
        assert.equal(body.branch, "study");
        assert.equal(body.sha, current?.sha);
        assert.equal(
          opts.method,
          platform === "gitee" && !current ? "POST" : "PUT",
        );
        const file = { sha: "new", content: body.content };
        files.set(key, file);
        return Response.json({ content: file });
      };
      assert.equal((await api.read()).compact, true);
      await api.write(d, "old");
      const restored = await api.read();
      assert.equal(restored.compact, false);
      assert.deepEqual(restored.data, d);
      assert.equal(await api.readBoard(), null);
      await api.writeBoard("# 统计\n");
      const old = await api.readBoard();
      await api.writeBoard(old.text + "更新", old.sha);
      assert.equal((await api.readBoard()).text, "# 统计\n更新");
    }
  } finally {
    global.fetch = original;
  }
});

import { incremental, metrics, schema } from "../src/sync/chunks.js";
import { revise, checkpoint } from "../src/core.js";
test("本地连续修改合并中间版本，保留可跨设备合并的检查点", () => {
  const s = practice(1).sessions[0];
  for (let i = 0; i < 100; i++) revise(s);
  assert.deepEqual(s.parents, ["rev1"]);
  const saved = s.rev;
  checkpoint();
  revise(s);
  assert.deepEqual(s.parents, ["rev1", saved]);
});
function memoryRepo(data) {
  const files = new Map(),
    cacheMap = new Map();
  let head = { sha: "old", text: JSON.stringify(data) },
    written = [],
    reads = [];
  const api = {
    readProgress: async () => head,
    readPart: async (k) => {
      reads.push(k);
      return files.get(k);
    },
    createPart: async (k, text) => {
      assert.ok(!files.has(k));
      written.push(k);
      files.set(k, { text });
    },
    writeIndex: async (text, sha) => {
      assert.equal(head.sha, sha);
      head = { sha: sha + "x", text };
      return head.sha;
    },
  };
  const cache = {
    get: async (k) => cacheMap.get(k),
    put: async (k, v) => cacheMap.set(k, v),
    prune: async (keep) => {
      for (const k of cacheMap.keys()) if (!keep.has(k)) cacheMap.delete(k);
    },
  };
  const open = (force = false) => incremental(api, cache, {}, metrics(), force);
  return { files, written, reads, open, api, cacheMap };
}
test("V1 迁移和历史重建完整，单题仅上传任务头及一页，收藏只改一个分片", async () => {
  const d = practice(960),
    f = fileDefaults();
  const repo = memoryRepo(d);
  const io = repo.open();
  const current = await io.write(d, await io.read(), f);
  assert.equal(current.index.schema, schema);
  assert.ok(repo.files.has(current.index.backup));
  assert.deepEqual((await io.read("commit")).data, d);
  repo.reads.length = repo.written.length = 0;
  assert.deepEqual((await io.read()).data, d);
  assert.equal(repo.reads.length, 0);
  const edited = structuredClone(d);
  edited.sessions[0].items[101].pick = "A";
  edited.sessions[0].items[101].at = 88;
  edited.sessions[0].rev = "changed";
  const next = await io.write(edited, current, f);
  assert.equal(repo.written.length, 2);
  for (const k of repo.written) repo.cacheMap.delete(k);
  const fromSecond = await io.read();
  assert.deepEqual(fromSecond.data, edited);
  assert.equal(repo.reads.length, 2);
  repo.written.length = 0;
  edited.stars["0-1"] = { time: 12, on: true };
  await io.write(edited, next, f);
  assert.equal(repo.written.length, 1);
  assert.match(repo.written[0], /favorites/);
  const [key] = repo.written;
  repo.files.delete(key);
  await assert.rejects(repo.open(true).read(), /校验失败/);
  await assert.rejects(repo.open().read(), /校验失败/);
});
test("迁移中断保留旧文件，并复用已成功上传的分片", async () => {
  const d = practice(960),
    repo = memoryRepo(d),
    io = repo.open();
  const create = repo.api.createPart;
  repo.api.createPart = async (k, text) => {
    if (repo.written.length === 4) throw Error("断网");
    await create(k, text);
  };
  await assert.rejects(io.write(d, await io.read(), fileDefaults()), /断网/);
  assert.equal((await io.read()).sha, "old");
  repo.api.createPart = create;
  await io.write(d, await io.read(), fileDefaults());
  assert.deepEqual((await io.read()).data, d);
  assert.equal(new Set(repo.written).size, repo.written.length);
});
test("迁移校验阻止损坏分片切换索引，非法索引不得读取任意路径", async () => {
  const d = practice(5),
    repo = memoryRepo(d),
    io = repo.open();
  repo.api.readPart = async () => ({ text: "{}" });
  await assert.rejects(
    io.write(d, await io.read(), fileDefaults()),
    /校验失败/,
  );
  assert.equal((await io.read()).sha, "old");
  repo.api.readProgress = async () => ({
    sha: "bad",
    text: JSON.stringify({ schema, parts: [{ kind: "../x", hash: "1" }] }),
  });
  await assert.rejects(io.read(), /校验失败/);
});

test("短任务归档、长版本链、旧索引历史恢复与关缓存读取", async () => {
  const d = practice(32);
  d.sessions[0].done = 52;
  const active = practice(120).sessions[0];
  active.id = "new";
  active.rev = "two";
  active.parents = Array.from({ length: 1050 }, (_, i) => String(i));
  d.sessions.push(active);
  d.dismissed = { "0-1": 10 };
  d.round = { n: 2, time: 32, id: "round2" };
  const repo = memoryRepo(d);
  const io = repo.open();
  const first = await io.write(d, await io.read(), fileDefaults());
  assert.ok(first.index.parts.some((p) => p.kind === "archive"));
  assert.equal(first.index.parts.filter((p) => p.kind === "parents").length, 3);
  const saved = await repo.api.readProgress();
  const changed = structuredClone(d);
  changed.sessions[1].items[0].at = 999;
  changed.sessions[1].rev = "three";
  await io.write(changed, first, fileDefaults());
  const latest = await repo.api.readProgress();
  repo.api.readProgress = async (ref) => (ref === "before" ? saved : latest);
  const cold = incremental(repo.api, null, {}, metrics());
  assert.deepEqual((await cold.read("before")).data, d);
  assert.deepEqual((await cold.read()).data, changed);
});

import { transport } from "../src/sync/transport.js";
test("分片传输策略区分平台和模式，失败后降速，取消立即终止等待", async () => {
  for (const [mode, github, gitee] of [
    ["auto", 3, 1],
    ["fast", 4, 2],
    ["stable", 1, 1],
    ["compatible", 1, 1],
  ]) {
    assert.equal(transport(false, { transport: mode }).parallel(), github);
    assert.equal(transport(true, { transport: mode }).parallel(), gitee);
  }
  const controller = new AbortController();
  const task = { signal: controller.signal, report: () => controller.abort() };
  const policy = transport(false, task);
  let attempts = 0;
  await assert.rejects(
    policy.read("data", async () => {
      attempts++;
      throw Object.assign(Error("连接失败"), { network: true });
    }),
    { name: "AbortError" },
  );
  assert.equal(policy.parallel(), 1);
  assert.equal(attempts, 1);
});
test("Gitee 分片网络失败后使用同分支目录中的 Blob 版本并校验内容", async () => {
  const original = global.fetch;
  const key =
    "maogai/data/fe8866dde5301c6afcbcf4a4b969fa8201a6d08dd2497439eacfc293bc3a00e5.json";
  const text = serializeProgress({ schema: "maogai-2023/1" });
  const sha = "a".repeat(40);
  const paths = [];
  const stats = { sent: 0, received: 0, requests: 0 };
  try {
    global.fetch = async (url, opts) => {
      const u = new URL(url);
      paths.push(u.pathname);
      assert.equal(opts.method, "GET");
      if (u.pathname.endsWith("/git/blobs/" + sha))
        return Response.json({ content: Buffer.from(text).toString("base64") });
      assert.equal(u.searchParams.get("ref"), "dev/test");
      if (u.pathname.endsWith("/contents/maogai/data"))
        return Response.json([
          { name: key.split("/").pop(), sha, type: "file" },
        ]);
      throw new TypeError("Failed to fetch");
    };
    const api = client("gitee", "user/data", "mock", "dev/test", { stats });
    assert.deepEqual(await api.readPart(key), { text, sha });
    assert.equal(stats.blobs, 1);
    assert.equal(stats.retries, 2);
    assert.equal(paths.length, 4);
  } finally {
    global.fetch = original;
  }
});
test("权限与解析错误不重试，错误标明具体文件且不暴露凭据", async () => {
  const original = global.fetch;
  try {
    for (const status of [401, 403, 200]) {
      let calls = 0;
      global.fetch = async () => {
        calls++;
        return new Response("invalid", { status });
      };
      const api = client("github", "user/data", "github_pat_mock", "main");
      await assert.rejects(
        api.readPart("maogai/items/test.json"),
        (e) =>
          e.requestStep === "读取 maogai/items/test.json · GET" &&
          e.requestMs >= 0 &&
          !e.message.includes("github_pat_mock") &&
          (status === 200 ? e.name === "SyntaxError" : e.status === status),
      );
      assert.equal(calls, 1);
    }
  } finally {
    global.fetch = original;
  }
});
test("持续失败只重试三次，最后的失败保留文件和请求类型", async () => {
  const original = global.fetch;
  try {
    let calls = 0;
    global.fetch = async (url) => {
      if (url.includes("maogai/items?")) return Response.json([]);
      calls++;
      return Response.json({}, { status: 503 });
    };
    const api = client("github", "user/data", "github_pat_mock", "main");
    await assert.rejects(
      api.readPart("maogai/items/test.json"),
      (e) =>
        e.status === 503 &&
        e.requestStep === "读取 maogai/items/test.json · GET",
    );
    assert.equal(calls, 4);
  } finally {
    global.fetch = original;
  }
});

test("学习档案按远端索引列出分片与迁移备份，兼容单文件和空仓库", () => {
  const show = (remote) =>
    renderBoard(empty(), fileDefaults(), true, { repo: "demo/data", remote });
  assert.doesNotMatch(show(null), /progress\.json/);
  assert.match(show(undefined), /请先检查远端/);
  const legacy = show({ data: empty() });
  assert.match(legacy, /maogai-2023\/1/);
  assert.doesNotMatch(legacy, /maogai\//);
  const index = {
    version: 7,
    parts: ["data", "items", "items"].map((kind) => ({ kind })),
    backup: "maogai/backup/" + "a".repeat(64) + ".json",
  };
  const md = show({ index });
  assert.ok(md.includes("demo/data") && md.includes(index.backup));
  assert.match(md, /版本 7 · 当前索引引用 3 个分片/);
  assert.match(md, /maogai\/items.*2 个分片/);
  assert.doesNotMatch(md, /maogai\/favorites/);
  index.backup = "https://example.org/";
  assert.doesNotMatch(show({ index }), /example\.org/);
});
