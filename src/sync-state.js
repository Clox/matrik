let pending = 0;
let error = "";
let retry = null;
let online = true;
let localPending = 0;
let lastSuccess =
  typeof localStorage === "undefined"
    ? ""
    : localStorage.getItem("matrik.lastServerSync") || "";
const listeners = new Set();

const notify = () => {
  for (const listener of listeners)
    listener({
      pending,
      error,
      retryable: Boolean(retry),
      online,
      localPending,
      lastSuccess,
    });
};

export function subscribeSync(listener) {
  listeners.add(listener);
  listener({
    pending,
    error,
    retryable: Boolean(retry),
    online,
    localPending,
    lastSuccess,
  });
  return () => listeners.delete(listener);
}

export function beginSync(retryAction = null) {
  pending++;
  notify();
  let finished = false;
  return (failure = null) => {
    if (finished) return;
    finished = true;
    pending = Math.max(0, pending - 1);
    if (failure?.deferred) {
      // The local change remains queued while the server is unavailable.
    } else if (failure) {
      error = String(failure.message || failure);
      retry = retryAction;
    } else {
      lastSuccess = new Date().toISOString();
      if (typeof localStorage !== "undefined")
        localStorage.setItem("matrik.lastServerSync", lastSuccess);
    }
    notify();
  };
}

export function setServerOnline(value) {
  online = Boolean(value);
  notify();
}

export function setLocalPending(value) {
  localPending = Math.max(0, value);
  notify();
}

export function clearSyncError() {
  error = "";
  retry = null;
  notify();
}

export function retrySync() {
  if (!retry) return;
  const action = retry;
  clearSyncError();
  void action();
}
