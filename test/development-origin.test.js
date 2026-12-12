import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("DEV accepts only its exact loopback and configured HTTPS origins", () => {
  const source = `
    import { requestOrigin } from "./server/origins.js";
    const hosts = ["127.0.0.1:4184", "127.0.0.1:5184", "lenovard.tailc13527.ts.net:8444", "matrik.se"];
    console.log(JSON.stringify(hosts.map(host => requestOrigin({ get: () => host }))));
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      PORT: "4184",
      MATRIK_ENVIRONMENT: "development",
      MATRIK_DEV_WEB_PORT: "5184",
      MATRIK_HTTPS_ORIGIN: "https://lenovard.tailc13527.ts.net:8444",
      MATRIK_PUBLIC_ORIGIN: "",
    },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [
    "http://127.0.0.1:4184",
    "http://127.0.0.1:5184",
    "https://lenovard.tailc13527.ts.net:8444",
    null,
  ]);
});
