/* Blackout PWA — bulletproof cache-first service worker for instant Airplane Mode launch */
const VERSION = "blackout-site-v6";
const PRECACHE = [
  "./",
  "./index.html",
  "./app.html",
  "./styles.css",
  "./app.js",
  "./app-ui.css",
  "./app-ui.js",
  "./maps-engine.js",
  "./manifest.json",
  "./assets/favicon.svg",
  "./assets/apple-touch-icon.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/icon-maskable-512.png",
  "./assets/blackout-app.png",
  "./assets/fonts/Geist.ttf",
  "./assets/fonts/GeistMono.ttf",
  "./vendor/wllama/index.min.js",
  "./vendor/wllama/wllama.wasm",
  "./vendor/wllama/wllama-compat.wasm"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(PRECACHE.map((p) => new URL(p, self.registration.scope).href)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("blackout-site-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigations: cache-first (stale-while-revalidate) for instant Airplane Mode launch
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const isApp = url.pathname.endsWith("/app.html");
      const targetUrl = new URL(isApp ? "./app.html" : "./index.html", self.registration.scope).href;
      const cached = await cache.match(req, { ignoreSearch: true }) || await cache.match(targetUrl, { ignoreSearch: true });

      const networkPromise = fetch(req).then((res) => {
        if (res && res.ok && res.type === "basic") {
          cache.put(targetUrl, res.clone()).catch(() => {});
        }
        return res;
      }).catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }
      const fresh = await networkPromise;
      if (fresh) return fresh;
      return (await cache.match(new URL("./app.html", self.registration.scope).href)) ||
             (await cache.match(new URL("./index.html", self.registration.scope).href)) ||
             new Response("Offline", { status: 503 });
    })());
    return;
  }

  // Same-origin assets: cache-first (stale-while-revalidate)
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    const networkPromise = fetch(req).then((res) => {
      if (res && res.ok && res.type === "basic") {
        cache.put(req, res.clone()).catch(() => {});
      }
      return res;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(networkPromise);
      return cached;
    }
    const fresh = await networkPromise;
    return fresh || new Response("", { status: 504 });
  })());
});
