import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
let revision = 1;
const server = createServer(async (req, res) => {
  const path =
    new URL(req.url, "http://localhost").pathname.replace(
      /^\/MaoGai-QUIZ\//,
      "",
    ) || "index.html";
  if (!/^[a-zA-Z0-9._/-]+$/.test(path) || path.includes(".."))
    return res.writeHead(404).end();
  try {
    let body = await readFile(new URL("../dist/" + path, import.meta.url));
    if (path === "sw.js")
      body = body.toString() + "\n// test release " + revision;
    res.setHeader(
      "Content-Type",
      {
        js: "text/javascript",
        css: "text/css",
        html: "text/html",
        svg: "image/svg+xml",
      }[path.split(".").pop()] || "application/json",
    );
    res.setHeader("Cache-Control", "no-store");
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({ channel: process.env.BROWSER || "msedge" });
  const p = await browser.newPage();
  p.setDefaultTimeout(6500);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:" + server.address().port + "/MaoGai-QUIZ/");
  await click("跳过");
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.reload();
  await click("开始顺序练习");
  await p.locator(".option").first().click();
  revision++;
  await p.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await p.waitForFunction(
    async () => !!(await navigator.serviceWorker.ready).waiting,
  );
  await expect(p.locator(".upgrade")).toHaveCount(0);
  await click("首页");
  await click("稍后更新");
  await click("我的");
  await click("检查更新");
  await Promise.all([p.waitForEvent("domcontentloaded"), click("立即更新")]);
  await expect(p.locator(".metrics b").first()).toHaveText("1 / 960");
  await expect(p.locator(".upgrade")).toHaveCount(0);
  await p.context().setOffline(true);
  await p.reload();
  await expect(p.locator(".metrics b").first()).toHaveText("1 / 960");
  console.log("Upgrade, deferral and offline progress passed");
} finally {
  await browser?.close();
  server.close();
}
