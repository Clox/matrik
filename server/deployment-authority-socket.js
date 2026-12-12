import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";

const maxRequestBytes = 16 * 1024;

function send(socket, value) { socket.end(`${JSON.stringify(value)}\n`); }
function allowedKeys(value, keys) { return Object.keys(value).every((key) => keys.includes(key)); }
function safeError(error) {
  const message = String(error?.message || "Driftsättningsauktoriteten avvisade begäran.");
  return { status: Number.isInteger(error?.status) ? error.status : 503,
    error: message.length > 240 ? `${message.slice(0, 237)}…` : message };
}

export function createDeploymentAuthoritySocketServer({ authority, socketPath, groupId = null,
  socketMode = 0o660, fsApi = fs } = {}) {
  if (!authority || typeof authority.status !== "function" || typeof authority.propose !== "function" || !socketPath)
    throw new Error("Begäransuttaget kräver en separat driftsättningsauktoritet.");
  const server = net.createServer((socket) => {
    let buffer = "";
    let handled = false;
    socket.setTimeout(15_000, () => {
      if (!handled) { handled = true; send(socket, { ok: false, ...safeError(Object.assign(new Error("Begäran tog för lång tid."), { status: 408 })) }); }
    });
    socket.on("data", async (part) => {
      if (handled) return;
      buffer += part.toString("utf8");
      if (Buffer.byteLength(buffer) > maxRequestBytes) {
        handled = true;
        send(socket, { ok: false, ...safeError(Object.assign(new Error("Begäran överskred storleksgränsen."), { status: 413 })) });
        return;
      }
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      handled = true;
      try {
        if (buffer.slice(newline + 1).trim()) throw Object.assign(new Error("Endast en begäran per anslutning tillåts."), { status: 400 });
        const request = JSON.parse(buffer.slice(0, newline));
        if (!request || typeof request !== "object" || Array.isArray(request))
          throw Object.assign(new Error("Begäran är ogiltig."), { status: 400 });
        let value;
        if (request.op === "status" && allowedKeys(request, ["op"])) value = await authority.status();
        else if (request.op === "propose" && allowedKeys(request, ["op", "revision"])) value = await authority.propose(request.revision);
        else throw Object.assign(new Error("Endast lässtatus och en målrevision kan begäras från DEV."), { status: 400 });
        send(socket, { ok: true, value });
      } catch (error) { send(socket, { ok: false, ...safeError(error) }); }
    });
    socket.on("error", () => {});
  });
  return {
    server,
    async listen() {
      if (process.platform !== "linux") throw new Error("Driftsättningsuttaget stöder endast Linux.");
      const parent = path.dirname(socketPath);
      const parentStat = await fsApi.lstat(parent);
      if (!parentStat.isDirectory() || parentStat.isSymbolicLink() ||
          (typeof process.getuid === "function" && parentStat.uid !== process.getuid()))
        throw new Error("Uttagets katalog måste vara vanlig och ägd av driftidentiteten.");
      const existing = await fsApi.lstat(socketPath).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
      if (existing) throw new Error("Driftsättningsuttaget finns redan och får inte ersättas automatiskt.");
      const oldMask = process.umask(0o117);
      try { await new Promise((resolve, reject) => { server.once("error", reject); server.listen(socketPath, resolve); }); }
      finally { process.umask(oldMask); }
      if (groupId !== null) await fsApi.chown(socketPath, typeof process.getuid === "function" ? process.getuid() : 0, groupId);
      await fsApi.chmod(socketPath, socketMode);
    },
    async close() {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      await fsApi.unlink(socketPath).catch((error) => { if (error.code !== "ENOENT") throw error; });
    },
  };
}
