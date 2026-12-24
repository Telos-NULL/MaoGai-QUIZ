<script setup>
import SelectMenu from "./components/SelectMenu.vue";
import { ask } from "./navigation";
import { ref, computed, onMounted, onUnmounted } from "vue";
import { RefreshCw, Cloud } from "@lucide/vue";
import {
  saveCredential,
  prefs,
  notify,
  date,
  data,
  download,
  undo,
  replace,
} from "./store";
import { learningStats, uniqueQuestions, needsReview } from "./study";
import { records, bank } from "./core";
import { names, detect, repoUrl } from "./sync/platform";
import { renderBoard } from "./sync/board";
import { cacheFor } from "./sync/chunks";
import { binding } from "./sync/plan";
import {
  config as b,
  transfer,
  platform,
  label,
  busy,
  cancelSync,
  phase,
  elapsed,
  retrying,
  retrySeconds,
  state,
  remote,
  status,
  versions,
  unlocked,
  next,
  startScheduler,
  bound,
  forgetRuntime,
  restoreCredential,
  changeMode,
  run,
} from "./sync/engine";
const previewBoard = ref(false);
const sections = {
  overview: "学习概览",
  chapters: "章节进度",
  exams: "考试统计",
  recent: "最近 10 次作答",
};
const boardEnabled = computed(
  () =>
    b.value.files.enabled &&
    (b.value.visibility === "私有" || b.value.files.publicBoard),
);
async function toggleBoard() {
  const c = b.value;
  if (boardEnabled.value) {
    c.files.enabled = false;
    c.files.publicBoard = false;
    return;
  }
  if (!c.visibility) return notify("请先检查远端以确认仓库可见性");
  if (c.visibility === "公共") {
    if (
      !(await ask(
        "任何人都能在公共仓库首页查看所选学习统计，关闭后已发布内容和 Git 历史仍保留。",
        "允许公开看板",
        true,
      )) ||
      b.value !== c
    )
      return;
    c.files.publicBoard = true;
  }
  c.files.enabled = true;
}
const example = computed(
  () => "https://" + platform.value + ".com/用户名/MaoGai-Data",
);
const branches = ref([]),
  defaultBranch = ref("");
function resetBranches() {
  branches.value = [];
  defaultBranch.value = "";
}
function normalize() {
  try {
    repo.value = repoUrl(platform.value, repo.value);
  } catch {
    /* Show validation feedback on submit. */
  }
}
const repo = ref(""),
  branch = ref(b.value.branch),
  token = ref(""),
  password = ref(""),
  policy = ref("合并"),
  working = ref(false);
const editing = ref(false),
  changing = ref(false),
  mode = ref(""),
  broken = ref(false);
const modes = {
  device: "记住此设备",
  password: "使用密码保护",
  session: "仅本次使用",
};
const needsPassword = computed(
  () =>
    !unlocked.value &&
    !b.value.repo &&
    !broken.value &&
    ["legacy", "password"].includes(b.value.mode),
);
const formVisible = computed(
  () =>
    editing.value || (!unlocked.value && !needsPassword.value && !broken.value),
);

const intervals = [1, 3, 5, 10, 15, 30, 60];
function totals(d) {
  if (!d) return [];
  const r = records(d),
    c = learningStats(r, prefs.value.shareDuplicates);
  return [
    r.length,
    Object.keys(c).length,
    uniqueQuestions(
      bank.filter((q) => needsReview(d, q.id, c[q.id])),
      prefs.value.shareDuplicates,
    ).length,
    Object.values(d.stars).filter((s) => s.on).length,
    d.sessions.filter((s) => s.exam && s.done).length,
  ];
}
const here = computed(() => totals(data.value)),
  there = computed(() => totals(remote.value?.data));

