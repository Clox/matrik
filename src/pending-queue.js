export function newestPendingQueue(storedQueue, localQueue) {
  if (!Array.isArray(localQueue?.actions)) return storedQueue;
  if (!Array.isArray(storedQueue?.actions)) return localQueue;
  if ((localQueue.updatedAt || 0) > (storedQueue.updatedAt || 0))
    return localQueue;
  return storedQueue;
}
