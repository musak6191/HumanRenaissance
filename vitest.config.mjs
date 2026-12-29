import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["server/Tests/**/*.test.js"],
    setupFiles: ["./server/Tests/setup.js"],
    environment: "node",
    coverage: {
      provider: "v8",
      enabled: true,
      reporter: ["text", "html"],
      include: ["server/**/*.js"],
      exclude: ["server/Tests/**", "**/node_modules/**", "server/public/**"],
    },
  },
});
