import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  root: "src/client",
  build: { outDir: "../../dist/client", emptyOutDir: true, chunkSizeWarningLimit: 800 },
  server: { proxy: { "/api": "http://localhost:3000" } },
  test: {
    root: ".",
    include: ["test/**/*.test.ts"],
    restoreMocks: true,
    clearMocks: true,
  },
});
