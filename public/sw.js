const CACHE_NAME = "dragon-edp-shell-v4";
const PRECACHE_URLS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never intercept API calls or top-level HTML navigations:
  // on iOS Safari, wrapping `request.mode === "navigate"` in `event.respondWith(fetch(request))`
  // can drop/desync HttpOnly session cookies and trigger login redirect loops.
  if (url.pathname.startsWith("/api/") || request.mode === "navigate") return;

  if (
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    // Stale-while-revalidate: trả nhanh từ cache đồng thời cập nhật ngầm bản mới nhất
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response.ok && response.type === "basic") {
                cache.put(request, response.clone()).catch(() => undefined);
              }
              return response;
            })
            .catch(
              () =>
                cached ||
                new Response("", {
                  status: 504,
                  statusText: "Gateway Timeout",
                })
            );
          if (cached) {
            event.waitUntil(networkFetch);
            return cached;
          }
          return networkFetch;
        })
      )
    );
  }
});
