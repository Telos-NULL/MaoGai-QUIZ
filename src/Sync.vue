<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { RefreshCw, Cloud } from "@lucide/vue";
import { seal, unlock } from "./vault";
import { prefs, notify, date, data, download, undo, replace } from "./store";
import { records, stats } from "./core";
import { names, detect } from "./sync/platform";
import { binding } from "./sync/plan";
import {
  config as b,
  platform,
  label,
  busy,
  state,
  remote,
  status,
  versions,
  unlocked,
  next,
  startScheduler,
  lock,
  run,
} from "./sync/engine";
const repo = ref(b.value.repo),
  branch = ref(b.value.branch),
  token = ref(""),
  password = ref(""),
  policy = ref("合并"),
  working = ref(false);
const editing = ref(!b.value.repo);
const custom = ref(false);
const intervals = [1, 3, 5, 10, 15, 30, 60];
function totals(d) {
  if (!d) return [];
  const r = records(d),
    c = Object.values(stats(r));
  return [
    r.length,
    c.length,
    c.filter((t) => t.wrong && t.streak < 3).length,
    Object.values(d.stars).filter((s) => s.on).length,
    d.sessions.filter((s) => s.exam && s.done).length,
  ];
}
const here = computed(() => totals(data.value)),
  there = computed(() => totals(remote.value?.data));

