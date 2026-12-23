import { bank, chapters, records, examScore, byId } from "../core.js";
import {
  coverage,
  learningStats,
  uniqueQuestions,
  needsReview,
} from "../study.js";
const percent = (n, d) => (d ? Math.round((n * 1000) / d) / 10 + "%" : "—");
const score = (n) => String(Math.round(n * 100) / 100);
const name = (i) => (i ? "第" + "一二三四五六七八"[i - 1] + "章" : "导论");
export function renderBoard(data, files, share = true, context = {}) {
  const rows = records(data),
    p = coverage(data, rows, share);
  const lines = [
    "# 毛概刷题 · 学习档案",
    "",
    "[进入刷题网页](https://zzzccchhh.github.io/MaoGai-QUIZ/) · [项目源码](https://github.com/zzzccchhh/MaoGai-QUIZ)",
  ];
  if (files.overview) {
    const stats = learningStats(rows, share);
    const wrong = uniqueQuestions(
      bank.filter((q) => needsReview(data, q.id, stats[q.id])),
      share,
    ).length;
    const n = Math.floor((p.total * 20) / bank.length);
    lines.push(
      "",
      "## 学习概览",
      "",
      "第 " +
        (data.round?.n || 1) +
        " 轮 · " +
        (data.round?.order ? "乱序" : "顺序") +
        "学习 · " +
        (share ? "重复题共享进度" : "逐题号统计"),
      "",
      "`" +
        "█".repeat(n) +
        "░".repeat(20 - n) +
        "` " +
        percent(p.total, bank.length),
      "",
      "| 已刷 / 总题数 | 未刷 | 漏刷 | 待纠错 | 累计正确率 |",
      "| ---: | ---: | ---: | ---: | ---: |",
      "| " +
        [
          p.total + " / " + bank.length,
          p.fresh.length,
          p.miss.size,
          wrong,
          percent(rows.filter((r) => r.ok).length, rows.length),
        ].join(" | ") +
        " |",
      "",
      p.target
        ? "下一题 · " +
            name(p.target.c) +
            " · 原题 " +
            p.target.n +
            " · " +
            chapters[p.target.c]
        : "本轮已完成",
    );
  }
  if (files.chapters) {
    lines.push(
      "",
      "## 章节进度",
      "",
      "| 章节 | 已刷 | 总题数 | 漏刷 | 完成率 |",
      "| --- | ---: | ---: | ---: | ---: |",
    );
    p.parts.forEach(({ count, size, miss }, i) =>
      lines.push(
        "| " +
          [
            i ? name(i) + " · " + chapters[i] : name(i),
            count,
            size,
            miss,
            percent(count, size),
          ].join(" | ") +
          " |",
      ),
    );
  }
  if (files.exams) {
    const scores = data.sessions
      .filter((s) => s.exam && s.done)
      .sort((a, b) => b.done - a.done)
      .map(examScore);
    lines.push("", "## 考试统计", "");
    if (scores.length)
      lines.push(
        "| 已交卷 | 最高分 | 平均分 | 最近得分 |",
        "| ---: | ---: | ---: | ---: |",
        "| " +
          [
            scores.length,
            score(scores.reduce((a, b) => Math.max(a, b))),
            score(scores.reduce((a, b) => a + b) / scores.length),
            score(scores[0]),
          ].join(" | ") +
          " |",
      );
    else lines.push("暂无已交卷的考试。");
  }
  if (files.recent) {
    lines.push("", "## 最近作答", "", "| 原题号 | 结果 |", "| --- | --- |");
    for (const r of rows.slice(-10).reverse())
      lines.push(
        "| " + byId[r.id].id + " | " + (r.ok ? "正确" : "错误") + " |",
      );
  }
  lines.push("", ...storageGuide(context), "");
  return lines.join("\n");
}

const descriptions = {
  data: "基础数据、学习轮次与规则",
  favorites: "收藏与取消收藏记录",
  review: "移出错题本的记录",
  archive: "合并保存的已完成练习和考试",
  active: "独立保存的任务，包括进行中的练习和较大的已完成任务",
  items: "长任务的答题明细，每页最多 80 题",
  parents: "长任务版本链中的历史版本标识",
};

function storageGuide({ repo, remote }) {
  const index = remote?.index;
  const lines = ["## 存储概览", ""];
  if (repo) lines.push("数据仓库 · `" + repo + "`", "");
  if (index) {
    lines.push(
      "增量存储 V2 · `maogai-2023/2` · 版本 " +
        index.version +
        " · 当前索引引用 " +
        index.parts.length +
        " 个分片",
      "",
      "下表只统计当前索引引用的分片，未计入迁移备份和仅供历史版本使用的文件。",
    );
  } else if (remote) lines.push("单文件存储 V1 · `maogai-2023/1`");
  else
    lines.push(
      remote === null
        ? "远端尚未创建进度文件。"
        : "请先检查远端进度，再预览文件结构。",
    );

  lines.push(
    "",
    "## 文件结构说明",
    "",
    "| 文件或目录 | 用途 |",
    "| --- | --- |",
    "| [README.md](./README.md) | 自动生成的学习档案。更新时会覆盖整个文件 |",
  );
  if (remote)
    lines.push(
      "| [progress.json](./progress.json) | " +
        (index
          ? "当前版本的索引，记录分片顺序和校验信息"
          : "完整学习进度，含答题记录、收藏和学习轮次") +
        " |",
    );
  if (index) {
    const counts = new Map();
    for (const { kind } of index.parts)
      counts.set(kind, (counts.get(kind) || 0) + 1);
    for (const [kind, label] of Object.entries(descriptions)) {
      if (!counts.has(kind)) continue;
      const dir = "maogai/" + kind + "/";
      lines.push(
        "| [" +
          dir +
          "](./" +
          dir +
          ") | " +
          label +
          "（" +
          counts.get(kind) +
          " 个分片） |",
      );
    }
    if (
      typeof index.backup === "string" &&
      /^maogai\/backup\/[a-f0-9]{64}\.json$/.test(index.backup)
    )
      lines.push(
        "| [maogai/backup/](./" +
          index.backup +
          ") | 从 V1 迁移时保存的备份索引，恢复时还需要它引用的分片 |",
      );
    lines.push(
      "",
      "分片按内容命名，文件名为 64 位小写十六进制 SHA-256 摘要加 `.json`。同步时可复用相同内容、读取本地缓存并校验文件完整性。",
    );
  }
  lines.push(
    "",
    "## 数据安全与恢复",
    "",
    "- 进度以 UTF-8 明文 JSON 保存，未加密。访问令牌不会写入仓库。公开仓库中的学习记录对所有人可见。",
    "- 请勿手动修改、重命名或删除进度文件。" +
      (index
        ? "旧分片可能仍被历史版本或迁移备份引用，请保留整个 `maogai/` 目录。"
        : ""),
    "- 更换设备时，在「同步配置」绑定同一仓库和分支，执行「智能同步」。",
    "- 恢复前先在「同步配置 → 增量同步与缓存」导出完整备份，再到「同步配置 → 远程历史版本」选择要恢复的版本。",
  );
  if (index)
    lines.push(
      "- 如遇分片读取异常，可在「同步配置 → 增量同步与缓存」中使用「校验远端数据」或「重建本地缓存」。",
    );
  return lines;
}
