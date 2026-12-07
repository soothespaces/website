// "Find me a spot now" asked from outside Home (the welcome tour's last
// step). Home's FindSpot takes the request once it is on screen and runs the
// same search as its own button. In memory only.

let pending = false;
const listeners = new Set<() => void>();

function deliver() {
  // One taker per request: the first listener wins.
  for (const listener of listeners) {
    if (!pending) return;
    pending = false;
    listener();
  }
}

export function requestFindSpot() {
  pending = true;
  deliver();
}

/**
 * Runs `onRequest` for a request made before this call (on the next task, so
 * never inside the caller's render or effect) or after it. Returns the
 * unsubscribe.
 */
export function whenFindSpotRequested(onRequest: () => void): () => void {
  listeners.add(onRequest);
  const timer = setTimeout(deliver, 0);
  return () => {
    clearTimeout(timer);
    listeners.delete(onRequest);
  };
}
