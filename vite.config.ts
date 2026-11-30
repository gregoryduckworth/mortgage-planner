import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Plans are saved in the browser, so the app is just files. They're linked relatively so the site
// works from GitHub Pages' address (/mortgage-planner/) as well as anywhere else.
export default defineConfig({
  plugins: [react()],
  root: "src/client",
  base: "./",
  build: {
    outDir: "../../dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  test: {
    root: ".",
    include: ["test/**/*.test.ts"],
    restoreMocks: true,
    clearMocks: true,
  },
});
