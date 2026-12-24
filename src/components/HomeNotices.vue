<script setup>
import { computed, ref } from "vue";
import { CircleAlert, Info, X } from "@lucide/vue";
import { prefs, notify } from "../store.js";
import { config, platform, busy, unlocked, state } from "../sync/engine.js";

const props = defineProps({ restoring: Boolean });
defineEmits(["configure"]);
const warning = computed(() => {
  const current = config.value;
  const other = platform.value === "github" ? "gitee" : "github";
  const connected = (b) => b.mode && b.mode !== "address";
  if (!connected(current)) {
    if (connected(prefs.value.providers[other])) {
      return {
        title:
          "请切换至已绑定的 " +
          (other === "github" ? "GitHub" : "Gitee") +
          " 仓库",
        action: "选择平台",
      };
    }
    return {
      title: "远程仓库未绑定，数据可能丢失",
      detail:
        "新进度仅保存在当前浏览器。清除浏览数据可能丢失记录，建议绑定仓库并同步备份。",
      action: current.mode === "address" ? "补充令牌" : "立即绑定",
    };
  }
  if (props.restoring || busy.value) return null;
  if (!unlocked.value)
    return { title: "仓库已绑定，请解锁后同步", action: "去解锁" };
  if (!current.last) return { title: "仓库已绑定，尚未完成首次同步" };
  if (
    current.dirty &&
    ["需要处理", "等待重试", "离线模式", "写入待确认"].includes(state.value)
  )
    return { title: "同步未确认，部分学习进度可能尚未备份" };
  return null;
});

const url = "https://zzzccchhh.github.io/MaoGai-QUIZ/";
const dismissal = "maogai.edgeTipDismissed";
const ua = navigator.userAgent;
const showEdge = ref(
  /MicroMessenger|QQ\//i.test(ua) || !/\b(?:Edge|Edg|EdgA|EdgiOS)\//i.test(ua),
);
const manual = ref(false);
try {
  if (localStorage.getItem(dismissal)) showEdge.value = false;
} catch {
  /* Storage can be blocked in embedded browsers. */
}
function dismiss() {
  showEdge.value = false;
  try {
    localStorage.setItem(dismissal, "1");
  } catch {
    /* Keep the notice closed for this view. */
  }
}
async function copyLink() {
  try {
    await navigator.clipboard.writeText(url);
    manual.value = false;
    notify("链接已复制，请使用 Edge 浏览器打开");
  } catch {
    manual.value = true;
  }
}
</script>

<template>
  <section v-if="warning" class="home-notice backup-notice">
    <CircleAlert aria-hidden="true" />
    <div>
      <strong>{{ warning.title }}</strong
      ><small v-if="warning.detail">{{ warning.detail }}</small>
    </div>
    <button @click="$emit('configure')">
      {{ warning.action || "查看配置" }}
    </button>
  </section>
  <section v-if="showEdge" class="home-notice edge-notice">
    <Info aria-hidden="true" />
    <div>
      <strong>建议复制链接，用 Edge 打开</strong>
      <small>不同浏览器的本地记录不互通，切换前请先同步或导出备份。</small>
      <label v-if="manual"
        >请手动复制链接<input
          readonly
          :value="url"
          @focus="$event.target.select()"
      /></label>
    </div>
    <button @click="copyLink">复制链接</button>
    <button class="close-tip" aria-label="关闭 Edge 推荐" @click="dismiss">
      <X />
    </button>
  </section>
</template>

<style scoped>
.home-notice {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px 12px;
  padding: 12px 16px;
  margin-bottom: 12px;
  border-radius: 16px;
  line-height: 1.5;
}
.backup-notice {
  color: var(--missed);
  background: var(--missed-bg);
}
.edge-notice {
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  color: #175799;
  background: #e6f1ff;
}
.dark .edge-notice {
  color: #b6d9ff;
  background: #193e5e;
}
small {
  display: block;
  color: inherit;
  font-size: 14px;
}
button {
  background: var(--paper);
  color: inherit;
  min-height: 42px;
}
.close-tip {
  background: transparent;
  padding: 8px;
}
input {
  display: block;
  width: 100%;
  font-size: 16px;
}
@media (max-width: 640px) {
  .home-notice {
    grid-template-columns: auto 1fr auto;
    gap: 6px;
    padding: 12px;
    font-size: 15px;
  }
  .home-notice > svg {
    align-self: start;
    margin-top: 2px;
    width: 18px;
  }
  .home-notice div {
    grid-column: 2/-1;
    min-width: 0;
  }
  .edge-notice strong {
    display: block;
    padding-right: 36px;
  }
  .close-tip {
    grid-column: 3;
    grid-row: 1;
    align-self: start;
    margin: -8px;
  }
  .home-notice div {
    grid-row: 1;
  }
  button:not(.close-tip) {
    grid-column: 2/-1;
    justify-self: end;
    padding: 6px 14px;
  }
}
</style>
