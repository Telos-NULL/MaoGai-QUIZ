import { shallowRef } from "vue";

// Only indices enter browser history. Page snapshots live in this tab's memory.
const key = Date.now().toString(36);
let index = 0,
  pages = [],
  capture,
  restore,
  guard,
  leaving = false,
  pending = null,
  examTarget = null;
const state = (i, overlay = false) => ({ key, i, overlay });
export const layer = shallowRef(null);
export const question = shallowRef(null);

export function startNavigation(snapshot, show, confirmExit) {
  capture = snapshot;
  restore = show;
  guard = confirmExit;
  history.scrollRestoration = "manual";
  history.replaceState(state(0), "");
  pages = [capture()];
  window.addEventListener("popstate", pop);
  return () => window.removeEventListener("popstate", pop);
}
export function visit(home = false) {
  if (pending || layer.value) return false;
  pages[index] = capture();
  if (home) {
    if (index) {
      // Long sessions may have evicted the oldest browser history entries.
      const steps = Math.min(index, history.length - 1);
      if (steps === index) history.go(-steps);
      else {
        index = 0;
        pages.length = 1;
        history.replaceState(state(0), "");
        restore(pages[0]);
      }
    }
    return false;
  }
  index++;
  pages.length = index;
  history.pushState(state(index), "");
  return true;
}
export function back() {
  if (!pending && (layer.value || index)) history.back();
}
export function showLayer(dismiss) {
  if (layer.value || pending) return false;
  layer.value = dismiss;
  history.pushState(state(index, true), "");
  return true;
}
export function closeLayer(after) {
  if (!layer.value || pending) return;
  pending = () => {
    const dismiss = layer.value;
    layer.value = null;
    dismiss(false);
    after?.();
  };
  history.back();
}
function pop({ state: s }) {
  if (s?.key !== key) return;
  if (examTarget !== null && s.i === index) {
    const target = examTarget;
    examTarget = null;
    ask("暂时退出考试？已保存作答，倒计时将继续。", "暂时退出").then((ok) => {
      if (ok) {
        leaving = true;
        history.go(target - index);
      }
    });
    return;
  }
  if (s.overlay) {
    // A closed menu has no state to replay on Forward.
    if (s.i === index) history.back();
    else history.go(s.i < index ? -1 : 1);
    return;
  }
  if (layer.value) {
    if (pending) {
      const done = pending;
      pending = null;
      done();
    } else {
      const dismiss = layer.value;
      layer.value = null;
      dismiss(true);
    }
    if (s.i === index) return;
  }
  if (s.i === index || !pages[s.i]) return;
  if (!leaving && s.i < index && guard()) {
    // Return to the exam before asking, preserving the original destination.
    examTarget = s.i;
    history.go(index - s.i);
    return;
  }
  leaving = false;
  pages[index] = capture();
  index = s.i;
  restore(pages[index]);
}
export function ask(
  message,
  action = "确认",
  danger = false,
  alternative = "",
) {
  if (layer.value || pending) return Promise.resolve(false);
  return new Promise((resolve) => {
    let accepted = false;
    showLayer(() => {
      question.value = null;
      resolve(accepted);
    });
    question.value = {
      message,
      action,
      danger,
      alternative,
      answer(ok) {
        if (pending) return;
        accepted = ok;
        closeLayer();
      },
    };
  });
}
