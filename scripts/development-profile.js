import crypto from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const secret = () => crypto.randomBytes(32).toString("hex");

export function validateProfileName(name) {
  if (typeof name !== "string" || !/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(name))
    throw new Error("Profilnamnet måste vara en kort slug med gemener, siffror och bindestreck.");
  return name;
}

export async function isLocalPortAvailable(port) {
  const server = net.createServer();
  try {
    await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
    return true;
  } catch (error) {
    if (["EADDRINUSE", "EACCES"].includes(error.code)) return false;
    throw error;
  } finally {
    await new Promise(resolve => server.close(() => resolve()));
  }
}

export async function findProfilePorts({ available = isLocalPortAvailable, random = crypto.randomInt } = {}) {
  for (let attempt = 0; attempt < 256; attempt++) {
    const base = random(20000, 48000);
    const ports = [base, base + 1, base + 2, base + 3, base + 4];
    if (ports.every(port => port <= 65535) && (await Promise.all(ports.map(available))).every(Boolean))
      return { dbPort: ports[0], apiPort: ports[1], webPort: ports[2], smtpPort: ports[3], mailPort: ports[4] };
  }
  throw new Error("Kunde inte hitta fem lediga portar för utvecklingsprofilen.");
}

async function ensurePrivateDirectory(directory) {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await fs.lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0)
    throw new Error("Profilkatalogen måste vara en privat vanlig katalog.");
}

export async function createDevelopmentProfile(name, {
  profilesRoot = path.join(os.homedir(), ".matrik-development-worktrees"),
  available = isLocalPortAvailable,
  random = crypto.randomInt,
} = {}) {
  validateProfileName(name);
  await ensurePrivateDirectory(profilesRoot);
  const home = path.join(profilesRoot, name);
  await fs.mkdir(home, { mode: 0o700 });
  try {
    const ports = await findProfilePorts({ available, random });
    const config = { version: 1, environment: "matrik-development", ...ports,
      dbPassword: secret(), appPassword: secret(), inviteSecret: secret() };
    const file = path.join(home, "config.json");
    await fs.writeFile(file, `${JSON.stringify(config, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    await fs.chmod(home, 0o700);
    return { home, ports, file };
  } catch (error) {
    await fs.rm(home, { recursive: true, force: true });
    throw error;
  }
}
