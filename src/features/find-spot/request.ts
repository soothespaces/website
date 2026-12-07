// "Find me a spot now" asked from outside Home (the welcome tour's last
// step). Home's FindSpot takes the request once it is on screen and runs the
// same search as its own button. In memory only.
//
// A request is only good for a moment: if Home doesn't take it soon (the map
// didn't open, or the person went elsewhere), it lapses instead of opening a
// space out of nowhere later.

/** How long a request waits for Home's button. */
export const FIND_SPOT_REQUEST_TTL_MS = 10_000;

let requestedAt: number | null = null;
const takers = new Set<() => void>();
const watchers = new Set<() => void>();

function pending(): boolean {
  if (requestedAt == null) return false;
  if (Date.now() - requestedAt > FIND_SPOT_REQUEST_TTL_MS) {
    requestedAt = null;
    return false;
  }
  return true;
}

// One taker per request: the first one on screen runs it.
function deliver() {
  for (const take of takers) {
    if (!pending()) return;
    requestedAt = null;
    take();
    return;
  }
}

export function requestFindSpot() {
  requestedAt = Date.now();
  // Watchers clear whatever hides Home's button (a typed search, another
  // panel, Browse all); the taker then runs once it's on screen.
  for (const watch of watchers) watch();
  deliver();
}

export function cancelFindSpotRequest() {
  requestedAt = null;
}

/**
 * Runs `onRequest` for a request made before this call (on the next task, so
 * never inside the caller's render or effect) or after it. Returns the
 * unsubscribe.
 */
export function whenFindSpotRequested(onRequest: () => void): () => void {
  takers.add(onRequest);
  const timer = setTimeout(deliver, 0);
  return () => {
    clearTimeout(timer);
    takers.delete(onRequest);
  };
}

/**
 * Tells `onRequest` that a request is waiting, without taking it: for the
 * map to bring Home's button on screen. Also fires on the next task for a
 * request made before this call.
 */
export function watchFindSpotRequests(onRequest: () => void): () => void {
  watchers.add(onRequest);
  const timer = setTimeout(() => {
    if (pending()) onRequest();
  }, 0);
  return () => {
    clearTimeout(timer);
    watchers.delete(onRequest);
  };
}
