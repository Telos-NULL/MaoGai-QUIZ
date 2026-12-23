import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { bank, empty, uid, serializeProgress } from "../src/core.js";
import { schema } from "../src/sync/chunks.js";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4196, strictPort: true },
});
const browser = await chromium.launch({
  channel: process.env.BROWSER || "msedge",
});
try {
  for (const provider of ["github", "gitee"]) {
    const files = new Map(),
      paths = [],
      errors = [];
    let drop = provider === "gitee",
      recovered = false;
    let version = 0,
      conflict = false,
      conflicts = 0;
    const put = (path, text) =>
      files.set(path, {
        type: "file",
        sha: (++version).toString(16).padStart(40, "0"),
        content: Buffer.from(text).toString("base64"),
      });
    const d = empty();
    const t = Date.now() - 1000;
    for (let i = 0; i < 10; i++) {
      d.sessions.push({
        id: uid(),
        rev: uid(),
        parents: [],
        time: t,
        start: t,
        name: "章节练习",
        seconds: 10,
        pos: 0,
        items: bank.slice(0, 960).map((q) => ({
          event: uid(),
          order: Object.keys(q.o).join(""),
          id: q.id,
          pick: q.a,
          at: t,
        })),
      });
    }
    put("progress.json", serializeProgress(d));
    const original = files.get("progress.json").content.length;
    const endpoint =
      provider === "gitee"
        ? "https://gitee.com/api/v5/**"
        : "https://api.github.com/**";
    async function device() {
      const p = await browser.newPage({ serviceWorkers: "block" });
      p.setDefaultTimeout(12000);
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route(endpoint, async (route) => {
        const r = route.request(),
          url = new URL(r.url()),
          path = url.pathname.split("/contents/")[1];
        const send = (json, status = 200) => route.fulfill({ json, status });
        if (url.pathname.includes("/branches/"))
          return send({
            commit: { sha: version.toString(16).padStart(40, "0") },
          });
        if (url.pathname.endsWith("/branches")) return send([{ name: "main" }]);
        if (url.pathname.endsWith("/contents"))
          return send(
            [...files]
              .filter(([k]) => !k.includes("/"))
              .map(([name, x]) => ({ name, sha: x.sha, type: "file" })),
          );
        if (!path)
          return send({ id: 333, private: true, default_branch: "main" });
        if (
          provider === "gitee" &&
          path.startsWith("maogai/data/") &&
          r.method() === "GET"
        ) {
          if (drop) {
            drop = false;
            return route.abort("failed");
          }
          recovered = true;
        }
        const old = files.get(path);
        paths.push([r.method(), path]);
        if (r.method() === "GET") return old ? send(old) : send({}, 404);
        const body = r.postDataJSON();
        if (path === "progress.json" && conflict) {
          conflict = false;
          conflicts++;
          return send({}, 409);
        }
        if (body.sha !== old?.sha) return send({}, 422);
        if (r.method() !== (provider === "gitee" && !old ? "POST" : "PUT"))
          errors.push("method");
        put(path, Buffer.from(body.content, "base64"));
        return send({ content: { sha: files.get(path).sha } });
      });
      await p.goto("http://127.0.0.1:4196/MaoGai-QUIZ/");
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).first().click();
      await click("跳过");
      await click("同步配置");
      await p
        .locator(".providers button")
        .filter({ hasText: provider === "github" ? "GitHub" : "Gitee" })
        .click();
      await p.getByPlaceholder(/用户名\/MaoGai-Data/).fill("user/data");
      await p
        .locator("input[type=password]")
        .first()
        .fill(provider === "github" ? "github_pat_test" : "test-token");
      await click("测试连接");
      await expect(p.getByRole("status")).toContainText("校验通过", {
        timeout: 65000,
      });
      await p.locator('input[value="device"]').check();
      await click("绑定并保存");
      await expect(p.getByRole("status")).toContainText(
        /升级增量进度完成|拉取完成|已同步，无需更新/,
        { timeout: 90000 },
      );
      const sync = async () => {
        await p.locator(".sync-settings .full").click();
        await expect(p.locator(".sync-settings .full")).toBeEnabled({
          timeout: 65000,
        });
        await expect(p.getByRole("status")).not.toContainText(/失败|拒绝|错误/);
      };
      const star = async (n) => {
        await click("题库");
        await p.locator(".question").nth(n).locator("button.end").click();
        await click("同步配置");
      };
      return { p, sync, star };
    }
    const a = await device();
    if (provider === "gitee") expect(recovered).toBeTruthy();
    const index = () =>
      JSON.parse(Buffer.from(files.get("progress.json").content, "base64"));
    expect(index().schema).toBe(schema);
    const board = () =>
      Buffer.from(files.get("README.md").content, "base64").toString();
    expect(board()).toContain(
      "当前索引引用 " + index().parts.length + " 个分片",
    );
    expect(board()).toContain("版本 " + index().version + " ·");
    expect(board()).toContain("maogai/data/");
    const b = await device();
    await a.sync();
    paths.length = 0;
    await a.sync();
    expect(paths).toEqual([]);
    await a.star(0);
    await b.star(1);
    paths.length = 0;
    conflict = true;
    await a.sync();
    expect(conflicts).toBe(1);
    expect(
      paths.filter(([m, k]) => m !== "GET" && k.startsWith("maogai/")).length,
    ).toBe(1);
    paths.length = 0;
    await b.sync();
    const fetched = paths.filter(
      ([m, k]) => m === "GET" && k.startsWith("maogai/"),
    );
    expect(fetched).toHaveLength(1);
    expect(board()).toContain("maogai/favorites/");
    expect(board()).toContain("版本 " + index().version + " ·");
    const fav = index().parts.find((x) => x.kind === "favorites");
    expect(
      Object.keys(
        JSON.parse(
          Buffer.from(
            files.get("maogai/favorites/" + fav.hash + ".json").content,
            "base64",
          ),
        ),
      ),
    ).toHaveLength(2);
    console.log(
      provider,
      original,
      "base64 bytes; index",
      files.get("progress.json").content.length,
      "parts",
      index().parts.length,
      "idle file requests 0, delta reads",
      fetched.length,
    );
    // Independent verification must detect a missing remote shard even after a warm cache hit.
    const victim = "maogai/favorites/" + fav.hash + ".json";
    const previous = files.get(victim);
    files.delete(victim);
    await b.p.locator(".transfer summary").click();
    await b.p.getByRole("button", { name: "校验远端数据" }).click();
    await expect(b.p.getByRole("status")).toContainText("校验失败", {
      timeout: 65000,
    });
    files.set(victim, previous);
    await b.p.getByRole("button", { name: "重建本地缓存" }).click();
    await expect(b.p.getByRole("status")).toContainText("已重建进度缓存", {
      timeout: 65000,
    });
    expect(errors).toEqual([]);
    await a.p.close();
    await b.p.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
