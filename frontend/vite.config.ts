import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the server runs on :8095 and Vite passes /api on to it. The build goes into the server's wwwroot.
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, proxy: { "/api": "http://localhost:8095" } },
  build: { outDir: "../backend/src/Sova.Api/wwwroot", emptyOutDir: true, assetsInlineLimit: 0 },
});
