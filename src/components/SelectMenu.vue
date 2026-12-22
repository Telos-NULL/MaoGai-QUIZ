<script setup>
import { computed, ref, nextTick } from "vue";
import { ChevronDown, Check, X } from "@lucide/vue";
import { showLayer, closeLayer } from "../navigation";
defineOptions({ inheritAttrs: false });
const props = defineProps({
  title: String,
  modelValue: [String, Number],
  options: Array,
  placeholder: String,
  minutes: Boolean,
});
const emit = defineEmits(["update:modelValue"]);
const button = ref(),
  dialog = ref(),
  input = ref(),
  editing = ref(false),
  amount = ref(5);
const choices = computed(() =>
  props.options.map((x) =>
    typeof x === "object"
      ? x
      : { value: x, label: props.minutes ? "每 " + x + " 分钟" : x },
  ),
);
const current = computed(() =>
  choices.value.find((x) => x.value === props.modelValue),
);
function resize() {
  const viewport = window.visualViewport;
  if (!viewport || !dialog.value) return;
  dialog.value.style.setProperty("--available", viewport.height + "px");
  dialog.value.style.setProperty(
    "--keyboard",
    Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px",
  );
}
function open() {
  if (
    !showLayer(() => {
      window.visualViewport?.removeEventListener("resize", resize);
      dialog.value?.close();
      button.value?.focus({ preventScroll: true });
    })
  )
    return;
  editing.value = props.minutes && !current.value;
  amount.value = props.modelValue;
  const box = button.value.getBoundingClientRect();
  const el = dialog.value;
  el.style.setProperty(
    "--left",
    Math.max(12, Math.min(box.left, innerWidth - 348)) + "px",
  );
  el.style.setProperty(
    "--top",
    Math.max(12, Math.min(box.bottom + 6, innerHeight - 440)) + "px",
  );
  resize();
  window.visualViewport?.addEventListener("resize", resize);
  el.showModal();
  nextTick(() => el.querySelector("[aria-pressed=true]")?.focus());
}
function choose(value) {
  closeLayer(() => emit("update:modelValue", value));
}
function edit() {
  editing.value = true;
  nextTick(() => input.value.focus());
}
let start;
function down(e) {
  start = e.touches[0].clientY;
}
function up(e) {
  if (e.changedTouches[0].clientY - start > 55) closeLayer();
}
</script>
<template>
  <button
    type="button"
    ref="button"
    class="picker"
    v-bind="$attrs"
    :aria-label="title + '，' + (current?.label || modelValue || placeholder)"
    aria-haspopup="dialog"
    @click="open"
  >
    <span>{{
      current?.label ||
      (minutes ? "每 " + modelValue + " 分钟" : modelValue || placeholder)
    }}</span
    ><ChevronDown />
  </button>
  <Teleport to="body">
    <dialog
      ref="dialog"
      class="popup sheet"
      :aria-label="title"
      @cancel.prevent="closeLayer()"
      @click.self="closeLayer()"
    >
      <section>
        <div
          class="flex grip"
          @touchstart.passive="down"
          @touchend.passive="up"
        >
          <h3>{{ title }}</h3>
          <button class="end" aria-label="关闭" @click="closeLayer()">
            <X />
          </button>
        </div>
        <div class="choices">
          <button
            v-for="x in choices"
            :key="x.value"
            :aria-pressed="modelValue === x.value"
            :class="{ selected: modelValue === x.value }"
            @click="choose(x.value)"
          >
            {{ x.label }}<Check v-if="modelValue === x.value" class="end" />
          </button>
          <button v-if="minutes" :class="{ selected: !current }" @click="edit">
            自定义时间<Check v-if="!current" class="end" />
          </button>
        </div>
        <div v-if="editing" class="flex">
          <input
            ref="input"
            type="number"
            inputmode="numeric"
            aria-label="自定义分钟数"
            min="1"
            max="1440"
            v-model.number="amount"
          />分钟
          <button
            class="primary end"
            :disabled="!Number.isInteger(amount) || amount < 1 || amount > 1440"
            @click="choose(amount)"
          >
            确定</button
          ><small>可设置 1 至 1440 分钟</small>
        </div>
        <button class="cancel" @click="closeLayer()">取消</button>
      </section>
    </dialog>
  </Teleport>
</template>
