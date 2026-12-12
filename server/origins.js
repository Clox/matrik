import net from "node:net";

function httpsOrigin(value, name) {
  if (!value) return null;
  const parsed = new URL(value);
  if (parsed.protocol !== "https:" || parsed.pathname !== "/" || parsed.search || parsed.hash)
    throw new Error(`${name} måste vara en ren https-origin.`);
  return parsed.origin;
}

export const publicOrigin = httpsOrigin(process.env.MATRIK_PUBLIC_ORIGIN, "MATRIK_PUBLIC_ORIGIN");
export const privateOrigin = httpsOrigin(process.env.MATRIK_HTTPS_ORIGIN, "MATRIK_HTTPS_ORIGIN");
const port = Number(process.env.PORT || 4173);
const developmentWebPort = process.env.MATRIK_ENVIRONMENT === "development"
  ? Number(process.env.MATRIK_DEV_WEB_PORT || 0)
  : 0;

export function requestOrigin(request) {
  const host = request.get("host");
  if (publicOrigin && host === new URL(publicOrigin).host) return publicOrigin;
  if (privateOrigin && host === new URL(privateOrigin).host) return privateOrigin;
  if (developmentWebPort &&
      (host === `127.0.0.1:${developmentWebPort}` || host === `localhost:${developmentWebPort}`))
    return `http://${host}`;
  if (host === `127.0.0.1:${port}` || host === `localhost:${port}`)
    return `http://${host}`;
  return null;
}

export function clientIp(request) {
  const forwarded = request.get("cf-connecting-ip");
  const peer = request.socket.remoteAddress;
  if (requestOrigin(request) === publicOrigin && publicOrigin &&
      (peer === "127.0.0.1" || peer === "::1" || peer === "::ffff:127.0.0.1") &&
      forwarded && net.isIP(forwarded)) return forwarded;
  return peer || "unknown";
}
