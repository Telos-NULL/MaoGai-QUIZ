import { temporary } from "./transport.js";
import { ask } from "../navigation";
import { computed, ref, nextTick, watch } from "vue";
import {
  readCredential,
  saveCredential,
  prefs,
  plain,
  data,
  replace,
  clearSuccess,
  notify,
  date,
} from "../store.js";
import { client, names } from "./platform.js";
import { renderBoard } from "./board.js";
import {
  fingerprint,
  plan,
  summary,
  retryDelay,
  fileDefaults,
} from "./plan.js";
import { empty, checkpoint, serializeProgress } from "../core.js";
import { cacheFor, incremental, metrics, bytes, threshold } from "./chunks.js";
export const transfer = ref(null);

export const platform = computed(() => prefs.value.activeProvider);
export const config = computed(() => prefs.value.providers[platform.value]);
export const label = computed(() => names[platform.value]);
export const busy = ref(false),
  status = ref(""),
  remote = ref(),
  versions = ref([]),
  paused = ref(false),
  next = ref(0),
  online = ref(navigator.onLine);
const secret = ref("");
export const unlocked = computed(() => !!secret.value);
export const bound = computed(() => !!(config.value.mode || config.value.repo));
export const state = computed(() =>
  !bound.value
    ? "未绑定"
    : busy.value
      ? "同步中…"
      : !unlocked.value
        ? "待解锁"
        : !online.value
          ? "离线模式"
          : paused.value
            ? "需要处理"
            : config.value.uncertain
              ? "写入待确认"
              : attempt.value
                ? "等待重试"
                : config.value.dirty
                  ? "待同步"
                  : remote.value?.sha !== config.value.sha && remote.value
                    ? "远程有更新"
                    : config.value.last
                      ? "已同步"
                      : "待检查",
);
const attempt = ref(0);
let timer, pending, currentTask, clock;
export const phase = ref(""),
  elapsed = ref(0),
  retrySeconds = ref(0);
export const retrying = computed(
  () => !!attempt.value && !!next.value && !busy.value,
);
function refreshClock() {
  clearInterval(clock);
  const update = () => {
    elapsed.value = currentTask
      ? Math.floor((Date.now() - currentTask.started) / 1000)
      : 0;
    retrySeconds.value = Math.max(
      0,
      Math.ceil((next.value - Date.now()) / 1000),
    );
  };
  update();
  if (currentTask || retrying.value) clock = setInterval(update, 1000);
}
export function cancelSync(switching = false) {
  const job = currentTask;
  if (!job && !retrying.value) return;
  currentTask = null;
  job?.controller.abort();
  stop();
  pending = null;
  attempt.value = 0;
  busy.value = false;
  const uncertain = job?.writing;
  if (uncertain) config.value.uncertain = true;
  const text = uncertain
    ? "已停止同步，远端写入结果待确认，下次同步会重新读取"
    : job
      ? "已停止本次同步"
      : "已取消本轮重试";
  status.value = text;
  if (config.value.repo) log(text);
  if (uncertain || !switching) notify(text);
  if (!switching) schedule();
  refreshClock();
}

