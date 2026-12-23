import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  worker: { format: "es" },
  plugins: [react()],
  optimizeDeps: { include: ["read-excel-file/web-worker"] },
  build: {
    license: { fileName: "THIRD-PARTY.md" },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/react-dom/") || id.includes("/react/") || id.includes("/scheduler/"))
            return "react";
          if (id.includes("/recharts/") || id.includes("/d3-") || id.includes("/victory-vendor/"))
            return "charts";
        },
      },
    },
  },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
