import { bank } from "../src/core.js";
import { seal } from "../src/vault.js";
import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { tmpdir } from "node:os";
import { join } from "node:path";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4188, strictPort: true },
});
let browser;
async function checkQuestionTop(page) {
  await expect
    .poll(() =>
      page.locator(".exercise-meta").evaluate((el) => {
        const top = el.getBoundingClientRect().top;
        const atBottom =
          window.scrollY + innerHeight >=
          document.documentElement.scrollHeight - 1;
        return top >= 9 && (top <= 11 || atBottom);
      }),
    )
    .toBe(true);
}
function optionLayout(page) {
  return page.locator(".option span").evaluateAll((texts) =>
    texts.map((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      return [
        text.parentElement.offsetHeight,
        text.offsetWidth,
        range.getClientRects().length,
      ];
    }),
  );
}
try {
  browser = await chromium.launch({ channel: process.env.BROWSER || "msedge" });
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e);
  });
  const accept = () => p.locator("dialog[open] .accept").click();
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const see = async (s) => expect(p.locator("body")).toContainText(s);
  await p.clock.install();
  await p.goto("http://127.0.0.1:4188/MaoGai-QUIZ/");
  await click("下一步");
  await p.goBack();
  await see("新手指南　1 / 3");
  await click("下一步");
  await click("下一步");
  await click("开始使用");
  await p.screenshot({ path: join(tmpdir(), "mg-phone.png") });
  await click("开始顺序练习");
  const singleLayout = await optionLayout(p);
  await p.locator(".option").nth(2).click();
  await see("回答正确");
  expect(await optionLayout(p)).toEqual(singleLayout);
  await p.getByRole("button", { name: /题卡/ }).click();
  await expect(p.locator("aside")).toBeVisible();
  await p.goBack();
  await expect(p.locator("aside")).toBeHidden();
  await click("下一题");
  await checkQuestionTop(p);
  await p.reload();
  await click("继续刷题");
  await see("原题 2");
  await click("结束练习");
  await accept();
  await click("完整回顾");
  await see("回答正确");
  await click("首页");
  await p.setViewportSize({ width: 1200, height: 890 });
  await p.screenshot({ path: join(tmpdir(), "mg-wide.png") });
  await p.locator(".tile").nth(3).click();
  await click("开始考试 · 25 题");
  await p.locator(".option").first().click();
  await p.goBack();
  await see("暂时退出考试");
  await p.goBack();
  await expect(p.locator("dialog[open]")).toHaveCount(0);
  await expect(p.locator(".option.selected")).toHaveCount(1);
  await p.goBack();
  await accept();
  await see("开始考试");
  await p.goForward();
  await expect(p.locator(".option.selected")).toHaveCount(1);
  await click("交卷");
  await accept();
  await see("完整回顾");
  await see("本次未答 24 题");
  await see("补刷未答 ·");
  await expect(p.getByRole("button", { name: /重练错题 · 24/ })).toHaveCount(0);
  await click("历史");
  await see("模拟考试");
  await click("同步");
  const interval = p.getByRole("button", { name: /同步间隔，/ });
  await interval.click();
  await p.goBack();
  await expect(p.locator("dialog[open]")).toHaveCount(0);
  await interval.click();
  await click("自定义时间");
  await p.getByLabel("自定义分钟数").fill("17");
  await click("确定");
  await expect(interval).toContainText("17 分钟");
  await interval.click();
  await click("每 5 分钟");
  await p.goBack();
  await see("模拟考试");
  await click("同步");
  await expect(p.locator(".providers button").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await p.locator(".providers button").filter({ hasText: "GitHub" }).click();
  let board = null,
    boardWrites = 0,
    boardDenied = false;
  let file = null,
    githubPrivate = true,
    githubId = 123,
    denied = false;
  await p.route("https://api.github.com/**", (route) => {
    const r = route.request();
    if (r.url().includes("/branches?"))
      return route.fulfill({
        json: [{ name: "study/2023" }, { name: "main" }],
      });
    if (r.url().includes("/branches/"))
      return route.fulfill({ json: { name: "main" } });
    if (denied) return route.fulfill({ status: 401, json: {} });
    if (r.url().includes("/contents/README.md")) {
      if (r.method() === "PUT") {
        if (boardDenied) return route.fulfill({ status: 403, json: {} });
        boardWrites++;
        board = {
          sha: "readme-" + boardWrites,
          content: r.postDataJSON().content,
        };
        return route.fulfill({ json: { content: board } });
      }
      return route.fulfill({ status: board ? 200 : 404, json: board || {} });
    }
    if (r.method() === "PUT") {
      file = { sha: "abc", content: r.postDataJSON().content };
      return route.fulfill({ json: { content: file } });
    }
    if (r.url().includes("/contents/"))
      return route.fulfill({ status: file ? 200 : 404, json: file || {} });
    return route.fulfill({
      json: {
        id: githubId,
        private: githubPrivate,
        default_branch: "main",
        size: 0,
      },
    });
  });
  await p.getByPlaceholder(/用户名\/MaoGai-Data/).fill("user/data");
  await p.locator("input[type=password]").first().fill("github_pat_mock");
  await click("测试连接");
  const selectBranch = p.locator(".branch-select");

  await expect(selectBranch.locator("span")).toHaveText("main（默认分支）");
  await expect(p.getByPlaceholder(/用户名\/MaoGai-Data/)).toHaveValue(
    "https://github.com/user/data",
  );
  await selectBranch.click();
  await p
    .locator("dialog[open] .choices button")
    .filter({ hasText: "study/2023" })
    .click();
  await click("测试连接");
  await expect(selectBranch).toContainText("study/2023");
  await selectBranch.click();
  await p
    .locator("dialog[open] .choices button")
    .filter({ hasText: "main" })
    .click();
  expect(file).toBeNull();
  await p.locator('input[value="device"]').check();
  await click("绑定并保存");
  await see("推送完成");
  await expect.poll(() => boardWrites).toBe(1);
  await click("首页");
  await expect(p.locator(".backup-notice")).toHaveCount(0);
  await click("同步配置");
  const decoded = () => Buffer.from(file.content, "base64").toString();
  expect(decoded()).toContain('\n  "schema"');
  const beforeFormat = JSON.parse(decoded());
  expect(Buffer.from(board.content, "base64").toString()).toContain("学习概览");
  file = {
    sha: "old-format",
    content: Buffer.from(JSON.stringify(beforeFormat)).toString("base64"),
  };
  await p.locator(".sync-settings .full").click();
  await expect(p.getByRole("status")).toContainText("排版更新");
  expect(JSON.parse(decoded())).toEqual(beforeFormat);
  expect(decoded()).toContain('\n  "schema"');
  expect(boardWrites).toBe(1);
  await p.locator(".file-options summary").click();
  await click("预览 README");
  await expect(p.locator(".file-options pre")).toContainText("章节进度");
  await expect(p.locator(".file-options pre")).toHaveText(
    Buffer.from(board.content, "base64").toString(),
  );
  await p.locator(".file-options summary").click();
  board = {
    sha: "custom",
    content: Buffer.from("# 我的笔记\n保留此处").toString("base64"),
  };
  await p.clock.fastForward(301000);
  await expect.poll(() => boardWrites).toBe(2);
  await expect(p.locator("dialog[open]")).toHaveCount(0);
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  const generated = Buffer.from(board.content, "base64").toString();
  expect(generated).toMatch(/^# 毛概刷题/);
  expect(generated).not.toMatch(/我的笔记|保留此处|MAOGAI-QUIZ:/);
  await p.locator(".sync-settings .full").click();
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  expect(boardWrites).toBe(2);
  board = {
    sha: "broken",
    content: Buffer.from("<!-- MAOGAI-QUIZ:START -->").toString("base64"),
  };
  await p.locator(".sync-settings .full").click();
  await expect.poll(() => boardWrites).toBe(3);
  expect(Buffer.from(board.content, "base64").toString()).toBe(generated);
  await p.locator(".file-options summary").click();
  await p.getByLabel("考试统计", { exact: true }).uncheck();
  boardDenied = true;
  await click("立即更新远端文件");
  await expect(p.getByRole("status")).toContainText("README 更新失败");
  expect(JSON.parse(decoded())).toEqual(beforeFormat);
  boardDenied = false;
  await click("立即更新远端文件");
  await expect.poll(() => boardWrites).toBe(4);
  expect(Buffer.from(board.content, "base64").toString()).not.toContain(
    "考试统计",
  );
  await p.locator(".file-options summary").click();
  githubPrivate = false;
  await p.clock.fastForward(301000);
  await expect(p.getByRole("status")).toContainText("仓库已公开");
  await p.locator(".sync-settings .full").click();
  await accept();
  await expect(p.getByRole("status")).toContainText("无需更新");
  await p.locator(".file-options summary").click();
  const boardOption = p.getByLabel("自动生成 README 学习看板");
  await expect(boardOption).not.toBeChecked();
  await boardOption.click();
  await expect(p.locator("dialog[open]")).toContainText("公共仓库首页");
  await accept();
  await expect(boardOption).toBeChecked();
  await boardOption.click();
  await expect(boardOption).not.toBeChecked();
  await p.locator(".file-options summary").click();
  githubId = 999;
  await p.locator(".sync-settings .full").click();
  await see("仓库 ID 已变化");
  githubId = 123;
  denied = true;
  await p.locator(".sync-settings .full").click();
  await see("令牌已失效");
  await expect(p.getByPlaceholder(/用户名\/MaoGai-Data/)).toHaveValue(
    "https://github.com/user/data",
  );
  denied = false;
  await p.locator("input[type=password]").first().fill("github_pat_mock");
  await click("绑定并保存");
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  await click("↑ 推送进度");
  await accept();
  await see("推送完成");
  file.sha = "modified-on-another-device";
  await click("↑ 推送进度");
  await see("已刷新远端信息");
  expect(file.sha).toBe("modified-on-another-device");
  await click("↓ 拉取进度");
  await accept();
  await see("拉取完成");
  expect(Buffer.from(file.content, "base64").toString()).not.toContain("mock");
  const methods = [];
  let giteeFile = null,
    blockUpload = false,
    release,
    reads = 0;
  await p.route("https://gitee.com/api/v5/**", async (route) => {
    const r = route.request();
    if (r.url().includes("/branches?"))
      return route.fulfill({ json: [{ name: "master" }, { name: "review" }] });
    if (r.url().includes("/branches/"))
      return route.fulfill({ json: { name: "master" } });
    if (r.headers().authorization !== "Bearer gitee-mock")
      errors.push("wrong platform authorization");
    if (r.method() !== "GET") {
      methods.push(r.method());
      if (blockUpload) await new Promise((resolve) => (release = resolve));
      giteeFile = {
        sha: "gitee-" + methods.length,
        content: r.postDataJSON().content,
      };
      return route.fulfill({
        status: r.method() === "POST" ? 201 : 200,
        json: { content: giteeFile },
      });
    }
    if (r.url().includes("/contents?"))
      return route.fulfill({ json: [{ name: "README.md", type: "file" }] });
    if (r.url().includes("/contents/")) {
      reads++;
      return route.fulfill({
        status: 200,
        json: giteeFile || [],
      });
    }
    return route.fulfill({
      json: { id: 456, private: false, default_branch: "master", size: 1 },
    });
  });
  await p.locator(".providers button").filter({ hasText: "Gitee" }).click();
  await click("首页");
  await expect(p.locator(".backup-notice")).toContainText("已绑定的 GitHub");
  await click("选择平台");
  const auth = p.locator("input[type=password]").first();
  await expect(auth).toHaveValue("");
  await p
    .getByPlaceholder(/用户名\/MaoGai-Data/)
    .fill("https://gitee.com/user/progress.git");
  await auth.fill("gitee-mock");
  await click("测试连接");
  await expect(selectBranch).toContainText("master");
  await expect(p.getByPlaceholder(/用户名\/MaoGai-Data/)).toHaveValue(
    "https://gitee.com/user/progress",
  );
  expect(methods).toEqual([]);
  await p.locator('input[value="device"]').check();
  await click("绑定并保存");
  await expect(p.locator("dialog[open]")).toContainText("公共仓库");
  await p.goBack();
  await expect(p.getByRole("status")).toContainText("未确认");
  expect(methods).toEqual([]);
  await click("绑定并保存");
  await accept();
  await expect(p.getByRole("status")).toContainText("推送完成");
  await expect(p.locator(".sync-settings .box")).toContainText(
    "user/progress / master",
  );
  expect(methods).toEqual(["POST"]);
  await p.locator(".sync-settings .full").click();
  await expect(p.getByRole("status")).toContainText("无需更新");
  expect(methods).toEqual(["POST"]);
  const beforeTimer = reads;
  await p.clock.fastForward(301000);
  await expect.poll(() => reads).toBeGreaterThan(beforeTimer);
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  expect(methods).toEqual(["POST"]);
  const progressRoute = /gitee\.com.*\/contents\/progress\.json/;
  let blocked;
  const hold = (route) => {
    blocked = route;
  };
  const syncButton = p.locator(".sync-settings .full");
  await p.route(progressRoute, hold);
  await syncButton.click();
  await expect.poll(() => !!blocked).toBeTruthy();
  await p.locator(".sync-settings .stop").click();
  await expect(p.getByRole("status")).toContainText("已停止本次同步");
  await blocked.abort().catch(() => {});
  blocked = null;
  await syncButton.click();
  await expect.poll(() => !!blocked).toBeTruthy();
  await p.locator(".providers button").filter({ hasText: "GitHub" }).click();
  await expect(p.locator(".sync-settings .box")).toContainText(
    "user/data / main",
  );
  await blocked.abort().catch(() => {});
  await p.unroute(progressRoute);
  await p.locator(".providers button").filter({ hasText: "Gitee" }).click();
  await expect(syncButton).toBeEnabled();
  await p.route(progressRoute, (route) => route.abort("failed"));
  await syncButton.click();
  await expect(p.getByRole("status")).toContainText("读取 progress.json");
  await click("取消重试");
  await expect(p.getByRole("status")).toContainText("已取消本轮重试");
  await p.unroute(progressRoute);
  await p.setViewportSize({ width: 390, height: 844 });
  await interval.click();
  await p.screenshot({
    path: join(tmpdir(), "mg-sheet.png"),
    animations: "disabled",
  });
  await p.goBack();
  await expect(p.locator("dialog[open]")).toHaveCount(0);
  await p.screenshot({ path: join(tmpdir(), "mg-cloud.png") });
  await click("首页");
  await p.screenshot({ path: join(tmpdir(), "mg-smart.png") });
  await expect(p.locator(".syncbar")).toHaveCount(0);
  // The repository contains a full legacy introduction with no explicit finish.
  const personal = JSON.parse(Buffer.from(giteeFile.content, "base64"));
  personal.sessions.push({
    id: "prior",
    rev: "prior-r1",
    parents: [],
    time: 100,
    start: 1,
    pos: 58,
    name: "章节练习",
    seconds: 45,
    items: bank.slice(0, 59).map((q) => ({
      event: "old" + q.id,
      id: q.id,
      order: Object.keys(q.o).join(""),
      pick: q.a,
      at: 50,
    })),
  });
  giteeFile = {
    sha: "old-progress",
    content: Buffer.from(JSON.stringify(personal)).toString("base64"),
  };
  await p.locator("header .sync-shortcut").click();
  await expect(p.locator('header button[aria-label="智能同步"]')).toBeEnabled();
  expect(methods).toEqual(["POST", "PUT"]);
  expect(JSON.parse(Buffer.from(giteeFile.content, "base64"))).toEqual(
    personal,
  );
  await p.locator("header .sync-shortcut").click();
  await expect(p.locator('header button[aria-label="智能同步"]')).toBeEnabled();
  expect(methods).toEqual(["POST", "PUT"]);
  await expect(p.locator(".hero h1")).toContainText("第一章");
  await expect(
    p.locator(".line").filter({ hasText: "导论" }).first(),
  ).toContainText("59 / 59");
  await p.screenshot({ path: join(tmpdir(), "mg-resume.png") });
  await p.reload();
  await expect(p.locator(".hero h1")).toContainText("第一章");
  await click("继续刷题");
  await expect(p.locator(".exercise small").first()).toContainText("第一章");
  await p.goBack();
  await expect(p.locator(".hero h1")).toContainText("第一章");
  await click("题库");
  await p.getByPlaceholder("搜索题干、选项或题号，如 1-20").fill("0-22");
  await click("练习本题");
  await p.goBack();
  await expect(p.getByPlaceholder(/搜索题干/)).toHaveValue("0-22");
  await p.goForward();
  await see("单题练习");
  blocked = null;
  await p.route(progressRoute, (route) =>
    route.request().method() === "PUT" ? hold(route) : route.fallback(),
  );
  await p.locator('header button[aria-label="智能同步"]').click();
  await expect.poll(() => !!blocked).toBeTruthy();
  await p.locator('header button[aria-label="停止同步"]').click();
  await see("远端写入结果待确认");
  await blocked.abort().catch(() => {});
  await p.unroute(progressRoute);
  blockUpload = true;
  await p.locator('header button[aria-label="智能同步"]').click();
  await expect.poll(() => !!release).toBeTruthy();
  for (const option of await p.locator(".option").all()) await option.click();
  await click("提交答案");
  await see("回答正确");
  blockUpload = false;
  release();
  await expect(p.locator('header button[aria-label="智能同步"]')).toBeEnabled();
  await see("回答正确");
  await click("结束练习");
  await accept();
  await expect.poll(() => methods.length).toBe(4);
  await expect(p.locator('header button[aria-label="智能同步"]')).toBeEnabled();
  expect(methods).toEqual(["POST", "PUT", "PUT", "PUT"]);
  expect(
    JSON.parse(Buffer.from(giteeFile.content, "base64")).sessions.at(-1)
      .items[0].pick,
  ).toBe("ABCD");
  await click("首页");
  await p.locator(".tile").nth(3).click();
  await click("开始考试 · 25 题");
  // A remote update must not detach the session being edited.
  await p.locator('header button[aria-label="智能同步"]').click();
  await expect(p.locator('header button[aria-label="智能同步"]')).toBeEnabled();
  await expect(p.locator(".sync-shortcut .synced")).toHaveCount(1);
  await expect(p.locator(".sync-shortcut .synced path")).toHaveCount(1);
  await expect(p.locator(".toast")).toBeVisible();
  await p.clock.fastForward(2600);
  await expect(p.locator(".sync-shortcut .synced")).toHaveCount(0);
  await expect(p.locator(".toast")).toHaveCount(0);
  const incoming = JSON.parse(Buffer.from(giteeFile.content, "base64"));
  incoming.stars["0-1"] = { time: Date.now(), on: true };
  giteeFile = {
    sha: "remote-star",
    content: Buffer.from(JSON.stringify(incoming)).toString("base64"),
  };
  await p.locator('header button[aria-label="智能同步"]').click();
  await expect(p.locator('header button[aria-label="智能同步"]')).toBeEnabled();
  await p.getByRole("button", { name: /题卡/ }).click();
  await p.locator(".tiles button").nth(15).click();
  expect(await p.locator(".option").count()).toBe(2);
  await p.locator(".option").first().click();
  await p.reload();
  await click("我的");
  await click("云端同步与备份");
  await expect(p.locator(".sync-settings .box")).toContainText(
    "user/progress / master",
  );
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  await expect(auth).toHaveCount(0);
  const stored = () =>
    p.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open("MaoGai-QUIZ-2023");
        r.onsuccess = () => resolve(r.result);
      });
      const results = await new Promise((resolve) => {
        const r = db.transaction("kv").objectStore("kv").getAll();
        r.onsuccess = () => resolve(r.result);
      });
      db.close();
      return {
        json: JSON.stringify(results),
        keys: results.filter((x) => x.key).map((x) => x.key.extractable),
      };
    });
  const snapshot = await stored();
  expect(snapshot.keys).toEqual([false, false]);
  expect(snapshot.json).not.toMatch(
    /user\/data|user\/progress|github_pat_mock|gitee-mock|master/,
  );
  await p.locator(".providers button").filter({ hasText: "GitHub" }).click();
  await expect(p.locator(".sync-settings .box")).toContainText(
    "user/data / main",
  );
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  const settings = () => p.getByText("账户与安全", { exact: true }).click();
  await settings();
  await click("更改保存方式或密码");
  await p.locator('input[value="password"]').check();
  await p
    .getByPlaceholder("至少 10 个字符，忘记后需重新绑定")
    .fill("correct-password");
  await click("保存安全设置");
  await see("凭据保存方式已更新");
  await p.reload();
  await expect(p.locator(".backup-notice")).toContainText("请解锁");
  await click("智能同步");
  await p.getByPlaceholder("输入原本的本地密码").fill("wrong");
  await click("解锁并检查");
  await see("本地密码错误");
  await p.getByPlaceholder("输入原本的本地密码").fill("correct-password");
  await click("解锁并检查");
  await expect(p.locator(".sync-settings .box")).toContainText(
    "user/data / main",
  );
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  await settings();
  await click("更改保存方式或密码");
  await p.locator('input[value="session"]').check();
  await click("保存安全设置");
  await see("凭据保存方式已更新");
  await p.reload();
  await click("我的");
  await click("云端同步与备份");
  await p.locator(".providers button").filter({ hasText: "GitHub" }).click();
  await expect(p.getByPlaceholder(/用户名\/MaoGai-Data/)).toHaveValue("");
  expect((await stored()).keys).toEqual([false]);
  await click("首页");
  await p.locator(".resume").filter({ hasText: "模拟考试" }).first().click();
  expect(await p.locator(".option.selected").count()).toBe(1);
  await click("交卷");
  await accept();
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // Seed the previous release's exact IndexedDB layout without real credentials.
  const legacy = await seal("github_pat_mock", "old-password");
  await p.evaluate(async (vault) => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("MaoGai-QUIZ-2023");
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction("kv", "readwrite"),
      kv = tx.objectStore("kv"),
      req = kv.get("state");
    req.onsuccess = () => {
      const local = req.result;
      delete local.prefs.themeMode;
      delete local.prefs.themeAnimation;
      local.prefs.dark = true;
      Object.assign(local.prefs.providers.github, {
        repo: "user/data",
        branch: "main",
        vault,
        log: ["test-log"],
      });
      local.prefs.activeProvider = "github";
      kv.delete("binding-v2:github");
      kv.delete("binding-v2:gitee");
      Object.assign(local.prefs.providers.gitee, {
        repo: "user/progress",
        branch: "master",
      });
      kv.put(local, "state");
    };
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  }, legacy);
  await p.reload();
  await expect(p.locator(".theme-cycle")).toHaveAccessibleName(
    "切换主题，当前深色",
  );
  expect(
    await p.evaluate(() => localStorage.getItem("MaoGai-QUIZ:theme")),
  ).toBe("dark");
  await click("智能同步");
  githubPrivate = true;
  await see("首次解锁后将迁移旧版凭据");
  expect((await stored()).json).not.toMatch(
    /user\/data|user\/progress|github_pat_mock/,
  );
  await p.getByPlaceholder("输入原本的本地密码").fill("old-password");
  await click("解锁并检查");
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  expect((await stored()).json).toContain("test-log");
  await p.reload();
  await click("智能同步");
  await p.getByPlaceholder("输入原本的本地密码").fill("old-password");
  await click("解锁并检查");
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  await p.locator(".providers button").filter({ hasText: "Gitee" }).click();
  await expect(p.getByPlaceholder(/用户名\/MaoGai-Data/)).toHaveValue(
    "https://gitee.com/user/progress",
  );
  await p.context().setOffline(true);
  await p.reload();
  await see("学习进度");
  expect(errors).toHaveLength(0);
  const embedded = await browser.newPage({
    viewport: { width: 320, height: 680 },
    userAgent: "Mozilla/5.0 MicroMessenger/8.0",
    colorScheme: "dark",
  });
  embedded.setDefaultTimeout(4000);
  await embedded.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value) => {
          if (window.copied) throw Error("blocked");
          window.copied = value;
        },
      },
    });
  });
  await embedded.goto("http://127.0.0.1:4188/MaoGai-QUIZ/");
  const hit = (name) =>
    embedded.getByRole("button", { name, exact: true }).click();
  await hit("跳过");
  await expect(embedded.locator(".backup-notice")).toContainText(
    "远程仓库未绑定",
  );
  await hit("复制链接");
  await expect(embedded.getByRole("alert")).toContainText("链接已复制");
  expect(await embedded.evaluate(() => window.copied)).toBe(
    "https://telos-null.github.io/MaoGai-QUIZ/",
  );
  await hit("复制链接");
  await expect(embedded.locator(".edge-notice input")).toHaveValue(
    "https://telos-null.github.io/MaoGai-QUIZ/",
  );
  expect(
    await embedded.evaluate(() => document.documentElement.scrollWidth),
  ).toBe(320);
  await hit("关闭 Edge 推荐");
  await embedded.reload();
  await hit("立即绑定");
  await expect(embedded.locator(".home-notice")).toHaveCount(0);
  await expect(embedded.locator(".sync-settings")).toBeVisible();
  await hit("首页");
  await expect(embedded.locator(".edge-notice")).toHaveCount(0);
  await expect(embedded.locator(".backup-notice")).toBeVisible();
  await embedded.close();
  const phone = await browser.newPage({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  phone.setDefaultTimeout(4000);
  phone.on("pageerror", (e) => errors.push(e));
  await phone.goto("http://127.0.0.1:4188/MaoGai-QUIZ/");
  const tap = (name) =>
    phone.getByRole("button", { name, exact: true }).first().tap();
  await tap("跳过");
  const cycle = phone.locator('[title="切换主题"]');
  await expect(cycle).toHaveAccessibleName("切换主题，当前跟随系统");
  await cycle.tap();
  await expect(cycle).toHaveAccessibleName("切换主题，当前浅色");
  await cycle.tap();
  await expect(phone.locator("html")).not.toHaveAttribute(
    "data-theme-fx",
    /.+/,
  );
  await expect(phone.locator("html")).toHaveClass(/dark/);
  await tap("题库");
  await tap("题库");
  await expect(phone.locator("nav button").first()).toHaveCSS(
    "-webkit-tap-highlight-color",
    "rgba(0, 0, 0, 0)",
  );
  await phone.getByRole("button", { name: /题目类型，/ }).tap();
  await tap("判断题型");
  await expect(phone.locator(".picker").first()).toContainText("判断题型");
  await phone.goBack();
  await expect(phone.locator(".hero")).toBeVisible();
  await tap("同步");
  await phone.getByRole("button", { name: /同步间隔，/ }).tap();
  await tap("自定义时间");
  await phone.getByLabel("自定义分钟数").fill("0");
  await expect(phone.getByRole("button", { name: "确定" })).toBeDisabled();
  await phone.getByLabel("自定义分钟数").fill("12");
  await phone.screenshot({ path: join(tmpdir(), "mg-dark-sheet.png") });
  await tap("确定");
  await expect(phone.getByRole("button", { name: /同步间隔，/ })).toContainText(
    "12 分钟",
  );
  expect(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await phone.goBack();
  await expect(phone.locator(".hero")).toBeVisible();
  await phone.reload();
  await expect(cycle).toHaveAccessibleName("切换主题，当前深色");
  await tap("我的");
  await tap("跟随系统");
  await phone.emulateMedia({ colorScheme: "dark" });
  await expect(phone.locator("html")).toHaveClass(/dark/);
  await phone.emulateMedia({ colorScheme: "light" });
  await expect(phone.locator("html")).not.toHaveClass(/dark/);
  await tap("深色");
  await phone.getByLabel("主题切换动画").uncheck();
  await phone.emulateMedia({ reducedMotion: "no-preference" });
  await tap("浅色");
  await expect(phone.locator("html")).not.toHaveAttribute(
    "data-theme-fx",
    /.+/,
  );
  await phone.reload();
  await tap("我的");
  await expect(phone.getByLabel("主题切换动画")).not.toBeChecked();
  await phone.getByLabel("主题切换动画").check();
  await tap("首页");
  await expect(phone.locator(".hero")).toBeVisible();
  const root = phone.locator("html");
  const finished = () =>
    expect(root).not.toHaveAttribute("data-theme-fx", /.+/);
  await cycle.tap();
  await expect(root).toHaveClass(/dark/);
  await expect
    .poll(() =>
      phone.evaluate(() =>
        document.getAnimations().map((a) => a.animationName),
      ),
    )
    .toContain("reveal-theme");
  const waveFinished = phone.evaluate(async () => {
    const wave = document
      .getAnimations()
      .find((a) => a.animationName === "reveal-theme");
    // The delayed status text must not cancel the root transition mid-flight.
    try {
      await wave.finished;
      return true;
    } catch {
      return false;
    }
  });
  await phone.screenshot({ path: join(tmpdir(), "mg-theme.png") });
  expect(await waveFinished).toBe(true);
  await finished();
  await cycle.tap();
  await expect(root).not.toHaveClass(/dark/);
  await phone.screenshot({ path: join(tmpdir(), "mg-theme-reverse.png") });
  await finished();
  await phone.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveClass(/dark/);
  await finished();
  await cycle.evaluate((el) => {
    for (let i = 0; i < 10; i++) el.click();
  });
  await finished();
  await expect(cycle).toHaveAccessibleName("切换主题，当前浅色");
  await expect(root).not.toHaveClass(/dark/);
  await cycle.tap();
  await expect(root).toHaveClass(/dark/);
  await cycle.evaluate((el) => {
    const wave = document
      .getAnimations()
      .find((a) => a.animationName === "reveal-theme");
    el.click();
    el.click();
    if (wave && wave.playState === "idle") throw Error("当前扩散动画被中断");
  });
  await finished();
  await expect(root).not.toHaveClass(/dark/);
  await expect(cycle).toHaveAccessibleName("切换主题，当前浅色");
  await phone.evaluate(() =>
    Object.defineProperty(document, "startViewTransition", {
      value: undefined,
    }),
  );
  await cycle.tap();
  await expect(root).toHaveClass(/dark/);
  await finished();
  await phone.emulateMedia({ colorScheme: "light" });
  await phone.route("**/assets/index-*.js", (route) => route.abort());
  await phone.reload();
  await expect(root).toHaveCSS("background-color", "rgb(15, 29, 28)");
  await expect(cycle).toHaveCount(0);
  await phone.close();
  const study = await browser.newPage({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  study.setDefaultTimeout(4000);
  study.on("pageerror", (e) => errors.push(e));
  await study.goto("http://127.0.0.1:4188/MaoGai-QUIZ/");
  const press = (name) =>
    study.getByRole("button", { name, exact: true }).first().click();
  await press("跳过");
  await expect(study.locator(".edge-notice")).toHaveCount(0);
  await expect(study.locator(".more-study")).not.toHaveAttribute("open", "");
  await press("同步配置");
  await expect(study.getByText("云端进度同步", { exact: true })).toBeVisible();
  await press("首页");
  for (const width of [
    320, 360, 390, 430, 768, 960, 961, 1024, 1366, 1440, 1920, 2560,
  ]) {
    await study.setViewportSize({ width, height: 844 });
    await expect(study.locator(".more-study button:visible")).toHaveCount(
      width >= 961 ? 10 : 0,
    );
    await expect(study.locator(".tile")).toHaveCount(10);
    expect(
      await study.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await study.setViewportSize({ width: 390, height: 844 });
  await press("开始顺序练习");
  await study.getByRole("button", { name: /题卡/ }).click();
  await study.locator(".tiles button").nth(21).click();
  const submitButton = study.getByRole("button", {
    name: "提交答案",
    exact: true,
  });
  await expect(study.locator(".kind-label")).toHaveText("多选题");
  await checkQuestionTop(study);
  await expect(submitButton).toBeDisabled();
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await study.setViewportSize({ width, height: 844 });
    const layout = await optionLayout(study);
    const option = study.locator(".option").first();
    await option.click();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    expect(await optionLayout(study)).toEqual(layout);
    await option.click();
    expect(await optionLayout(study)).toEqual(layout);
    const submit = await submitButton.boundingBox();
    const next = await study.locator(".actions .primary").boundingBox();
    expect(submit.x).toBeCloseTo(next.x, 0);
    expect(submit.width).toBe(next.width);
    expect(submit.y + submit.height).toBeLessThan(next.y);
    expect(
      await study.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await study.setViewportSize({ width: 390, height: 844 });
  await study.locator(".option").first().click();
  await expect(submitButton).toBeEnabled();
  await expect(study.locator(".pick-count")).toHaveText("已选 1 项");
  await press("下一题");
  await expect(study.locator("dialog[open]")).toContainText("尚未提交");
  await press("取消");
  await press("首页");
  await expect(study.locator(".metrics b").last()).toHaveText("0 题");
  await press("开始顺序练习");
  await press("下一题");
  await study
    .locator(".option")
    .nth(bank[1].a === "A" ? 1 : 0)
    .click();
  await press("首页");
  await expect(study.locator(".hero h1")).toContainText("原题 3");
  await expect(study.locator(".metrics b")).toHaveText([
    "1 / 960",
    "0%",
    "1 题",
    "1 题",
  ]);
  await press("错题");
  await expect(study.locator(".question")).toHaveCount(1);
  await expect(study.locator(".question h3")).toHaveText(bank[1].t);
  await press("漏刷");
  await expect(study.locator(".question h3")).toHaveText(bank[0].t);
  await press("练习本题");
  await study.locator(".option").nth(2).click();
  await press("首页");
  await expect(study.locator(".metrics b")).toHaveText([
    "2 / 960",
    "50%",
    "1 题",
    "0 题",
  ]);
  await study.locator(".tile").filter({ hasText: "每日练习" }).click();
  await press("开始练习 · 30 题");
  await expect(study.locator(".tiles button")).toHaveCount(30);
  await press("首页");
  await expect(study.locator(".hero h1")).toContainText("原题 3");
  await study.getByText("更多练习与挑战").click();
  await press("强化考试");
  await press("开始考试 · 25 题");
  await expect(study.locator(".tiles button")).toHaveCount(25);
  await press("交卷");
  await study.locator("dialog[open] .accept").click();
  await expect(study.getByText(/本次未答 25 题/)).toBeVisible();
  await expect(study.getByText(/补刷未答 · 2[34]/)).toBeVisible();
  await press("我的");
  await study.getByText("检查学习进度").click();
  await expect(study.getByText(/查看重复题目 · 39 组/)).toBeVisible();
  await press("重新计算进度");
  await study.getByText("完全相同的题目共享进度").click();
  await study.reload();
  await press("我的");
  await expect(study.getByLabel("完全相同的题目共享进度")).not.toBeChecked();
  await study.getByLabel("完全相同的题目共享进度").check();
  await press("云端同步与备份");
  const legacyAll = {
    schema: "maogai-2023/1",
    stars: {},
    sessions: [
      {
        id: "old",
        rev: "rev",
        name: "顺序练习",
        start: 1,
        time: 3,
        seconds: 900,
        pos: 959,
        parents: [],
        items: bank.map((q) => ({
          id: q.id,
          order: Object.keys(q.o).join(""),
          pick: q.a,
          at: 2,
          event: q.id,
        })),
      },
    ],
  };
  await study.locator("input[type=file]").setInputFiles({
    name: "progress.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(legacyAll)),
  });
  await study.locator("dialog[open] .accept").click();
  await expect(study.getByText("导入成功", { exact: true })).toBeVisible();
  await press("首页");
  await press("下一轮 · 乱序");
  await study.locator("dialog[open] .accept").click();
  await expect(study.locator(".stem")).toBeVisible();
  await press("首页");
  await expect(study.locator(".round-info")).toContainText("第 2 轮");
  await expect(study.locator(".metrics b").first()).toHaveText("0 / 960");
  await press("我的");
  await expect(study.locator("main")).toContainText("累计已刷 960 / 960");
  await study.close();
  const sample = bank.find((q) => q.id === "1-45");
  for (const picks of ["AB", "ABCD", "ABD", "ABC", "preview"]) {
    const test = await browser.newPage({
      viewport: { width: 375, height: 760 },
      colorScheme: picks === "ABD" ? "dark" : "light",
    });
    test.setDefaultTimeout(3500);
    const tap = (name) =>
      test.getByRole("button", { name, exact: true }).first().click();
    await test.goto("http://127.0.0.1:4188/MaoGai-QUIZ/");
    await tap("跳过");
    await tap("我的");
    await test.getByLabel("打乱选项", { exact: true }).check();
    await tap("题库");
    await test.getByPlaceholder(/搜索题干/).fill(sample.id);
    await tap("练习本题");
    const options = test.locator(".option");
    const order = (await options.locator("span").allTextContents()).map(
      (text) => Object.keys(sample.o).find((k) => sample.o[k] === text),
    );
    const letters = (keys) =>
      order.map((key, i) => (keys.includes(key) ? "ABCD"[i] : "")).join("");
    const layout = await optionLayout(test);
    for (const key of picks === "preview" ? "D" : picks)
      await options.nth(order.indexOf(key)).click();
    await expect(test.locator(".option:is(.correct,.missed,.bad)")).toHaveCount(
      0,
    );
    await tap(picks === "preview" ? "查看答案" : "提交答案");
    const box = test.locator(".exercise .box");
    await expect(box).toContainText("正确答案 " + letters("ABC"));
    expect(await optionLayout(test)).toEqual(layout);
    const missed = picks === "AB" || picks === "ABD";
    const wrong = picks.includes("D");
    await expect(test.locator(".option.correct")).toHaveCount(missed ? 2 : 3);
    await expect(test.locator(".option.missed")).toHaveCount(Number(missed));
    await expect(test.locator(".option.bad")).toHaveCount(Number(wrong));
    if (missed) {
      await expect(box).toContainText("漏选 " + letters("C"));
      await expect(test.locator(".option.missed")).toHaveCSS(
        "border-top-style",
        "dashed",
      );
    }
    if (wrong) await expect(box).toContainText("错选 " + letters("D"));
    if (missed || wrong)
      await expect(box).toContainText("你的答案 " + letters(picks));
    await expect(box).toContainText(
      wrong
        ? "回答错误"
        : missed
          ? "回答不完整"
          : picks === "preview"
            ? "未作答"
            : "回答正确",
    );
    await test.close();
  }
  const exam = await browser.newPage({
    viewport: { width: 1200, height: 880 },
  });
  exam.setDefaultTimeout(4000);
  const examClick = (name) =>
    exam.getByRole("button", { name, exact: true }).first().click();
  await exam.goto("http://127.0.0.1:4188/MaoGai-QUIZ/");
  await examClick("跳过");
  await exam.locator(".tile").nth(3).click();
  await examClick("开始考试 · 25 题");
  const multiTile = exam.locator(".tiles button").nth(20);
  await multiTile.click();
  await expect(exam.locator(".kind-label")).toHaveText("多选题");
  await exam.locator(".option").first().click();
  await expect(
    exam.locator(".option:is(.correct,.missed,.bad), .exercise .box"),
  ).toHaveCount(0);
  await examClick("交卷");
  await exam.locator("dialog[open] .accept").click();
  await examClick("完整回顾");
  await multiTile.click();
  await expect(exam.locator(".exercise .box")).toContainText("漏选");
  await expect(exam.locator(".option.missed").first()).toBeVisible();
  await exam.close();
  expect(errors).toHaveLength(0);
  console.log("Browser checks passed", tmpdir());
} finally {
  await browser?.close();
  await server.close();
}
