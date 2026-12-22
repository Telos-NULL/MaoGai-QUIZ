import { ref, watch, nextTick, onUnmounted } from "vue";
import { prefs, ready } from "./store";
import { Sun, Moon, Contrast } from "@lucide/vue";

export const themes = [
  { id: "light", label: "浅色", icon: Sun },
  { id: "dark", label: "深色", icon: Moon },
  { id: "system", label: "跟随系统", icon: Contrast },
];

export function useTheme() {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const dark = ref(root.classList.contains("dark"));
  const hint = ref("");
  let transition,
    sequence = 0,
    queued,
    hintTimer,
    fadeTimer;
  function paint(next) {
    dark.value = next;
    root.classList.toggle("dark", next);
    root.style.removeProperty("background-color");
    root.style.removeProperty("color-scheme");
    document.querySelector('meta[name="theme-color"]').content = next
      ? "#192c2b"
      : "#ffffff";
  }
  function reset() {
    sequence++;
    queued = null;
    transition?.skipTransition();
    transition = null;
    clearTimeout(fadeTimer);
    delete root.dataset.themeFx;
  }
  function render(event, initial = false) {
    if (!ready.value) return;
    const mode = prefs.value.themeMode;
    const next = mode === "system" ? system.matches : mode === "dark";
    const animate =
      !initial &&
      prefs.value.themeAnimation &&
      !reduce.matches &&
      !document.hidden;
    let origin = null;
    if (event) {
      const r = event.currentTarget.getBoundingClientRect();
      origin = {
        x: event.detail ? event.clientX : r.left + r.width / 2,
        y: event.detail ? event.clientY : r.top + r.height / 2,
      };
    }
    if (initial || event) {
      try {
        localStorage.setItem("MaoGai-QUIZ:theme", mode);
      } catch {
        /* IndexedDB remains authoritative. */
      }
    }
    if (event) {
      clearTimeout(hintTimer);
      hint.value = "";
      const show = () => {
        hint.value =
          mode === "system"
            ? "已跟随系统（当前" + (next ? "深色" : "浅色") + "）"
            : "已切换至" + (next ? "深色" : "浅色") + "模式";
        hintTimer = setTimeout(() => (hint.value = ""), 1200);
      };
      if (animate && (next !== dark.value || transition))
        hintTimer = setTimeout(show, 300);
      else show();
    }
    if (!animate) {
      reset();
      paint(next);
      return;
    }
    // Persist every click, but let the visible wave finish before changing direction.
    if (transition) {
      queued = { next, origin };
      return;
    }
    start(next, origin);
  }
  function start(next, origin) {
    if (next === dark.value) return;
    reset();
    const id = sequence;
    if (!document.startViewTransition) {
      root.dataset.themeFx = "fallback";
      void root.offsetWidth;
      paint(next);
      fadeTimer = setTimeout(reset, 260);
      return;
    }
    if (
      !CSS.registerProperty ||
      !CSS.supports("mask-image", "radial-gradient(black,transparent)")
    )
      origin = null;
    if (origin) {
      const { x, y } = origin;
      const radius = Math.ceil(
        Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)),
      );
      const feather = Math.round(Math.min(100, Math.max(60, radius * 0.09)));
      const duration = Math.round(
        (next ? 600 : 550) * Math.min(1.1, Math.max(0.9, radius / 860)),
      );
      root.style.setProperty("--theme-origin", x + "px " + y + "px");
      root.style.setProperty("--theme-edge", feather + "px");
      root.style.setProperty("--theme-limit", radius + feather + "px");
      root.style.setProperty("--theme-time", duration + "ms");
    }
    root.dataset.themeFx = origin ? (next ? "expand" : "shrink") : "fade";
    // A skipped transition may still invoke its callback after the next click.
    const apply = () => {
      if (sequence === id) paint(next);
    };
    try {
      transition = document.startViewTransition(async () => {
        apply();
        await nextTick();
      });
      transition.ready.catch(apply);
      transition.finished.catch(apply).then(() => {
        if (sequence === id) {
          transition = null;
          delete root.dataset.themeFx;
          const pending = queued;
          queued = null;
          if (pending) start(pending.next, pending.origin);
        }
      });
    } catch {
      apply();
      reset();
    }
  }
  function chooseTheme(mode, event) {
    if (mode === prefs.value.themeMode) return;
    prefs.value.themeMode = mode;
    render(event);
  }
  function cycleTheme(event) {
    const i = themes.findIndex((t) => t.id === prefs.value.themeMode);
    chooseTheme(themes[(i + 1) % themes.length].id, event);
  }
  function refresh() {
    if (
      !document.hidden &&
      prefs.value.themeMode === "system" &&
      (transition || system.matches !== dark.value)
    )
      render();
  }
  function motionChanged() {
    if (reduce.matches || !prefs.value.themeAnimation) render(null, true);
  }
  watch(ready, () => render(null, true), { flush: "sync", immediate: true });
  watch(() => prefs.value.themeAnimation, motionChanged);
  system.addEventListener("change", refresh);
  reduce.addEventListener("change", motionChanged);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
  onUnmounted(() => {
    reset();
    clearTimeout(hintTimer);
    system.removeEventListener("change", refresh);
    reduce.removeEventListener("change", motionChanged);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("pageshow", refresh);
  });
  return { dark, hint, chooseTheme, cycleTheme };
}
