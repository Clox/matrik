export const LAST_SUCCESSFUL_LOGIN_METHOD_KEY = "matrik.login.lastSuccessfulMethod.v1";
export const PENDING_LOGIN_METHOD_KEY = "matrik.login.pendingMethod.v1";

const methods = new Set(["email", "google"]);

export function lastSuccessfulLoginMethod(storage) {
  try {
    const target = storage ?? globalThis.localStorage;
    const method = target?.getItem(LAST_SUCCESSFUL_LOGIN_METHOD_KEY);
    return methods.has(method) ? method : null;
  } catch {
    return null;
  }
}

export function rememberSuccessfulLoginMethod(method, storage) {
  if (!methods.has(method)) return false;
  try {
    const target = storage ?? globalThis.localStorage;
    target?.setItem(LAST_SUCCESSFUL_LOGIN_METHOD_KEY, method);
    return Boolean(target);
  } catch {
    return false;
  }
}

export function emailLoginShouldStartExpanded(storage) {
  return lastSuccessfulLoginMethod(storage) === "email";
}

export function beginGoogleLoginAttempt(storage) {
  try {
    const target = storage ?? globalThis.sessionStorage;
    target?.setItem(PENDING_LOGIN_METHOD_KEY, "google");
  } catch {}
}

export function clearPendingLoginMethod(storage) {
  try {
    const target = storage ?? globalThis.sessionStorage;
    target?.removeItem(PENDING_LOGIN_METHOD_KEY);
  } catch {}
}

export function completePendingLoginMethodAfterSuccess(
  authenticated,
  localStorage,
  sessionStorage,
) {
  if (!authenticated) return false;
  try {
    const session = sessionStorage ?? globalThis.sessionStorage;
    if (session?.getItem(PENDING_LOGIN_METHOD_KEY) !== "google") return false;
    const remembered = rememberSuccessfulLoginMethod("google", localStorage);
    clearPendingLoginMethod(session);
    return remembered;
  } catch {
    return false;
  }
}
