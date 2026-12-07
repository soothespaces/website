// "Find me a spot now" asked from outside Home (the welcome tour's last
// step). Home's FindSpot takes the request once it is on screen and runs the
// same search as its own button. In memory only.
//
// A request is only good for a while, so it can't open a space out of
// nowhere much later. It waits up to a minute for the map to open (a cold
// load on a slow phone), then the map arms it: from then on Home's button
// has 15 seconds to take it, and if it can't, the map says so.

/** How long a request waits for the map to open. */
export const FIND_SPOT_REQUEST_TTL_MS = 60_000;
/** Once the map is open, how long Home's button has to take it. */
export const FIND_SPOT_ON_MAP_TTL_MS = 15_000;

type Request = { id: number; at: number; armed: boolean };

let request: Request | null = null;
let nextId = 1;
const takers = new Set<() => void>();
const watchers = new Set<() => void>();

function pending(): boolean {
  if (!request) return false;
  const ttl = request.armed ? FIND_SPOT_ON_MAP_TTL_MS : FIND_SPOT_REQUEST_TTL_MS;
  if (Date.now() - request.at > ttl) {
    request = null;
    return false;
  }
  return true;
}

// One taker per request: the first one on screen runs it.
function deliver() {
  for (const take of takers) {
    if (!pending()) return;
    request = null;
    take();
    return;
  }
}

export function requestFindSpot() {
  request = { id: nextId++, at: Date.now(), armed: false };
  // Watchers clear whatever hides Home's button (a typed search, another
  // panel, Browse all); the taker then runs once it's on screen.
  for (const watch of watchers) watch();
  deliver();
}

export function cancelFindSpotRequest() {
  request = null;
}

/**
 * The map is open: start the shorter clock. If the request is still waiting
 * when it runs out, it's dropped and `onExpire` runs, so the map can say
 * what happened instead of doing nothing. Returns the cleanup.
 */
export function armFindSpotRequest(onExpire: () => void): () => void {
  if (!pending() || !request) return () => {};
  const id = request.id;
  request = { ...request, at: Date.now(), armed: true };
  const timer = setTimeout(() => {
    if (request?.id !== id) return;
    request = null;
    onExpire();
  }, FIND_SPOT_ON_MAP_TTL_MS + 1);
  return () => clearTimeout(timer);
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
