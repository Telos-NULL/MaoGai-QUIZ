import { validate } from "../core.js";
export const names = { github: "GitHub", gitee: "Gitee" };
export function detect(input) {
  return input
    .trim()
    .match(/^https:\/\/(github|gitee)\.com\//i)?.[1]
    .toLowerCase();
}
export function client(platform, input, token, branch = "") {
  const gitee = platform === "gitee";
  if (
    !Object.hasOwn(names, platform) ||
    (detect(input) && detect(input) !== platform)
  )
    throw Error("仓库地址与平台不符");
  const repo = input
    .trim()
    .replace(/^https:\/\/(github|gitee)\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/i, "");
  if (
    !/^[\w-]+\/[\w.-]+$/.test(repo) ||
    /\/\.+$/.test(repo) ||
    /^zzzccchhh\/maogai-quiz$/i.test(repo) ||
    !token.trim()
  )
    throw Error("请填写独立的私有仓库和对应平台的令牌");
  if (gitee && /^(gh[pousr]_|github_pat_)/.test(token.trim()))
    throw Error("请使用 Gitee 私人令牌");
  if (!gitee && /^(gh[pousr]_|[0-9a-f]{40}$)/i.test(token.trim()))
    throw Error("请使用 GitHub 细粒度令牌，仅授权数据仓库");
  if (!gitee && !/^github_pat_[a-zA-Z0-9_]+$/.test(token.trim()))
    throw Error("请输入 GitHub 细粒度令牌");
  if (branch.trim() === "." || branch.trim() === "..") throw Error("无效分支");
  if (/[\r\n]/.test(token.trim())) throw Error("令牌格式错误");
  const base =
    (gitee ? "https://gitee.com/api/v5" : "https://api.github.com") +
    "/repos/" +
    repo;
  const path = "/contents/progress.json";
  async function request(suffix = "", method = "GET", body, raw = false) {
    const res = await fetch(base + suffix, {
      method,
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
      headers: {
        Authorization: "Bearer " + token.trim(),
        Accept: raw
          ? "application/vnd.github.raw+json"
          : gitee
            ? "application/json"
            : "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok)
      throw Object.assign(
        Error(
          {
            401: "令牌无效或已过期",
            403: "权限不足或访问频率受限",
            404: "仓库、分支或版本不存在，请检查授权",
            409: "远程版本已变化，请重新同步",
            422: "文件版本或分支有变，请重新检查",
            429: "请求频繁，请稍后重试",
          }[res.status] || names[platform] + " 请求失败 " + res.status,
        ),
        { status: res.status },
      );
    return res.json();
  }
  async function check() {
    const info = await request();
    if (info.private !== true)
      throw Error("请使用私有数据仓库，避免公开学习记录");
    branch =
      branch.trim() || info.default_branch || (gitee ? "master" : "main");
    if (info.size !== 0 || branch !== info.default_branch)
      await request("/branches/" + encodeURIComponent(branch));
    if (!/^[1-9]\d*$/.test(String(info.id)))
      throw Error("无法核对仓库 ID，已停止同步");
    return { repo, branch, repositoryId: String(info.id) };
  }
  async function read(ref = branch) {
    let f;
    try {
      f = await request(path + "?ref=" + encodeURIComponent(ref));
    } catch (e) {
      if (e.status === 404 && ref === branch) return null;
      throw e;
    }
    if (!f.sha || typeof f.sha !== "string") throw Error("远端文件缺少版本号");
    if (!/^[a-z0-9_-]+$/i.test(f.sha)) throw Error("远端文件版本无效");
    let content = f.content;
    if (!content && gitee)
      content = (await request("/git/blobs/" + encodeURIComponent(f.sha)))
        .content;
    const data = content
      ? JSON.parse(
          new TextDecoder().decode(
            Uint8Array.from(atob(content), (c) => c.charCodeAt(0)),
          ),
        )
      : await request(
          "/git/blobs/" + encodeURIComponent(f.sha),
          "GET",
          undefined,
          true,
        );
    return { sha: f.sha, data: validate(data) };
  }
  async function write(data, sha) {
    const bytes = new TextEncoder().encode(JSON.stringify(validate(data)));
    let str = "";
    for (let i = 0; i < bytes.length; i += 8192)
      str += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const result = await request(path, gitee && !sha ? "POST" : "PUT", {
      branch,
      content: btoa(str),
      sha,
      message: "更新毛概学习进度",
    });
    if (!result.content?.sha) throw Error("未收到文件版本号，请重新检查远端");
    return result.content.sha;
  }
  async function history() {
    const entries = await request(
      "/commits?path=progress.json&per_page=30&sha=" +
        encodeURIComponent(branch),
    );
    return entries.map((v) => ({
      sha: v.sha,
      date: v.commit?.author?.date || v.commit?.committer?.date,
    }));
  }
  return { check, read, write, history };
}
