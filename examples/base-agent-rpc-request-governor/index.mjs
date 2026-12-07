/**
 * Create a process-local governor for outbound RPC work.
 *
 * The governor limits active tasks and bounds the number of tasks waiting
 * to start. It does not coordinate limits across processes or providers.
 */
export function createRequestGovernor({
  maxConcurrent = 4,
  maxQueue = 100,
} = {}) {
  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) {
    throw new TypeError("maxConcurrent must be a positive safe integer");
  }
  if (!Number.isSafeInteger(maxQueue) || maxQueue < 0) {
    throw new TypeError("maxQueue must be a non-negative safe integer");
  }

  let active = 0;
  const queue = [];

  function pump() {
    while (active < maxConcurrent && queue.length > 0) {
      const entry = queue.shift();
      active += 1;

      Promise.resolve()
        .then(entry.task)
        .then(entry.resolve, entry.reject)
        .finally(() => {
          active -= 1;
          pump();
        });
    }
  }

  function schedule(task) {
    if (typeof task !== "function") {
      return Promise.reject(new TypeError("task must be a function"));
    }

    if (active >= maxConcurrent && queue.length >= maxQueue) {
      return Promise.reject(
        new Error("RPC request queue is full; retry with backoff"),
      );
    }

    return new Promise((resolve, reject) => {
      queue.push({ task, resolve, reject });
      pump();
    });
  }

  function getStats() {
    return Object.freeze({
      active,
      queued: queue.length,
      maxConcurrent,
      maxQueue,
    });
  }

  return Object.freeze({ schedule, getStats });
}
