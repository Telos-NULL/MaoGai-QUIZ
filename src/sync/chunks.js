import { validate, serializeProgress } from "../core.js";
import { openDB } from "idb";

export const schema = "maogai-2023/2";
export const threshold = 64 * 1024;
const encoder = new TextEncoder();
export const bytes = (text) => encoder.encode(text).length;
export const digest = async (text) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
const kinds = [
  "data",
  "favorites",
  "review",
  "active",
  "archive",
  "items",
  "parents",
];
const path = ({ kind, hash }) => "maogai/" + kind + "/" + hash + ".json";
const check = (value) => {
  if (!value) throw Error("增量索引或分片校验失败，已停止同步");
};
let db;
// Separate database: failure or clearing it never changes study data or credentials.
export async function cacheFor(scope, enabled = true) {
  if (!enabled || typeof indexedDB === "undefined") return null;
  try {
    const key = (await digest(JSON.stringify(scope))) + ":";
    const d = await (db ??= openDB("MaoGai-QUIZ-transfer", 1, {
      upgrade(d) {
        d.createObjectStore("files");
      },
    }));
    return {
      async get(k) {
        try {
          return await d.get("files", key + k);
        } catch {
          return null;
        }
      },
      async put(k, v) {
        try {
          await d.put("files", v, key + k);
        } catch {
          /* Cache is optional. */
        }
      },
      async prune(keep) {
        const tx = d.transaction("files", "readwrite");
        const keys = await tx.store.getAllKeys(
          IDBKeyRange.bound(key, key + "\uffff"),
        );
        for (const k of keys)
          if (!keep.has(k.slice(key.length))) tx.store.delete(k);
        await tx.done;
      },
    };
  } catch {
    return null;
  }
}
export function metrics() {
  return {
    sent: 0,
    received: 0,
    hits: 0,
    writes: 0,
    reads: 0,
    requests: 0,
    parts: 0,
    version: 0,
  };
}
export async function pack(data, compact = false, archive = true) {
  validate(data);
  const { sessions, stars, dismissed, ...meta } = data;
  const parts = [],
    texts = new Map();
  async function add(kind, value) {
    const text = serializeProgress(value, compact);
    const hash = await digest(text);
    const ref = { kind, hash };
    parts.push(ref);
    texts.set(path(ref), text);
  }
  await add("data", meta);
  if (Object.keys(stars).length) await add("favorites", stars);
  if (dismissed) await add("review", dismissed);
  // Keep unrelated sessions independent. Pack consecutive completed sheets together.
  let group = [],
    size = 0;
  async function flush() {
    if (!group.length) return;
    await add("archive", group);
    group = [];
    size = 0;
  }
  for (const session of sessions) {
    const length = bytes(serializeProgress(session, compact));
    if (archive && session.done && length < 128 * 1024) {
      if (size + length > 160 * 1024) await flush();
      group.push(session);
      size += length;
      continue;
    }
    await flush();
    const { items, parents, ...fields } = session;
    const long = items.length > 100,
      history = parents.length > 512;
    await add("active", {
      fields,
      items: long ? items.length : items,
      parents: history ? parents.length : parents,
    });
    if (long)
      for (let i = 0; i < items.length; i += 80)
        await add("items", items.slice(i, i + 80));
    if (history)
      for (let i = 0; i < parents.length; i += 512)
        await add("parents", parents.slice(i, i + 512));
  }
  await flush();
  return { parts, texts };
}
async function manifest(parts, version, backup) {
  const body = { schema, version, parts, ...(backup ? { backup } : {}) };
  return { ...body, checksum: await digest(JSON.stringify(body)) };
}
async function unpack(index, load, parallel = () => 4) {
  const { checksum, ...body } = index;
  check(
    index.schema === schema &&
      Number.isSafeInteger(index.version) &&
      index.version > 0 &&
      Array.isArray(index.parts) &&
      index.parts.length &&
      checksum === (await digest(JSON.stringify(body))),
  );
  // Validate every path before issuing requests. Read small batches so a
  // failed or cancelled transfer never leaves a long queue of network calls.
  for (const ref of index.parts)
    check(
      ref &&
        kinds.includes(ref.kind) &&
        typeof ref.hash === "string" &&
        /^[a-f0-9]{64}$/.test(ref.hash),
    );
  const sessions = [];
  let data,
    offset = 0,
    batch = [];
  async function next(expected) {
    const ref = index.parts[offset];
    check(ref?.kind === expected);
    if (!batch.length) {
      const results = await Promise.allSettled(
        index.parts.slice(offset, offset + parallel()).map(async (part) => {
          const text = await load(part);
          check(typeof text === "string" && (await digest(text)) === part.hash);
          return JSON.parse(text);
        }),
      );
      const error = results.find((r) => r.status === "rejected");
      if (error) throw error.reason;
      batch = results.map((r) => r.value);
    }
    offset++;
    return batch.shift();
  }
  async function list(value, kind) {
    if (Array.isArray(value)) return value;
    check(Number.isSafeInteger(value) && value > 0);
    const result = [];
    while (result.length < value) {
      const page = await next(kind);
      check(Array.isArray(page) && page.length > 0 && page.length <= 512);
      result.push(...page);
    }
    check(result.length === value);
    return result;
  }
  data = { ...(await next("data")), stars: {}, sessions };
  if (index.parts[offset]?.kind === "favorites")
    data.stars = await next("favorites");
  if (index.parts[offset]?.kind === "review")
    data.dismissed = await next("review");
  while (offset < index.parts.length) {
    if (index.parts[offset]?.kind === "archive") {
      const group = await next("archive");
      check(Array.isArray(group) && group.length > 0);
      for (const s of group) sessions.push(s);
    } else {
      const { fields, items, parents } = await next("active");
      sessions.push({
        ...fields,
        items: await list(items, "items"),
        parents: await list(parents, "parents"),
      });
    }
  }
  return validate(data);
}
export function incremental(api, cache, job, stats, verify = false) {
  const signal = job.signal;
  async function read(ref) {
    const file = await api.readProgress(ref);
    if (!file) return null;
    const text = file.text.trim();
    const index = JSON.parse(text);
    const base = { sha: file.sha, compact: !text.includes("\n") };
    if (index.schema !== schema) return { ...base, data: validate(index) };
    stats.parts = index.parts?.length;
    stats.version = index.version;
    job.progress = { done: 0, total: stats.parts };
    const data = await unpack(
      index,
      async (part) => {
        signal?.throwIfAborted();

        const key = path(part);
        const hit = !verify && !ref && (await cache?.get(key));
        if (hit && (await digest(hit)) === part.hash) {
          stats.hits++;
          job.progress.done++;
          return hit;
        }
        const f = await api.readPart(key, ref);
        if (!f || (await digest(f.text)) !== part.hash) {
          // A failed verification must not be masked by an earlier good local copy.
          await cache?.put(key, null);
          throw Object.assign(Error("分片校验失败，已停止同步"), {
            requestStep: "核对 " + key,
          });
        }
        stats.reads++;
        await cache?.put(key, f.text);
        job.progress.done++;
        return f.text;
      },
      api.parallel,
    );
    job.progress = null;
    if (!ref && cache && verify)
      await cache
        .prune(
          new Set(["progress.json", "README.md", ...index.parts.map(path)]),
        )
        .catch(() => {});
    return { ...base, data, index };
  }
  async function write(data, current, files) {
    const known = new Set(current?.index?.parts.map(path));
    const saved = new Set();
    async function stage(key, text) {
      // Check an interrupted attempt before sending its payload again.
      if (await cache?.get("pending/" + key)) {
        const found = await api.readPart(key);
        if (found) {
          check(found.text === text);
          stats.hits++;
          return;
        }
      }
      await cache?.put("pending/" + key, true);
      await api.createPart(key, text);
      stats.writes++;
    }
    async function publish(value, version, backup) {
      const { parts, texts } = await pack(
        value,
        files.compact,
        files.archive !== false,
      );
      const index = await manifest(parts, version, backup);
      const tested = await unpack(index, (ref) => texts.get(path(ref)));
      // Compare every field, including event order and old ancestry.
      check(stable(tested) === stable(value));
      for (const [key, text] of texts) {
        signal?.throwIfAborted();
        if (!known.has(key) && !saved.has(key)) {
          job.report?.("准备分片 " + (saved.size + 1) + " / " + texts.size);
          await stage(key, text);
          await cache?.put(key, text);
        }
        saved.add(key);
      }
      return index;
    }
    let backup = current?.index?.backup;
    if (current && !current.index) {
      const old = await publish(current.data, 1);
      const text = serializeProgress(old);
      backup = "maogai/backup/" + (await digest(text)) + ".json";
      await stage(backup, text);
      // Verify migration from the server independently of the local cache before switching formats.
      const copy = await api.readPart(backup);
      check(copy?.text === text);
      const restored = await unpack(
        old,
        async (ref) => (await api.readPart(path(ref)))?.text,
        api.parallel,
      );
      check(stable(restored) === stable(current.data));
    }
    const index = await publish(
      data,
      (current?.index?.version || 0) + 1,
      backup,
    );
    if (
      current?.index &&
      JSON.stringify(index.parts) === JSON.stringify(current.index.parts) &&
      current.compact === files.compact
    )
      return current;
    signal?.throwIfAborted();
    stats.parts = index.parts.length;
    stats.version = index.version;
    const sha = await api.writeIndex(
      serializeProgress(index, files.compact),
      current?.sha,
    );
    const keep = new Set(index.parts.map(path));
    keep.add("progress.json");
    keep.add("README.md");
    await cache?.prune(keep).catch(() => {});
    return { sha, index, data, compact: files.compact };
  }
  return { read, write };
}
function stable(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
}
