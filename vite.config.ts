import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// "pages" mode is the GitHub Pages build: no server, so scenarios are saved in the browser (see
// src/client/storage.ts), and files are linked relatively so the site works from the repository's
// address (/mortgage-planner/) as well as anywhere else.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  root: "src/client",
  base: mode === "pages" ? "./" : "/",
  build: {
    outDir: mode === "pages" ? "../../dist/pages" : "../../dist/client",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  server: { proxy: { "/api": "http://localhost:3000" } },
  test: {
    root: ".",
    include: ["test/**/*.test.ts"],
    restoreMocks: true,
    clearMocks: true,
  },
}));
