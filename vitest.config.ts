import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Test-only config, kept separate from vite.config.ts so the production build
// (and the lovable-tagger dev plugin) are untouched.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    restoreMocks: true,
    // framer-motion + user-event interactions are slow in jsdom.
    testTimeout: 20000,
    // Test-only CRM base URL: never a real host, so no test can reach production.
    env: {
      VITE_CRM_API_BASE_URL: "https://crm.test",
    },
  },
});
