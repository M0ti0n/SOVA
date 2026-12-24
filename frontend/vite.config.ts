import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync } from "node:fs";

// In development the server runs on :8095 and Vite passes /api on to it. The build goes into the server's wwwroot.
export default defineConfig({
  plugins: [react(), {
    // what PDFs without their own fonts, and scans, need to be drawn
    name: "pdf-files",
    apply: "build",
    closeBundle() { for (const d of ["cmaps", "standard_fonts", "wasm", "iccs"]) cpSync(`node_modules/pdfjs-dist/${d}`, `../backend/src/Sova.Api/wwwroot/pdf/${d}`, { recursive: true }); },
  }, {
    // the reader of drawing numbers for the camera: it works on the device, so it is served from here and never from the internet
    name: "ocr-files",
    apply: "build",
    closeBundle() {
      const to = "../backend/src/Sova.Api/wwwroot/ocr", core = "node_modules/tesseract.js-core";
      cpSync("node_modules/tesseract.js/dist/worker.min.js", `${to}/worker.min.js`);
      for (const k of ["lstm", "simd-lstm", "relaxedsimd-lstm"]) cpSync(`${core}/tesseract-core-${k}.wasm.js`, `${to}/tesseract-core-${k}.wasm.js`);
      cpSync("node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", `${to}/eng.traineddata.gz`);
      cpSync("node_modules/tesseract.js/LICENSE.md", `${to}/LICENSE.md`);
    },
  }],
  server: { port: 5174, proxy: { "/api": "http://localhost:8095" } },
  build: { outDir: "../backend/src/Sova.Api/wwwroot", emptyOutDir: true, assetsInlineLimit: 0 },
});
