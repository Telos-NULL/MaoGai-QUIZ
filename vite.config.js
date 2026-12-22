import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  base: "/MaoGai-QUIZ/",
  plugins: [
    vue(),
    VitePWA({
      manifest: {
        name: "毛概刷题 · 2023版",
        short_name: "毛概刷题",
        theme_color: "#113f39",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,svg,webmanifest}"] },
    }),
  ],
});
