<script setup>
import { ref, onMounted } from "vue";
import { question } from "../navigation";
const dialog = ref();
onMounted(() => dialog.value.showModal());
</script>
<template>
  <dialog
    ref="dialog"
    class="popup confirm"
    aria-labelledby="prompt-title"
    @cancel.prevent="question.answer(false)"
    @click.self="question.answer(false)"
  >
    <section>
      <h3 id="prompt-title">请确认操作</h3>
      <p>{{ question.message }}</p>
      <div class="flex">
        <button v-if="question.alternative" @click="question.answer('skip')">
          {{ question.alternative }}
        </button>
        <button autofocus @click="question.answer(false)">取消</button>
        <button
          class="accept"
          :class="question.danger ? 'destructive' : 'primary'"
          @click="question.answer(true)"
        >
          {{ question.action }}
        </button>
      </div>
    </section>
  </dialog>
</template>