function stop() {
  clearTimeout(timer);
  next.value = 0;
  refreshClock();
}
function schedule(delay) {
  stop();
  const b = config.value;
  if (
    busy.value ||
    !b.repo ||
    !b.auto ||
    !online.value ||
    !secret.value ||
    paused.value
  )
    return;
  const ms =
    delay ??
    Math.max(1, Math.min(1440, Math.floor(Number(b.minutes) || 5))) * 60000;
  next.value = Date.now() + ms;
  timer = setTimeout(() => trigger("定时"), ms);
  refreshClock();
}
export function lock() {
  stop();
  pending = null;
  attempt.value = 0;
  paused.value = false;
  secret.value = "";
  status.value = "";
  remote.value = undefined;
  transfer.value = null;
  versions.value = [];
}
function infoOf(b) {
  return { repo: b.repo, branch: b.branch, repositoryId: b.repositoryId };
}
export function forgetRuntime() {
  lock();
  const b = config.value;
  Object.assign(b, {
    repo: "",
    branch: "",
    repositoryId: null,
    visibility: null,
  });
  if (b.mode === "session") b.mode = "";
}
export async function changeMode(mode, password) {
  if (!secret.value || busy.value) throw Error("请先解锁并等待同步完成");
  const b = config.value;
  await saveCredential(
    platform.value,
    { ...infoOf(b), token: secret.value },
    mode,
    password,
  );
  b.mode = mode;
}
export async function restoreCredential(password = "") {
  if (busy.value) return;
  const b = config.value;
  if (!b.mode || b.mode === "session") return;
  const saved = await readCredential(platform.value, password);
  if (b !== config.value) return;
  const { repo, branch, repositoryId, token } = saved;
  Object.assign(b, { repo, branch, repositoryId });
  if (!token) return;
  if (b.mode === "legacy") {
    const ok = await run("绑定", {
      form: { repo, branch, token, mode: "password", password },
    });
    if (b !== config.value) return;
    if (!ok && b.mode === "legacy" && !status.value.includes("令牌无效")) {
      b.repo = b.branch = "";
      throw Error(status.value || "请联网后再次解锁旧版凭据");
    }
    return;
  }
  secret.value = token;
  paused.value = false;
  status.value = "已解锁 " + label.value;
  schedule();
  if (b.start) trigger("解锁后");
}
export function trigger(reason) {
  const b = config.value;
  if (!b.auto || !secret.value || !online.value || paused.value) return;
  if (busy.value) {
    if (reason === "练习结束" || reason === "考试交卷") pending = reason;
    return;
  }
  if (
    ["回到前台", "进入后台"].includes(reason) &&
    Date.now() - b.checked < 12000 &&
    !b.dirty
  )
    return;
  run("智能", { reason });
}
export function startScheduler() {
  const network = () => {
    online.value = navigator.onLine;
    schedule();
    if (online.value && config.value.online) trigger("恢复网络");
  };
  const visible = () => {
    if (document.hidden) {
      if (config.value.dirty) trigger("进入后台");
    } else if (config.value.focus) trigger("回到前台");
  };
  window.addEventListener("online", network);
  window.addEventListener("offline", network);
  document.addEventListener("visibilitychange", visible);
  const unwatch = watch(
    () => [config.value.auto, config.value.minutes],
    () => {
      if (!config.value.auto) {
        attempt.value = 0;
        pending = null;
        if (currentTask?.reason) cancelSync();
      }
      schedule();
    },
  );
  return () => {
    stop();
    unwatch();
    window.removeEventListener("online", network);
    window.removeEventListener("offline", network);
    document.removeEventListener("visibilitychange", visible);
  };
}
function log(text) {
  const b = config.value;
  b.log = [
    date(Date.now()) + " · " + label.value + " · " + text,
    ...b.log,
  ].slice(0, 50);
}
async function updateBoard(api, target, files, job, repo) {
  const old = await api.readBoard();
  job.signal.throwIfAborted();
  const board = renderBoard(target, files, prefs.value.shareDuplicates, {
    repo,
    remote: remote.value,
  });
  if (board === old?.text) return "";
  await api.writeBoard(board, old?.sha);
  return "已更新 README";
}
async function operation(
  mode,
  { reason, form, overwrite, refId, refreshFiles },
  job,
) {
  const { signal, report } = job;
  signal.throwIfAborted();
  const b = config.value;
  const api = client(
    platform.value,
    form?.repo ?? b.repo,
    form?.token ?? secret.value,
    form?.branch ?? b.branch,
    job,
  );
  const info = await api.check(mode === "测试");
  signal.throwIfAborted();
  if (
    b.repositoryId &&
    b.repositoryId !== info.repositoryId &&
    (!form || b.repo.toLowerCase() === info.repo.toLowerCase())
  )
    throw Error("仓库 ID 已变化。请先核实仓库归属，再解除旧绑定并重新绑定。");

  const sameRepo = b.repositoryId === info.repositoryId;
  const cache = await cacheFor(
    [platform.value, info.repositoryId, info.branch],
    b.files.cache !== false || mode === "重建缓存",
  );
  const verify = ["校验", "重建缓存", "测试", "恢复"].includes(mode);
  if (mode === "重建缓存") {
    if (!cache) throw Error("浏览器缓存不可用");
    await cache.prune(new Set());
  }
  if (!verify && !job.retry && !b.uncertain) api.useCache(cache);
  const chunks = incremental(api, cache, job, job.stats, verify);

  if (sameRepo) {
    b.visibility = info.visibility;
    if (info.visibility === "私有") {
      b.publicApproved = false;
      b.files.publicBoard = false;
    }
  }
  const isPublic = info.visibility === "公共";
  if (mode !== "测试" && isPublic && (!sameRepo || !b.publicApproved)) {
    if (reason)
      throw Error("仓库已公开，自动同步暂停。请手动同步确认是否公开学习记录。");
    if (
      !(await ask(
        "这是公共仓库。任何人都可以查看 progress.json 和分片中的答题历史、考试成绩和学习进度。访问令牌不会写入该文件。是否继续？",
        mode === "绑定" ? "继续绑定" : "允许公开同步",
        true,
      ))
    ) {
      signal.throwIfAborted();
      throw Error("未确认公开学习记录，已取消同步");
    }
    signal.throwIfAborted();
    if (sameRepo && mode !== "绑定") b.publicApproved = true;
  }
  if (mode === "测试") {
    status.value = info.defaultBranch
      ? "连接成功，默认分支为 " + info.defaultBranch
      : "连接成功，未识别到默认分支，请手动选择";
    status.value +=
      " · " + info.visibility + "仓库" + (isPublic ? "（学习记录将公开）" : "");
    if (form.branch && !info.branches.includes(form.branch))
      status.value += "。原分支不存在，请确认新选择";
    if (info.branch) {
      const progress = await chunks.read(info.branch);
      signal.throwIfAborted();
      status.value += progress
        ? "，进度文件校验通过"
        : b.sha && b.repo === info.repo && b.branch === info.branch
          ? "，原进度文件已消失，请检查仓库"
          : "，尚无进度文件，有学习数据时将自动创建";
    }
    return info;
  }
  if (mode === "历史") {
    const entries = await api.history();
    signal.throwIfAborted();
    versions.value = entries;
    status.value = versions.value.length
      ? "选择要恢复的版本"
      : "还没有历史版本";
    return;
  }
  const current = await chunks.read(refId);
  if (
    current?.index &&
    mode !== "恢复" &&
    b.v2 &&
    current.index.version < b.v2 &&
    sameRepo &&
    mode === "智能" &&
    b.sha !== current.sha
  )
    throw Error("远端索引版本回退，请先检查远端，再手动选择合并或恢复");
  if (current && !current.index && b.v2 && sameRepo && mode === "智能")
    throw Error("增量索引已被旧版文件替换，请先核对远端再手动合并");
  if (["校验", "重建缓存"].includes(mode)) {
    signal.throwIfAborted();
    status.value = current
      ? (mode === "校验" ? "远端校验通过" : "已重建进度缓存") +
        " · " +
        current.data.sessions.length +
        " 个任务"
      : "远端没有进度文件";
    return;
  }
  signal.throwIfAborted();
  if (mode === "恢复") {
    if (
      !current ||
      !(await ask(
        "恢复此版本到本地？将保留上次本地备份，原远端不变，并暂停自动同步。",
        "恢复",
        true,
      ))
    )
      return;
    await replace(current.data, false, signal);
    signal.throwIfAborted();
    b.auto = false;
    status.value = "本地已恢复，自动同步已关闭。可手动覆盖推送以发布此版本。";
    log("恢复历史版本");
    return;
  }
  const previous = remote.value;
  if (mode === "绑定") {
    const changed = b.repo !== info.repo || b.branch !== info.branch;
    if (
      changed &&
      b.repo &&
      !(await ask(
        "切换数据仓库会保留本地学习记录。请确认新仓库也属于本人。",
        "切换仓库",
        true,
      ))
    )
      return;
    if (!sameRepo) b.publicApproved = false;
    await saveCredential(
      platform.value,
      { ...info, token: form.token.trim() },
      form.mode,
      form.password,
      signal,
    );
    signal.throwIfAborted();
    Object.assign(b, info, { mode: form.mode, publicApproved: isPublic });
    if (changed) {
      Object.assign(b, {
        files: fileDefaults(),
        v2: 0,
        last: 0,
        checked: 0,
        sha: "",
        log: [],
        uncertain: false,
      });
      versions.value = [];
    }
    secret.value = form.token.trim();
    paused.value = false;
    attempt.value = 0;
  }
  remote.value = current;
  b.checked = Date.now();
  if (mode === "绑定" || mode === "检查") {
    const diff =
      fingerprint(data.value) !== fingerprint(current?.data || empty());
    b.dirty = diff;
    status.value = !current
      ? b.sha
        ? "远程文件消失，请检查后手动处理"
        : "尚无进度，首次同步将创建 progress.json"
      : diff
        ? "进度不同，可智能同步"
        : "本地与远端一致";
    if (mode === "绑定" && b.auto && b.start) pending = "解锁后";
    return true;
  }
  const smart = mode === "智能";
  if (!smart) {
    if (previous === undefined || previous?.sha !== current?.sha) {
      status.value = "已刷新远端信息，请核对记录数量后再次操作";
      return;
    }
    if (!current && mode === "拉取") throw Error("远端尚无进度");
    if (
      !(await ask(
        mode +
          "进度？" +
          (overwrite
            ? mode === "推送"
              ? "将以本地覆盖云端。"
              : "将以云端覆盖本地。"
            : "合并双方记录。"),
        mode,
        overwrite,
      ))
    )
      return;
  }
  signal.throwIfAborted();
  report("合并学习记录");
  checkpoint();
  const local = plain(data.value);
  const cloud = current?.data || empty();
  const result = plan(local, current, smart ? b.sha : "");
  const files = { ...b.files };
  const large =
    !current?.index &&
    files.storage !== "single" &&
    (files.storage === "v2" ||
      bytes(serializeProgress(result.next)) >= threshold);
  const useV2 = !!current?.index || large;
  const migrate = !!(useV2 && current && !current.index);
  const formatOnly = !!(
    smart &&
    !result.upload &&
    current &&
    current.compact !== files.compact &&
    ((!current.index && !files.compact) || refreshFiles)
  );
  const upload = smart
    ? result.upload ||
      migrate ||
      formatOnly ||
      (!current && refreshFiles === true)
    : mode === "推送" &&
      (!current ||
        overwrite ||
        result.upload ||
        migrate ||
        current.compact !== files.compact);
  const download = smart
    ? result.download
    : mode === "拉取" || (!overwrite && result.download);
  const target =
    formatOnly || (smart && migrate && !result.upload)
      ? current.data
      : overwrite
        ? upload
          ? local
          : cloud
        : result.next;
  let sha = current?.sha || "";
  // Persist the validated union even if a subsequent push is refused or offline.
  if (smart && download) {
    report("合并个人仓库已有进度");
    await replace(target, true, signal);
    signal.throwIfAborted();
  }
  if (upload) {
    const published = useV2
      ? await chunks.write(target, current, files)
      : {
          sha: await api.write(target, current?.sha, files.compact, formatOnly),
          data: target,
          compact: files.compact,
        };
    sha = published.sha;
    signal.throwIfAborted();
    job.writing = false;
    remote.value = published;
  }
  if (!smart && download) {
    report("保存本地进度");
    await replace(target, !overwrite, signal);
  }
  await nextTick();
  signal.throwIfAborted();
  b.uncertain = false;
  b.sha = sha;
  b.v2 = remote.value?.index?.version || 0;
  b.last = b.checked = Date.now();
  b.dirty = fingerprint(data.value) !== fingerprint(upload ? target : cloud);
  const action = migrate
    ? "升级增量进度"
    : formatOnly
      ? "文件排版更新"
      : smart
        ? upload && !result.upload
          ? "创建进度文件"
          : result.action
        : mode;
  status.value =
    action === "已同步"
      ? "已同步，无需更新"
      : action + "完成" + (b.dirty ? "，本地仍有待同步进度" : "");
  if (upload || download) {
    const details = [reason || "手动", action];
    if (upload) details.push("上传 " + summary(cloud, target));
    if (download) details.push("下载 " + summary(local, target));
    log(details.join(" · "));
  }
  let boardNote = "";
  if (mode !== "拉取" && files.enabled && (!isPublic || files.publicBoard)) {
    try {
      boardNote = await updateBoard(
        api,
        upload ? target : cloud,
        files,
        job,
        info.repo,
      );
      signal.throwIfAborted();
    } catch (e) {
      signal.throwIfAborted();
      boardNote =
        "进度已同步，README 更新失败 · " +
        (e instanceof TypeError ? "请检查网络" : e.message);
    } finally {
      job.writing = false;
    }
    if (boardNote) {
      log(boardNote);
      status.value += " · " + boardNote;
    }
  }
  if (!reason)
    notify(
      status.value,
      !b.dirty && (!boardNote || boardNote === "已更新 README"),
    );
  else if (boardNote && boardNote !== "已更新 README") notify(boardNote);
  else if (download) notify("已合并其他设备的学习进度", !b.dirty);
}
export async function run(mode = "智能", options = {}) {
  if (busy.value) return;
  clearSuccess();
  const controller = new AbortController();
  const job = {
    controller,
    stats: metrics(),
    transport: config.value.transport,
    signal: controller.signal,
    reason: options.reason,
    started: Date.now(),
    writing: false,
    report(step, method = "") {
      controller.signal.throwIfAborted();
      phase.value =
        (job.progress
          ? "已核对 " + job.progress.done + "/" + job.progress.total + " · "
          : "") +
        step +
        (method ? " · " + method : "");
      job.writing = method === "PUT" || method === "POST";
    },
  };
  currentTask = job;
  job.report("等待同步任务");
  busy.value = true;
  stop();
  const { reason } = options;
  let delay;
  try {
    const execute = async () => {
      for (let retry = 0; ; retry++) {
        try {
          job.retry = retry;
          return await operation(mode, options, job);
        } catch (e) {
          if (
            mode !== "智能" ||
            e.requestStep?.includes("GET") ||
            ![409, 422].includes(e.status) ||
            retry >= 2
          )
            throw e;
          job.signal.throwIfAborted();
          job.report("远端有新提交，重新合并");
        }
      }
    };
    const result = navigator.locks
      ? await navigator.locks.request(
          "maogai-sync:" + platform.value,
          { signal: job.signal },
          execute,
        )
      : await execute();
    if (currentTask !== job) return;
    if (["智能", "推送", "拉取"].includes(mode)) {
      paused.value = false;
      attempt.value = 0;
    }
    return result;
  } catch (e) {
    if (currentTask !== job) return;
    const transient =
      temporary(e) || [409, 429].includes(e.status) || e.status >= 500;
    const detail =
      e.name === "SyntaxError"
        ? "远端数据格式错误，未导入"
        : e.name === "TimeoutError"
          ? "请求超时"
          : e instanceof TypeError
            ? "本地处理数据时出错，请检查浏览器兼容性或远端数据"
            : e.message;
    const prefix =
      label.value +
      " · " +
      (e.requestStep || phase.value) +
      " · " +
      ((e.requestMs ?? Date.now() - job.started) / 1000).toFixed(2) +
      " 秒" +
      (e.status ? " · HTTP " + e.status : "");
    status.value = prefix + " · " + detail;
    if (job.writing && !e.status) {
      config.value.uncertain = true;
      status.value += "。远端写入结果待确认";
    }

    if (!options.form && ["智能", "推送", "拉取"].includes(mode)) {
      if (transient && config.value.auto && secret.value) {
        delay = Math.max(retryDelay(attempt.value++), e.retryAfter || 0);
        status.value += "，稍后重试";
      } else {
        paused.value = true;
        if (e.status === 401) {
          secret.value = "";
          const current = config.value;
          if (current.mode === "device") {
            try {
              await saveCredential(
                platform.value,
                infoOf(current),
                "address",
                undefined,
                job.signal,
              );
              if (currentTask !== job) return;
              current.mode = "address";
            } catch {
              if (currentTask !== job) return;
              notify("未能清除已失效的本地令牌");
            }
          }
          status.value =
            prefix + " · 令牌已失效，请更新访问令牌。仓库和学习记录已保留。";
        }
      }
      log(
        (reason || "手动") +
          " · 失败 · " +
          prefix +
          " · " +
          (e.network
            ? "网络请求失败"
            : e.name === "TimeoutError"
              ? "超时"
              : "请检查仓库或授权"),
      );
    }
    if (!reason || !transient) notify(status.value);
  } finally {
    if (currentTask === job) {
      transfer.value = { ...job.stats, ms: Date.now() - job.started };
      currentTask = null;
      busy.value = false;
      const queued = pending;
      pending = null;
      schedule(delay);
      if (queued && !delay) trigger(queued);
    }
  }
}
