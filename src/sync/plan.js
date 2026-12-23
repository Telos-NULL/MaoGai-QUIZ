import { merge, empty, records } from "../core.js";
export const fileDefaults = () => ({
  compact: false,
  storage: "auto",
  cache: true,
  archive: true,
  enabled: true,
  publicBoard: false,
  overview: true,
  chapters: true,
  exams: true,
  recent: false,
});
export function binding() {
  return {
    files: fileDefaults(),
    transport: "auto",
    uncertain: false,
    repo: "",
    branch: "",
    vault: null,
    log: [],
    sha: "",
    dirty: false,
    last: 0,
    checked: 0,
    auto: true,
    minutes: 5,
    start: true,
    online: true,
    focus: true,
    practice: true,
    exam: true,
  };
}
export function migrate(old = {}) {
  const {
    repo,
    branch,
    vault,
    log,
    sha,
    dirty,
    providers,
    activeProvider,
    ...rest
  } = old;
  const github = binding();
  if (repo || vault)
    Object.assign(github, {
      repo,
      branch,
      vault,
      log: log || [],
      sha: sha || "",
      dirty: !!dirty,
    });
  return {
    ...rest,
    activeProvider:
      activeProvider === "github" ||
      (!activeProvider && (repo || vault || providers?.github?.repo))
        ? "github"
        : "gitee",
    providers: {
      github: {
        ...github,
        ...providers?.github,
        files: { ...fileDefaults(), ...providers?.github?.files },
      },
      gitee: {
        ...binding(),
        ...providers?.gitee,
        files: { ...fileDefaults(), ...providers?.gitee?.files },
      },
    },
  };
}
// Session rev changes on each learning action, but never for elapsed seconds alone.
export function fingerprint(data) {
  return JSON.stringify([
    data.round?.id,
    data.rule?.value,
    data.rule?.time,
    Object.entries(data.dismissed || {}).sort(),
    data.sessions.map((s) => [s.id, s.rev]).sort(),
    Object.keys(data.stars)
      .sort()
      .map((k) => [k, data.stars[k].time, data.stars[k].on]),
  ]);
}
export function plan(local, remote, lastSha) {
  if (!remote && lastSha)
    throw Error("已同步的文件消失，自动同步已暂停。确认后可手动推送重建");
  const cloud = remote?.data || empty();
  const next = merge(local, cloud);
  const key = fingerprint(next);
  const upload = key !== fingerprint(cloud),
    download = key !== fingerprint(local);
  return {
    next,
    upload,
    download,
    action:
      upload && download
        ? "合并"
        : upload
          ? "推送"
          : download
            ? "拉取"
            : "已同步",
  };
}
export function summary(before, after) {
  const ids = new Set(records(before).map((r) => r.event));
  const added = records(after).filter((r) => !ids.has(r.event)).length;
  return added + " 条新答题记录";
}
export function retryDelay(attempt) {
  return [30, 60, 180, 300, 600, 1200, 1800][Math.min(attempt, 6)] * 1000;
}
