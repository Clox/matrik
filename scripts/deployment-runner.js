import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDeploymentRunnerCore, runnerError } from "./deployment-runner-core.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const socketPath = process.env.MATRIK_DEPLOYMENT_SOCKET ||
  path.join(os.homedir(), ".local", "share", "matrik-production", "runner.sock");
const maxRequestBytes = 16 * 1024;

function send(socket, value) {
  socket.end(`${JSON.stringify(value)}\n`);
}

function keysOnly(value, allowed) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function createDeploymentRunnerServer({ core, socketPath: address = socketPath, fsApi = fs } = {}) {
  const server = net.createServer((socket) => {
    let buffer = "";
    let finished = false;
    const fail = (error) => {
      if (finished) return;
      finished = true;
      send(socket, { ok: false, ...runnerError(error) });
    };
    socket.setTimeout(30_000, () => fail(Object.assign(new Error("Begäran tog för lång tid."), { status: 408 })));
    socket.on("data", async (part) => {
      if (finished) return;
      buffer += part.toString("utf8");
      if (Buffer.byteLength(buffer) > maxRequestBytes)
        return fail(Object.assign(new Error("Begäran överskred storleksgränsen."), { status: 413 }));
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      finished = true;
      socket.pause();
      try {
        if (buffer.slice(newline + 1).trim()) throw Object.assign(new Error("Endast en begäran per anslutning tillåts."), { status: 400 });
        const request = JSON.parse(buffer.slice(0, newline));
        if (!request || typeof request !== "object" || Array.isArray(request) ||
            typeof request.accountId !== "string" || !request.accountId || request.accountId.length > 128)
          throw Object.assign(new Error("Begäran saknar giltig kontoreferens."), { status: 400 });
        let value;
        if (request.op === "status" && keysOnly(request, ["op", "accountId"])) value = await core.status(request.accountId);
        else if (request.op === "job" && keysOnly(request, ["op", "accountId", "id"])) value = await core.job(request.accountId, request.id);
        else if (request.op === "start" && keysOnly(request, ["op", "accountId", "target", "confirmedTarget", "requestId"])) {
          value = await core.start(request.accountId, request);
        } else throw Object.assign(new Error("Begäran är inte tillåten."), { status: 400 });
        send(socket, { ok: true, value });
      } catch (error) {
        send(socket, { ok: false, ...runnerError(error) });
      }
    });
    socket.on("error", () => {});
  });

  return {
    server,
    async listen() {
      if (process.platform !== "linux") throw new Error("Den lokala driftsättningskomponenten stöder endast Linux.");
      const directory = path.dirname(address);
      await fsApi.mkdir(directory, { recursive: true, mode: 0o700 });
      const directoryStat = await fsApi.lstat(directory);
      if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || directoryStat.mode & 0o077 ||
          (typeof process.getuid === "function" && directoryStat.uid !== process.getuid()))
        throw new Error("Katalogen för driftuttaget måste vara privat och ägas av driftanvändaren.");
      const existing = await fsApi.lstat(address).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
      if (existing) {
        if (!existing.isSocket() || existing.isSymbolicLink() ||
            (typeof process.getuid === "function" && existing.uid !== process.getuid()))
          throw new Error("Driftuttaget finns redan och kan inte säkert ersättas.");
        const active = await new Promise((resolve) => {
          const probe = net.createConnection(address);
          probe.once("connect", () => { probe.destroy(); resolve(true); });
          probe.once("error", () => resolve(false));
          probe.setTimeout(500, () => { probe.destroy(); resolve(false); });
        });
        if (active) throw new Error("En lokal driftsättningskomponent kör redan.");
        await fsApi.unlink(address);
      }
      const oldMask = process.umask(0o177);
      try {
        await new Promise((resolve, reject) => {
          server.once("error", reject);
          server.listen(address, resolve);
        });
      } finally { process.umask(oldMask); }
      await fsApi.chmod(address, 0o600);
    },
    async close() {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await fsApi.unlink(address).catch((error) => { if (error.code !== "ENOENT") throw error; });
    },
  };
}

async function main() {
  const devHome = process.env.MATRIK_DEV_HOME || path.join(os.homedir(), ".matrik-development");
  const core = createDeploymentRunnerCore({ root, devHome });
  const runner = createDeploymentRunnerServer({ core });
  await runner.listen();
  console.log(`Matrik local deployment runner listening on ${socketPath}`);
  const close = async () => {
    await runner.close();
    process.exit(0);
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => { console.error(String(error?.message || "Driftsättningskomponenten kunde inte starta.")); process.exitCode = 1; });
