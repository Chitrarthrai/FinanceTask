import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
