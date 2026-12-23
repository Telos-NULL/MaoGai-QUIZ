// Limit network reads, including migration checks, without delaying cache hits.
export function waitFor(ms, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}
export const temporary = (e) =>
  e.network === true ||
  e.name === "TimeoutError" ||
  [408, 429, 500, 502, 503, 504].includes(e.status);
export function transport(gitee, task) {
  const mode = task.transport || "auto";
  let [limit, gap] =
    mode === "compatible"
      ? [1, 500]
      : mode === "stable"
        ? [1, 300]
        : mode === "fast"
          ? gitee
            ? [2, 100]
            : [4, 0]
          : gitee
            ? [1, 200]
            : [3, 0];
  let next = 0;
  async function pace() {
    task.signal?.throwIfAborted();
    const now = Date.now(),
      start = Math.max(now, next);
    next = start + gap;
    if (start > now) await waitFor(start - now, task.signal);
  }
  async function read(file, primary, alternate) {
    for (let attempt = 0; ; attempt++) {
      task.signal?.throwIfAborted();
      try {
        if (attempt === 2 && alternate) {
          try {
            const blob = await alternate();
            if (blob) {
              if (task.stats) task.stats.blobs = (task.stats.blobs || 0) + 1;
              return blob;
            }
          } catch (e) {
            task.signal?.throwIfAborted();
            if (!temporary(e) && ![404, 405, 422].includes(e.status)) throw e;
            if (temporary(e)) throw e;
          }
        }
        return await primary();
      } catch (e) {
        task.signal?.throwIfAborted();
        if (!temporary(e) || attempt >= 3 || e.retryAfter > 30000) throw e;
        limit = 1;
        gap = Math.max(gap, gitee ? 400 : 200);
        const delay = Math.max(1000 * 2 ** attempt, e.retryAfter || 0);
        next = Math.max(next, Date.now() + delay);
        if (task.stats) task.stats.retries = (task.stats.retries || 0) + 1;
        task.report?.(
          "已降为单路读取 · " +
            delay / 1000 +
            " 秒后第 " +
            (attempt + 1) +
            "/3 次重试 · " +
            file,
        );
        await waitFor(delay, task.signal);
      }
    }
  }
  return { parallel: () => limit, pace, read };
}
