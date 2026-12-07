// Copies MediaPipe's vision engine (WebAssembly) into public/mediapipe so the Studio's
// "Remove background" loads it from this site. Runs after npm install; the copy is not committed.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const to = join(root, "public/mediapipe");
if (!existsSync(from)) process.exit(0);
mkdirSync(to, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(join(from, f), join(to, f));
