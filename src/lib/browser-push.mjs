export async function browserDeadline(promise, milliseconds, message) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createPushSubscriber({ timeout = 25000 } = {}) {
  let pending = null;
  return function subscribe(manager, options) {
    if (!pending) {
      const request = Promise.resolve().then(() => manager.subscribe(options));
      pending = request;
      const finished = () => {
        if (pending === request) pending = null;
      };
      request.then(finished, finished);
    }
    // A browser subscription cannot be cancelled. Share the outstanding task
    // on retry; a late result is registered with our backend only after a new
    // explicit attempt. No account or notification is enabled by a timeout.
    return browserDeadline(
      pending,
      timeout,
      "Your browser’s notification service is taking longer to connect. Please try again in a moment.",
    );
  };
}
