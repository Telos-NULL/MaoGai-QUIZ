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
export function renderBoard(data, files, share = true) {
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
  lines.push(
    "",
    "## 文件说明",
    "",
    "- `progress.json` 保存明文进度或 V2 索引。使用 V2 时请一并保留 `maogai/` 下的分片和备份。",
    "- `README.md` 由毛概刷题自动生成，同步时会覆盖整个文件。",
    "",
  );
  return lines.join("\n");
}
