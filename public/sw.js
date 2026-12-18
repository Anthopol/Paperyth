/* Paperyth service worker: installable app, offline reading of opened syntheses, cached audio.
 *
 * - App shell + /offline are precached.
 * - Pages: network first; when offline, the last copy you opened, else /offline.
 * - Your data (GET /api/… for research, syntheses, papers, library, quiz, audio lists): network first,
 *   cached copy when offline, so a synthesis you've opened can be read on the train.
 * - Static build files: cache first (they're content-hashed).
 * - Saved recordings (Supabase Storage audio): cache first, keyed without the signed-URL token.
 * Sign-out sends Clear-Site-Data: "cache", which wipes these caches.
 */
const VERSION = "v1";
const SHELL = `paperyth-shell-${VERSION}`;
const PAGES = `paperyth-pages-${VERSION}`;
const DATA = `paperyth-data-${VERSION}`;
const STATIC = `paperyth-static-${VERSION}`;
const AUDIO = `paperyth-audio-${VERSION}`;
const KEEP = [SHELL, PAGES, DATA, STATIC, AUDIO];

const PRECACHE = ["/offline", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon.svg"];

// Never cached: auth, admin, billing, uploads, live AI steps.
const NO_CACHE_API = /^\/api\/(auth|admin|billing|stt|health|waitlist|me)\b/;
const DATA_API = /^\/api\/(research|syntheses|papers|library|graph|review|quiz|audio|annotations|notifications)\b/;
const PAGE_ROUTES = /^\/(research|library|papers|documents|map|review|settings|r)\b/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("paperyth-") && !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "clear-user-cache") {
    event.waitUntil(Promise.all([PAGES, DATA, AUDIO].map((k) => caches.delete(k))));
  }
});

async function limit(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirst(request, cacheName, max) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok && res.type === "basic" && !res.redirected) {
      cache.put(request, res.clone()).then(() => limit(cacheName, max));
    }
    return res;
  } catch (err) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(request, cacheName, key) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key ?? request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(key ?? request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Saved recordings from Supabase Storage: cache by path (signed tokens change).
  if (url.hostname.endsWith(".supabase.co") && url.pathname.includes("/storage/v1/object/") && url.pathname.includes("/audio/")) {
    if (request.headers.has("range")) return; // let the browser stream ranges itself
    event.respondWith(cacheFirst(request, AUDIO, `${url.origin}${url.pathname}`).catch(() => Response.error()));
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    if (NO_CACHE_API.test(url.pathname) || !DATA_API.test(url.pathname)) return;
    event.respondWith(networkFirst(request, DATA, 300));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (PAGE_ROUTES.test(url.pathname) ? networkFirst(request, PAGES, 60) : fetch(request)).catch(async () => (await caches.match("/offline")) ?? Response.error()),
    );
  }
});
