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
test("限定仓库地址并拒绝公开仓库", async () => {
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