let dispose;
onMounted(() => {
  dispose = startScheduler();
  resume();
});
onUnmounted(() => dispose?.());
function reset() {
  resetBranches();
  repo.value = repoUrl(platform.value, b.value.repo);
  branch.value = b.value.branch;
  token.value = password.value = "";
  policy.value = "合并";
  editing.value = changing.value = false;
  mode.value = modes[b.value.mode] ? b.value.mode : "";
}
async function resume(pass = "") {
  const origin = platform.value;
  working.value = true;
  try {
    if (pass || ["address", "device"].includes(b.value.mode))
      await restoreCredential(pass);
    if (origin === platform.value) reset();
  } catch (e) {
    if (origin !== platform.value) return;
    status.value = e.message;
    broken.value = !pass;
    password.value = "";
  } finally {
    if (origin === platform.value) working.value = false;
  }
}
async function select(p) {
  if (platform.value === p || (working.value && !busy.value)) return;
  cancelSync(true);
  forgetRuntime();
  prefs.value.activeProvider = p;
  broken.value = false;
  reset();
  await resume();
}
defineExpose({ select, working });
async function address(e) {
  const value = e.target.value,
    p = detect(value);
  if (p && p !== platform.value) {
    await select(p);
    if (bound.value) {
      notify("已切换平台，请核对现有绑定");
      return;
    }
    branch.value = "";
  }
  if (value !== repo.value) {
    resetBranches();
    branch.value = "";
    status.value = "";
  }
  repo.value = value;
}
function validateMode() {
  if (!mode.value) throw Error("请选择凭据保存方式");
  if (mode.value === "password" && password.value.length < 10)
    throw Error("请设置至少 10 个字符的本地密码");
}
async function bind(test = false) {
  try {
    repo.value = repoUrl(platform.value, repo.value);
    if (!test) {
      if (branches.value.length && !branch.value) throw Error("请选择分支");
      validateMode();
    }
    const form = {
      repo: repo.value,
      branch: branch.value,
      token: token.value,
      mode: mode.value,
      password: password.value,
    };
    const ok = await run(test ? "测试" : "绑定", { form });
    if (test && ok) {
      defaultBranch.value = ok.defaultBranch;
      branches.value = ok.branches;
      branch.value = ok.branch;
      repo.value = repoUrl(platform.value, ok.repo);
    } else if (ok) reset();
  } catch (e) {
    notify(e.message);
  }
}
async function applyMode() {
  working.value = true;
  try {
    validateMode();
    await changeMode(mode.value, password.value);
    reset();
    notify("凭据保存方式已更新");
  } catch (e) {
    notify(e.message);
  } finally {
    working.value = false;
  }
}
function edit() {
  reset();
  editing.value = true;
  // The current token is not copied into editable fields.
}
async function clear(unlink = false) {
  if (
    !(await ask(
      unlink
        ? "解除当前绑定并删除本机凭据？学习数据保留。"
        : "清除本机保存的令牌？后续需要重新输入。",
      unlink ? "解除绑定" : "清除令牌",
      true,
    ))
  )
    return;
  working.value = true;
  try {
    const c = b.value,
      keep = !unlink && !!c.repo;
    await saveCredential(
      platform.value,
      keep
        ? { repo: c.repo, branch: c.branch, repositoryId: c.repositoryId }
        : null,
      keep ? "address" : "",
    );
    const cache = await cacheFor([platform.value, c.repositoryId, c.branch]);
    await cache?.prune(new Set()).catch(() => {});
    forgetRuntime();
    if (unlink) prefs.value.providers[platform.value] = binding();
    else c.mode = keep ? "address" : "";
    broken.value = false;
    reset();
    await resume();
  } catch {
    notify("清除失败，请检查浏览器存储权限");
  } finally {
    working.value = false;
  }
}
async function upload(e) {
  const file = e.target.files[0];
  try {
    if (
      file &&
      (await ask(
        policy.value + "导入本地备份？",
        "导入",
        policy.value === "覆盖",
      ))
    ) {
      await replace(JSON.parse(await file.text()), policy.value === "合并");
      if (policy.value === "覆盖") b.value.auto = false;
      notify("导入成功");
    }
  } catch (e) {
    notify(e.message);
  } finally {
    e.target.value = "";
  }
}
</script>
<template>
  <div class="panel sync-settings">
    <h2>云端进度同步</h2>

    <div class="providers">
      <button
        v-for="(name, key) in names"
        :key="key"
        :disabled="working && !busy"
        :aria-pressed="platform === key"
        :class="{ selected: platform === key }"
        @click="select(key)"
      >
        <Cloud />{{ name
        }}<small v-if="key === 'gitee'" class="suggested">推荐</small
        ><small>{{ prefs.providers[key].mode ? "已绑定" : "未绑定" }}</small>
      </button>
    </div>
    <p>两端共用本地学习记录，仅同步当前平台。切换平台会停止当前任务。</p>
    <p role="status">
      {{ busy ? label + " · " + phase + " · " + elapsed + " 秒" : status }}
    </p>
    <div class="flex" v-if="busy">
      <button class="stop" @click="cancelSync()">停止同步</button>
    </div>
    <div class="flex" v-else-if="retrying">
      <span>{{ retrySeconds }} 秒后重试</span
      ><button @click="run()">立即重试</button
      ><button @click="cancelSync()">取消重试</button>
    </div>
    <label v-if="unlocked || !busy"
      ><input type="checkbox" v-model="b.auto" /> 启用自动同步</label
    >
    <fieldset :disabled="busy || working">
      <label
        >同步传输模式<SelectMenu
          title="同步传输模式"
          v-model="b.transport"
          :options="[
            { value: 'auto', label: '自动适配（推荐）' },
            { value: 'fast', label: '高速模式' },
            { value: 'stable', label: '稳定模式' },
            { value: 'compatible', label: '兼容模式（单线程）' },
          ]"
      /></label>
      <div v-if="b.repo" class="box">
        {{ label }} · {{ repoUrl(platform, b.repo) }} / {{ b.branch }}　{{
          state
        }}
        <strong v-if="b.visibility">
          · {{ b.visibility }}仓库{{
            b.visibility === "公共" ? "（学习记录公开）" : ""
          }}</strong
        >
        <br /><strong>{{ modes[b.mode] || "等待补充令牌" }}</strong>
        {{ b.mode === "device" || b.mode === "password" ? " · 已加密保存" : ""
        }}<br />本地 {{ here[0] }} 条答题记录　远端
        {{ remote === undefined ? "待检查" : (there[0] || 0) + " 条" }}
        <br /><small
          >上次同步 {{ b.last ? date(b.last) : "暂无" }}<br />上次检查
          {{ b.checked ? date(b.checked) : "暂无" }}</small
        >
      </div>
      <details v-if="remote">
        <summary>对比本地和远端进度</summary>
        <table>
          <thead>
            <tr>
              <th>学习记录</th>
              <th>本地</th>
              <th>远端</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(text, i) in [
                '答题次数',
                '已刷题目',
                '待复习',
                '收藏',
                '已交试卷',
              ]"
            >
              <td>{{ text }}</td>
              <td>{{ here[i] }}</td>
              <td>{{ there[i] }}</td>
            </tr>
          </tbody>
        </table>
      </details>

      <div v-if="needsPassword">
        <label
          >本地保护密码<input
            type="password"
            autocomplete="off"
            v-model="password"
            @keyup.enter="password && resume(password)"
            placeholder="输入原本的本地密码"
        /></label>
        <button class="primary" :disabled="!password" @click="resume(password)">
          解锁并检查
        </button>
        <p v-if="b.mode === 'legacy'">
          首次解锁后将迁移旧版凭据，继续使用密码保护。
        </p>
      </div>
      <template v-if="formVisible">
        <details :key="platform">
          <summary>如何创建 {{ label }} 仓库和令牌？</summary>
          <ol>
            <li>
              <a
                :href="
                  platform === 'github'
                    ? 'https://github.com/new'
                    : 'https://gitee.com/projects/new'
                "
                target="_blank"
                rel="noopener"
                >新建数据仓库</a
              >，公共、私有均可。公共仓库的学习记录对外可见。建议名为
              MaoGai-Data，添加 README。不要使用网页源码仓库。
            </li>
            <li v-if="platform === 'github'">
              <a
                href="https://github.com/settings/personal-access-tokens/new"
                target="_blank"
                rel="noopener"
                >创建 GitHub 细粒度令牌</a
              >，选 Only select repositories，仅选数据仓库，Contents 设为 Read
              and write。不要使用 Classic
              令牌。网页无法从令牌前缀核实实际授权范围。
            </li>
            <li v-else>
              <a
                href="https://gitee.com/profile/personal_access_tokens"
                target="_blank"
                rel="noopener"
                >创建 Gitee 仓库级私人令牌</a
              >，仅选择自己的 MaoGai-Data
              数据仓库。按需授权读取仓库信息、分支、提交历史及读写文件。不要授权其他项目或分享令牌。
            </li>
            <li>
              打开数据仓库首页，复制浏览器地址栏中的完整网址，粘贴到「仓库地址」。输入令牌后点击「测试连接」，确认默认分支或从列表选择其他分支，再选择凭据保存方式并绑定。
            </li>
          </ol>
        </details>
        <label
          >仓库地址<input
            :value="repo"
            @input="address"
            @blur="normalize"
            :placeholder="example"
            autocomplete="off"
            spellcheck="false"
            autocapitalize="none"
            inputmode="url"
        /></label>
        <small>直接粘贴个人数据仓库的完整网址，不要使用网页源码仓库。</small>
        <label
          >分支
          <SelectMenu
            class="branch-select"
            title="分支"
            v-model="branch"
            :disabled="!branches.length"
            :placeholder="branches.length ? '请选择分支' : '自动识别默认分支'"
            :options="
              branches.map((value) => ({
                value,
                label: value + (value === defaultBranch ? '（默认分支）' : ''),
              }))
            "
        /></label>
        <small v-if="!branches.length"
          >填写令牌后点击「测试连接」加载分支。直接绑定时使用当前分支或仓库默认分支。</small
        >
        <label
          >{{ platform === "gitee" ? "Gitee 仓库级私人令牌" : "GitHub 访问令牌"
          }}<input
            type="password"
            autocomplete="off"
            v-model="token"
            :placeholder="
              platform === 'github' ? 'github_pat_…' : 'Gitee 仓库级私人令牌'
            "
        /></label>
      </template>
      <template v-if="formVisible || changing">
        <h3>凭据保存方式</h3>
        <label class="save-choice" v-for="(name, key) in modes" :key="key">
          <input type="radio" v-model="mode" :value="key" name="save-mode" />{{
            name
          }}
          <small>{{
            {
              device:
                "仅限个人设备。仓库和令牌加密保存，打开网页自动解锁。能使用此浏览器的人也能同步。",
              password: "加密保存仓库和令牌，重新打开时输入本地密码。",
              session: "不保存仓库和令牌，刷新或切换平台后需要重新绑定。",
            }[key]
          }}</small>
        </label>
        <label v-if="mode === 'password'"
          >设置本地密码<input
            type="password"
            autocomplete="new-password"
            v-model="password"
            placeholder="至少 10 个字符，忘记后需重新绑定"
        /></label>
        <template v-if="formVisible">
          <p>
            绑定后{{ b.auto && b.start ? "立即智能同步，" : ""
            }}{{
              b.auto ? "每 " + b.minutes + " 分钟检查一次" : "仅手动同步"
            }}。测试连接会只读检查分支和进度文件。
          </p>
          <div class="flex">
            <button @click="bind(true)">测试连接</button
            ><button class="primary" @click="bind()">
              {{ mode === "session" ? "本次绑定" : "绑定并保存" }}</button
            ><button v-if="editing" @click="reset">取消</button>
          </div>
        </template>
        <div v-else class="flex">
          <button @click="applyMode" class="primary">保存安全设置</button
          ><button @click="reset">取消</button>
        </div>
      </template>
      <details v-if="bound">
        <summary>账户与安全</summary>
        <div class="flex">
          <button v-if="unlocked" @click="edit">修改仓库或更新令牌</button>
          <button
            v-if="unlocked"
            @click="
              reset();
              changing = true;
            "
          >
            更改保存方式或密码
          </button>
          <button v-if="b.repo && b.mode !== 'address'" @click="clear()">
            清除令牌并取消信任
          </button>
          <button @click="clear(true)">解除绑定</button>
        </div>
      </details>
      <button v-if="unlocked" class="primary full" @click="run()">
        <RefreshCw />智能同步
      </button>

      <details v-if="unlocked" class="transfer">
        <summary>增量同步与缓存</summary>
        <p v-if="transfer">
          上次操作 ·
          {{
            transfer.version
              ? "增量 V2 · 版本 " +
                transfer.version +
                " · " +
                transfer.parts +
                " 个分片"
              : "单文件或仓库检查"
          }}<br />
          {{ transfer.requests }} 次请求 ·
          {{ (transfer.ms / 1000).toFixed(1) }} 秒 · 缓存命中
          {{ transfer.hits }} 次<br />
          上传 {{ (transfer.sent / 1024).toFixed(1) }} KB · 下载
          {{ (transfer.received / 1024).toFixed(1) }}
          KB（接口正文，未计压缩）<br />分片上传 {{ transfer.writes }} · 下载
          {{ transfer.reads }}<br />单分片重试 {{ transfer.retries || 0 }} 次 ·
          备用读取成功 {{ transfer.blobs || 0 }} 次
        </p>
        <label v-if="!remote?.index && !b.v2"
          >存储模式<SelectMenu
            title="进度存储模式"
            v-model="b.files.storage"
            :options="[
              { value: 'auto', label: '自动 · 64 KB 起分片' },
              { value: 'v2', label: '下次同步升级为 V2' },
              { value: 'single', label: '保留单文件' },
            ]"
        /></label>
        <p v-if="remote?.index || b.v2">
          当前为增量同步 V2 · 版本 {{ remote?.index?.version || b.v2 }}
        </p>
        <p>
          V2 先保存分片，再更新 progress.json
          索引。请将其他设备更新到新版。旧版网页无法读取
          V2，升级后保持分片模式。导出 JSON 仍是完整备份。
        </p>
        <label
          ><input
            type="checkbox"
            v-model="b.files.cache"
          />使用本地同步缓存</label
        >
        <label
          ><input
            type="checkbox"
            v-model="b.files.archive"
          />合并归档已完成的短练习</label
        >
        <div class="flex">
          <button @click="run('校验')">校验远端数据</button
          ><button @click="run('重建缓存')">重建本地缓存</button
          ><button @click="download">导出完整备份</button>
        </div>
      </details>
      <details v-if="unlocked" class="file-options" :key="platform">
        <summary>远端文件设置</summary>
        <p>
          progress.json
          及分片均为明文。新版可读取旧版单行文件，保留原有题号和历史。
        </p>
        <label
          ><input
            type="checkbox"
            v-model="b.files.compact"
          />使用紧凑单行格式（默认两空格缩进）</label
        >
        <label
          ><input
            type="checkbox"
            :checked="boardEnabled"
            @change="
              $event.target.checked = boardEnabled;
              toggleBoard();
            "
          />自动生成 README 学习看板</label
        >
        <small v-if="!b.visibility">请先检查远端，确认仓库可见性。</small>
        <small v-else-if="b.visibility === '公共'"
          >公共仓库的学习记录和已发布的看板对所有人可见。</small
        >
        <template v-if="boardEnabled">
          <label v-for="(title, key) in sections" :key="key"
            ><input type="checkbox" v-model="b.files[key]" />{{ title }}</label
          >
          <button @click="previewBoard = !previewBoard">
            {{ previewBoard ? "收起预览" : "预览 README" }}
          </button>
          <div v-if="previewBoard">
            <small>本地进度预览，发布时以同步后的记录为准。</small>
            <pre>{{
              renderBoard(data, b.files, prefs.shareDuplicates, {
                repo: b.repo,
                remote,
              })
            }}</pre>
          </div>
        </template>
        <p>
          启用后，智能同步和推送会直接覆盖个人数据仓库的整个
          README.md，包括自定义内容。关闭后停止更新，保留已发布的文件。
        </p>
        <button @click="run('智能', { refreshFiles: true })">
          立即更新远端文件
        </button>
      </details>
      <template v-if="b.auto">
        <label
          >同步间隔
          <SelectMenu
            title="同步间隔"
            v-model="b.minutes"
            minutes
            :options="intervals"
        /></label>
        <small
          >下次检查
          {{
            next ? date(next) : "等待连接或解锁"
          }}。关闭网页或浏览器暂停后台任务时无法保证定时运行。</small
        >
        <details>
          <summary>自动同步时机</summary>
          <label
            v-for="(text, k) in {
              start: '打开网页并解锁后',
              online: '网络恢复后',
              focus: '返回网页时',
              practice: '结束练习后',
              exam: '考试交卷后',
            }"
            ><input type="checkbox" v-model="b[k]" /> {{ text }}</label
          >
        </details>
      </template>
      <div v-if="unlocked">
        <h3>手动操作</h3>
        <div class="flex">
          <button @click="run('推送')">↑ 推送进度</button
          ><button @click="run('拉取')">↓ 拉取进度</button
          ><button @click="run('检查')">检查远端</button
          ><button @click="run('历史')">远程历史版本</button>
        </div>
        <button
          v-for="v in versions"
          :key="v.sha"
          @click="run('恢复', { refId: v.sha })"
        >
          恢复 {{ date(v.date) }}
        </button>
        <details>
          <summary>高级操作 · 覆盖数据</summary>
          <p>将替换目标端的完整记录，请先导出备份。</p>
          <button @click="run('推送', { overwrite: true })">
            本地覆盖云端
          </button>
          <button @click="run('拉取', { overwrite: true })">
            云端覆盖本地
          </button>
        </details>
      </div>
      <details v-if="b.repo">
        <summary>同步历史 · {{ label }}</summary>
        <p v-for="(l, i) in b.log" :key="i">{{ l }}</p>
        <p v-if="!b.log.length">暂无记录</p>
      </details>
      <h3>本地备份</h3>
      <div class="flex">
        <button @click="download">导出 JSON</button
        ><SelectMenu
          title="导入方式"
          v-model="policy"
          :options="['合并', '覆盖']"
        /><button @click="$refs.file.click()">导入 JSON</button
        ><button @click="undo">恢复上次备份</button>
      </div>
      <input hidden type="file" ref="file" accept=".json" @change="upload" />
    </fieldset>
  </div>
</template>
