import test from "node:test";
import assert from "node:assert/strict";
import { retryStatusInUserSystemd } from "../scripts/prod-status-systemd.js";

test("prod status retries EACCES in a same-user systemd unit", () => {
  let invocation;
  const status = retryStatusInUserSystemd({
    error: Object.assign(new Error("denied"), { code: "EACCES" }),
    action: "check",
    cwd: "/home/oscar/projects/matrik",
    scriptPath: "/home/oscar/projects/matrik/scripts/production-status.js",
    nodePath: "/usr/bin/node",
    pathEnv: "/usr/bin:/bin",
    spawn(...args) {
      invocation = args;
      return { status: 0 };
    },
  });

  assert.equal(status, 0);
  assert.equal(invocation[0], "systemd-run");
  assert.ok(invocation[1].includes("--user"));
  assert.ok(invocation[1].includes("--pipe"));
  assert.ok(invocation[1].includes("--wait"));
  assert.ok(invocation[1].includes("--collect"));
  assert.ok(invocation[1].includes("--property=WorkingDirectory=/home/oscar/projects/matrik"));
  assert.ok(invocation[1].includes("--setenv=MATRIK_PROD_STATUS_SYSTEMD=1"));
  assert.equal(invocation[2].stdio, "inherit");
  assert.ok(!invocation[1].some((arg) => ["sudo", "--system", "--uid", "--privileged"].includes(arg)));
});

test("prod status does not retry unrelated or repeated permission errors", () => {
  const error = Object.assign(new Error("denied"), { code: "EACCES" });
  const spawn = () => { throw new Error("must not spawn"); };

  assert.equal(retryStatusInUserSystemd({ error: new Error("missing"), action: "status", cwd: "/tmp", scriptPath: "/tmp/status.js", spawn }), null);
  assert.equal(retryStatusInUserSystemd({ error, action: "status", cwd: "/tmp", scriptPath: "/tmp/status.js", alreadyRetried: true, spawn }), null);
});
