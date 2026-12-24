import { defineConfig } from "vite";
import { SITE_PATH } from "./src/config.js";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
import { execFileSync } from "node:child_process";
function revision() {
  try {
    return (
      process.env.GITHUB_SHA ||
      execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" })
    ).slice(0, 7);
  } catch {
    return "local";
  }
}
export default defineConfig({
  define: { __REVISION__: JSON.stringify(revision()) },
  base: SITE_PATH,
  plugins: [
    vue(),
    VitePWA({
      injectRegister: false,
      manifest: {
        name: "毛概刷题 · 2023版",
        short_name: "毛概刷题",
        theme_color: "#113f39",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,html,svg,webmanifest}"],
      },
    }),
  ],
});
