let pending = 0;
let error = "";
let retry = null;
const listeners = new Set();

const notify = () => {
  for (const listener of listeners)
    listener({ pending, error, retryable: Boolean(retry) });
};

export function subscribeSync(listener) {
  listeners.add(listener);
  listener({ pending, error, retryable: Boolean(retry) });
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
    if (failure) {
      error = String(failure.message || failure);
      retry = retryAction;
    }
    notify();
  };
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
