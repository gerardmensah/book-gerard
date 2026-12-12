// Copies the on-device screenshot reader into public/ocr so the app serves it itself (no outside CDN).
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/ocr", { recursive: true });
const files = [
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  ...["", "simd-", "relaxedsimd-"].map((v) => [`node_modules/tesseract.js-core/tesseract-core-${v}lstm.wasm.js`, `tesseract-core-${v}lstm.wasm.js`]),
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
];
for (const [from, to] of files) copyFileSync(from, `public/ocr/${to}`);