let dispose;
onMounted(() => {
  dispose = startScheduler();
});
onUnmounted(() => dispose?.());
function select(p) {
  if (busy.value || working.value) return;
  if (platform.value !== p) {
    lock();
    prefs.value.activeProvider = p;
  }
  repo.value = b.value.repo;
  branch.value = b.value.branch;
  token.value = password.value = "";
  policy.value = "合并";
  editing.value = !unlocked.value;
  custom.value = false;
}
defineExpose({ select });
function address(e) {
  const value = e.target.value;
  const p = detect(value);
  if (p && p !== platform.value) {
    select(p);
    branch.value = "";
  }
  repo.value = value;
}
async function bind(test = false) {
  const form = { repo: repo.value, branch: branch.value, token: token.value };
  await run(test ? "测试" : "绑定", { form });
  if (!test && unlocked.value) {
    repo.value = b.value.repo;
    branch.value = b.value.branch;
    editing.value = false;
  }
}
async function vault(save) {
  working.value = true;
  try {
    if (save) {
      b.value.vault = await seal(token.value, password.value);
      notify("已加密保存当前平台令牌");
    } else {
      token.value = await unlock(b.value.vault, password.value);
      repo.value = b.value.repo;
      branch.value = b.value.branch;
      await bind();
    }
    password.value = "";
  } catch (e) {
    notify(e.message);
  } finally {
    working.value = false;
  }
}
function clear() {
  lock();
  token.value = password.value = "";
  b.value.vault = null;
  editing.value = true;
}
function unlink() {
  if (
    !confirm("解除 " + label.value + " 绑定？保留本地数据和另一个平台的配置。")
  )
    return;
  clear();
  prefs.value.providers[platform.value] = binding();
  select(platform.value);
}
async function upload(e) {
  const file = e.target.files[0];
  try {
    if (file && confirm(policy.value + "导入本地备份？")) {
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
    <fieldset :disabled="busy || working">
      <div class="providers">
        <button
          v-for="(name, key) in names"
          :key="key"
          :aria-pressed="platform === key"
          :class="{ selected: platform === key }"
          @click="select(key)"
        >
          <Cloud />{{ name
          }}<small>{{ prefs.providers[key].repo ? "已绑定" : "未绑定" }}</small>
        </button>
      </div>
      <p>仅同步当前平台。两端共用本地学习记录，切换平台后需要重新解锁。</p>
      <div v-if="b.repo" class="box">
        {{ label }} · {{ b.repo }} / {{ b.branch }}　{{ state }} <br />本地
        {{ here[0] }} 条答题记录　远端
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
      <p role="status">{{ busy ? "正在访问 " + label + "…" : status }}</p>
      <template v-if="editing || !unlocked">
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
                >新建私有仓库</a
              >，建议名为 MaoGai-Data，添加 README。不要使用网页源码仓库。
            </li>
            <li v-if="platform === 'github'">
              <a
                href="https://github.com/settings/personal-access-tokens/new"
                target="_blank"
                rel="noopener"
                >创建 GitHub 细粒度令牌</a
              >，选 Only select repositories，仅选数据仓库，Contents 设为 Read
              and write。
            </li>
            <li v-else>
              <a
                href="https://gitee.com/profile/personal_access_tokens"
                target="_blank"
                rel="noopener"
                >创建 Gitee 私人令牌</a
              >，仅授予读写私有仓库所需的 projects
              权限。授权可能覆盖其他项目，请妥善保管。
            </li>
            <li>
              填写地址和令牌，再绑定。默认会自动合并本地和云端记录，可在下方关闭自动同步。令牌不会写入进度文件。
            </li>
          </ol>
        </details>
        <label
          >私有仓库<input
            :value="repo"
            @input="address"
            placeholder="用户名/MaoGai-Data"
        /></label>
        <label
          >分支<input v-model="branch" placeholder="自动识别默认分支"
        /></label>
        <label
          >{{ label }} 访问令牌<input
            type="password"
            autocomplete="off"
            v-model="token"
            :placeholder="
              platform === 'github' ? 'github_pat_…' : 'Gitee 私人令牌'
            "
        /></label>
        <p>
          绑定后{{ b.auto && b.start ? "立即智能同步，" : ""
          }}{{
            b.auto ? "每 " + b.minutes + " 分钟检查一次" : "仅手动同步"
          }}。测试连接只读。
        </p>
        <div class="flex">
          <button @click="bind(true)">测试连接</button
          ><button class="primary" @click="bind()">绑定并检查</button>
        </div>
      </template>
      <details v-if="b.repo" :open="!!b.vault && !unlocked">
        <summary>
          {{ b.vault ? "解锁本地令牌" : "可选 · 加密记住令牌" }}
        </summary>
        <p>
          令牌仅在本页使用。可用本地密码加密保存在此浏览器，刷新后需重新解锁。
        </p>
        <input
          type="password"
          autocomplete="new-password"
          placeholder="本地密码（至少 10 个字符）"
          v-model="password"
        />
        <button v-if="b.vault" @click="vault(false)">解锁并检查</button>
        <button v-else :disabled="!unlocked || editing" @click="vault(true)">
          加密保存
        </button>
        <button v-if="b.vault" @click="clear">删除凭据</button>
      </details>
      <button v-if="unlocked" class="primary full" @click="run()">
        <RefreshCw />智能同步
      </button>
      <label><input type="checkbox" v-model="b.auto" /> 启用自动同步</label>
      <template v-if="b.auto">
        <label
          >同步间隔
          <select
            :value="
              custom || !intervals.includes(b.minutes) ? 'custom' : b.minutes
            "
            @change="
              custom = $event.target.value === 'custom';
              if (!custom) b.minutes = Number($event.target.value);
            "
          >
            <option v-for="n in intervals" :value="n">每 {{ n }} 分钟</option>
            <option value="custom">自定义</option>
          </select>
          <template v-if="custom || !intervals.includes(b.minutes)">
            <input
              type="number"
              min="1"
              max="1440"
              :value="b.minutes"
              @change="
                b.minutes = Math.min(
                  1440,
                  Math.max(1, Math.floor(Number($event.target.value) || 5)),
                );
                $event.target.value = b.minutes;
              "
            />
            分钟</template
          ></label
        >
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
      <div v-if="b.repo" class="flex">
        <button
          v-if="unlocked"
          @click="
            lock();
            select(platform);
          "
        >
          锁定并修改绑定</button
        ><button @click="unlink">解除绑定</button>
      </div>
      <h3>本地备份</h3>
      <div class="flex">
        <button @click="download">导出 JSON</button
        ><select v-model="policy">
          <option>合并</option>
          <option>覆盖</option></select
        ><button @click="$refs.file.click()">导入 JSON</button
        ><button @click="undo">恢复上次备份</button>
      </div>
      <input hidden type="file" ref="file" accept=".json" @change="upload" />
    </fieldset>
  </div>
</template>
