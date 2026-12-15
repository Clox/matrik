import test from "node:test";
import assert from "node:assert/strict";
import { processWorkingDirectory } from "../scripts/process-cwd.js";

test("process cwd uses the direct procfs result when readable", () => {
  const calls = [];
  const result = processWorkingDirectory(123, {
    platform: "linux",
    readlink(value) { calls.push(value); return "/srv/matrik"; },
    spawn() { throw new Error("systemd fallback should not run"); },
  });
  assert.equal(result, "/srv/matrik");
  assert.deepEqual(calls, ["/proc/123/cwd"]);
});

test("deploy and status share a same-user systemd fallback after procfs EACCES", () => {
  let invocation;
  const result = processWorkingDirectory(456, {
    platform: "linux",
    nodePath: "/usr/bin/node",
    readlink() { throw Object.assign(new Error("denied"), { code: "EACCES" }); },
    spawn(...args) { invocation = args; return { status: 0, stdout: "/srv/matrik\n" }; },
  });
  assert.equal(result, "/srv/matrik");
  assert.equal(invocation[0], "systemd-run");
  assert.ok(invocation[1].includes("--user"));
  assert.ok(invocation[1].includes("--pipe"));
  assert.ok(invocation[1].includes("--wait"));
  assert.ok(invocation[1].includes("--collect"));
  assert.ok(invocation[1].includes("--setenv=MATRIK_PROCESS_CWD_PID=456"));
  assert.ok(!invocation[1].some((arg) => ["sudo", "--system", "--uid", "--privileged"].includes(arg)));
});

test("process cwd fails closed for invalid pids, unrelated errors, and unavailable fallback", () => {
  assert.equal(processWorkingDirectory(0, { platform: "linux" }), null);
  const denied = () => { throw Object.assign(new Error("denied"), { code: "EACCES" }); };
  assert.throws(() => processWorkingDirectory(12, {
    platform: "linux", readlink: denied, spawn() { return { status: 1, stdout: "" }; },
  }), /kunde inte verifieras/);
  assert.throws(() => processWorkingDirectory(12, {
    platform: "linux", readlink() { throw Object.assign(new Error("missing"), { code: "ENOENT" }); },
    spawn() { throw new Error("must not retry unrelated errors"); },
  }), { code: "ENOENT" });
});
