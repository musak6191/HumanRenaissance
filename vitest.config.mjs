import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    include: ["server/Tests/**/*.test.js"],
    setupFiles: ["./server/Tests/setup.js"],
    environment: "node",
    coverage: {
      provider: "v8",
      enabled: true,
      reporter: ["text", "html"],
      include: ["app/**/*.{js,jsx}", "server/**/*.js"],
      exclude: ["server/Tests/**", "**/node_modules/**"],
    },
  },
});
