import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { defaultStore } from "../src/store/config.ts";

const cli = createRequire(import.meta.url).resolve("expo/bin/cli");
execFileSync(process.execPath, [cli, "export", "--platform", "web", "--output-dir", ".expo/phase4"], {
  stdio: "inherit",
  env: { ...process.env, CI: "1", EXPO_PUBLIC_API_URL: "http://127.0.0.1:4104", EXPO_PUBLIC_STORE_ID: defaultStore.id },
});
execFileSync(process.execPath, ["scripts/measure-web.mjs", ".expo/phase4/client"], {
  stdio: "inherit",
  env: { ...process.env, MAX_WEB_GZIP_BYTES: process.env.MAX_WEB_GZIP_BYTES ?? "350000" },
});
