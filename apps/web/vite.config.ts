import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** Names the code of every page in index.html: the browser fetches it when it has nothing else to do, and the service worker keeps it for use without internet. */
const namePages: Plugin = {
  name: "name-pages",
  transformIndexHtml: {
    order: "post",
    handler: (html, { bundle }) => Object.values(bundle ?? {}).filter((f) => f.type === "chunk" && !html.includes(f.fileName)).map((f) => ({ tag: "link", attrs: { rel: "prefetch", as: "script", href: `/${f.fileName}`, crossorigin: true }, injectTo: "head" as const })),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), namePages],
  build: {
    // Inlined assets are data: URLs, which the CSP in vercel.json blocks for fonts.
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // Libraries change rarely, so they cache separately from app code.
        manualChunks: { react: ["react", "react-dom", "react-router-dom"], supabase: ["@supabase/supabase-js"] },
      },
    },
  },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
});
