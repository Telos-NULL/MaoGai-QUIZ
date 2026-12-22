import { seal } from "../src/vault.js";
import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { tmpdir } from "node:os";
import { join } from "node:path";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4188, strictPort: true },
});
let browser;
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
  await p.locator(".option").nth(2).click();
  await see("回答正确");
  await p.getByRole("button", { name: /题卡/ }).click();
  await expect(p.locator("aside")).toBeVisible();
  await p.goBack();
  await expect(p.locator("aside")).toBeHidden();
  await click("下一题");
  await p.reload();
  await click("继续练习");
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
  let file = null,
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
    if (r.method() === "PUT") {
      file = { sha: "abc", content: r.postDataJSON().content };
      return route.fulfill({ json: { content: file } });
    }
    if (r.url().includes("/contents/"))
      return route.fulfill({ status: file ? 200 : 404, json: file || {} });
    return route.fulfill({
      json: { id: githubId, private: true, default_branch: "main", size: 0 },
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
      json: { id: 456, private: true, default_branch: "master", size: 1 },
    });
  });
  await p.locator(".providers button").filter({ hasText: "Gitee" }).click();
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
  await p.locator(".syncbar .primary").click();
  await expect(p.locator(".syncbar .primary")).toBeEnabled();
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
  await expect.poll(() => methods.length).toBe(3);
  await expect(p.locator('header button[aria-label="智能同步"]')).toBeEnabled();
  expect(methods).toEqual(["POST", "PUT", "PUT"]);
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
  await click("同步设置");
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
  await click("解锁同步");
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
  await click("同步设置");
  await p.locator(".providers button").filter({ hasText: "GitHub" }).click();
  await expect(p.getByPlaceholder(/用户名\/MaoGai-Data/)).toHaveValue("");
  expect((await stored()).keys).toEqual([false]);
  await click("首页");
  await click("继续练习");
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
  await click("解锁同步");
  await see("首次解锁后将迁移旧版凭据");
  expect((await stored()).json).not.toMatch(
    /user\/data|user\/progress|github_pat_mock/,
  );
  await p.getByPlaceholder("输入原本的本地密码").fill("old-password");
  await click("解锁并检查");
  await expect(p.locator(".sync-settings .full")).toBeEnabled();
  expect((await stored()).json).toContain("test-log");
  await p.reload();
  await click("解锁同步");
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
  expect(errors).toHaveLength(0);
  console.log("Browser checks passed", tmpdir());
} finally {
  await browser?.close();
  await server.close();
}
