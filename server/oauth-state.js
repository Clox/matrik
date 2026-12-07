import crypto from "node:crypto";

const name = "matrik_oauth_state";

export function setStateCookie(response, state, secure) {
  response.setHeader("Set-Cookie", `${name}=${state}; HttpOnly; SameSite=Lax; Path=/auth; Max-Age=600${secure ? "; Secure" : ""}`);
}

export function takeStateCookie(request, response, state, secure) {
  const cookie = request.get("cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
  response.setHeader("Set-Cookie", `${name}=; HttpOnly; SameSite=Lax; Path=/auth; Max-Age=0${secure ? "; Secure" : ""}`);
  if (!/^[a-f0-9]{48}$/.test(state || "") || !/^[a-f0-9]{48}$/.test(cookie || "")) return false;
  return crypto.timingSafeEqual(Buffer.from(state), Buffer.from(cookie));
}
