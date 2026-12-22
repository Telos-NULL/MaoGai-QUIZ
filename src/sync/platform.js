import { validate } from "../core.js";
export const names = { github: "GitHub", gitee: "Gitee" };
export function detect(input) {
  return input
    .trim()
    .match(/^https:\/\/(github|gitee)\.com\//i)?.[1]
    .toLowerCase();
}
export function repoPath(platform, input) {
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
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || /\/\.+$/.test(repo))
    throw Error(
      "请粘贴仓库首页的完整 HTTPS 地址，不要包含分支、文件路径或令牌",
    );
  if (/^zzzccchhh\/maogai-quiz$/i.test(repo))
    throw Error("请使用独立的私有数据仓库，不能绑定网页源码仓库");
  return repo;
}
export function repoUrl(platform, input) {
  return input
    ? "https://" + platform + ".com/" + repoPath(platform, input)
    : "";
}
export function client(platform, input, token, branch = "") {
  const gitee = platform === "gitee";
  const repo = repoPath(platform, input);
  if (!token.trim()) throw Error("请填写对应平台的访问令牌");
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
  function emptyRepository() {
    return Error(
      "仓库还没有分支。请在仓库首页创建 README.md 并提交一次，再点击「测试连接」。",
    );
  }
  async function listBranches() {
    const seen = new Set();
    for (let page = 1; ; page++) {
      let items;
      try {
        items = await request("/branches?per_page=100&page=" + page);
      } catch (e) {
        if (e.status === 409 && page === 1) throw emptyRepository();
        if (e.status === 404)
          e.message = "无法读取分支列表，请检查令牌的仓库内容读取权限";
        throw e;
      }
      if (!Array.isArray(items) || items.some((item) => !item?.name))
        throw Error("无法识别分支列表，请重试");
      const before = seen.size;
      for (const item of items) seen.add(item.name);
      if (items.length < 100) break;
      if (seen.size === before) throw Error("分支列表分页异常，请重试");
    }
    if (!seen.size) throw emptyRepository();
    return [...seen];
  }
  async function check(discover = false) {
    let info;
    try {
      info = await request();
    } catch (e) {
      if (e.status === 404)
        e.message = "找不到仓库或令牌无权访问，请核对仓库地址及授权范围";
      throw e;
    }
    if (info.private !== true)
      throw Error("请使用私有数据仓库，避免公开学习记录");
    if (!/^[1-9]\d*$/.test(String(info.id)))
      throw Error("无法核对仓库 ID，已停止同步");
    const result = { repo, repositoryId: String(info.id) };
    const preferred = info.default_branch;
    branch = branch.trim() || preferred || "";
    // Only enumerate all branches during discovery, not on each scheduled sync.
    if (!discover && branch) {
      try {
        await request("/branches/" + encodeURIComponent(branch));
        return { ...result, branch };
      } catch (e) {
        if (![404, 409].includes(e.status)) throw e;
      }
    }
    const branches = await listBranches();
    const defaultBranch = branches.includes(preferred) ? preferred : "";
    if (discover) {
      const selected = branches.includes(branch) ? branch : defaultBranch;
      return { ...result, branch: selected, branches, defaultBranch };
    }
    if (!branches.includes(branch))
      throw Error("所选分支不存在或已删除，请重新测试连接并选择分支");
    return { ...result, branch };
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
