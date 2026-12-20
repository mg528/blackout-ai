/* Blackout PWA — network-first HTML for fresh pages, cache-first assets for Airplane Mode */
const VERSION = "blackout-site-v10";
const PRECACHE = [
  "./",
  "./index.html",
  "./app.html",
  "./styles.css",
  "./app.js",
  "./app-ui.css",
  "./app-ui.js",
  "./maps-engine.js",
  "./maps-offline.js",
  "./data/places-40k.json",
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
  "./vendor/wllama/wllama-compat.wasm",
  "./vision-offline.js",
  "./vendor/vision/ort.wasm.min.js",
  "./vendor/vision/ort-wasm-simd-threaded.mjs",
  "./vendor/vision/ort-wasm-simd-threaded.wasm",
  "./vendor/vision/mobilenetv2-12-int8.onnx",
  "./vendor/vision/imagenet-labels.json"
];

function isHtmlRequest(req, url) {
  if (req.mode === "navigate") return true;
  const path = url.pathname;
  return path.endsWith("/") || path.endsWith("/index.html") || path.endsWith("/app.html") || path.endsWith("index.html") || path.endsWith("app.html");
}

function htmlCacheKey(url) {
  const path = url.pathname;
  const isApp = path.endsWith("/app.html") || path.endsWith("app.html");
  return new URL(isApp ? "./app.html" : "./index.html", self.registration.scope).href;
}

async function matchHtml(cache, req, key) {
  return (await cache.match(req, { ignoreSearch: true })) ||
         (await cache.match(key, { ignoreSearch: true })) ||
         (await cache.match(new URL("./index.html", self.registration.scope).href, { ignoreSearch: true })) ||
         (await cache.match(new URL("./app.html", self.registration.scope).href, { ignoreSearch: true }));
}

async function networkFirstHtml(req, url) {
  const cache = await caches.open(VERSION);
  const key = htmlCacheKey(url);
  try {
    const fresh = await fetch(req.url, {
      cache: "no-cache",
      credentials: "same-origin",
      redirect: "follow"
    });
    if (fresh && fresh.ok && (fresh.type === "basic" || fresh.type === "default")) {
      cache.put(key, fresh.clone()).catch(() => {});
      if (req.url !== key) cache.put(req.url, fresh.clone()).catch(() => {});
    }
    if (fresh) return fresh;
  } catch (_) {}
  return (await matchHtml(cache, req, key)) || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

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

  if (isHtmlRequest(req, url)) {
    event.respondWith(networkFirstHtml(req, url));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok && fresh.type === "basic") {
        cache.put(req, fresh.clone()).catch(() => {});
      }
      return fresh || new Response("", { status: 504 });
    } catch (_) {
      return new Response("", { status: 504 });
    }
  })());
});
