import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const root = process.argv[2] ?? ".expo/phase1/client";
const files = readdirSync(root, { recursive: true }).filter(name => name.endsWith(".js"));
if (!files.length) throw new Error("No JavaScript bundles found");
let total = 0;
for (const file of files) {
  const bytes = gzipSync(readFileSync(join(root, file))).length;
  console.log(file, bytes);
  total += bytes;
}
console.log("All client JS, gzip bytes", total);
if (process.env.MAX_WEB_GZIP_BYTES && total > Number(process.env.MAX_WEB_GZIP_BYTES)) {
  throw new Error("Web bundle exceeded budget");
}
