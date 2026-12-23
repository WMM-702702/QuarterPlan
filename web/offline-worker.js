// The site builder prepends a content-specific release ID and a list of public files.
// No POST data, imported plans or other projects on the same origin are cached.
const prefix = "quarterplan:" + self.registration.scope + "|";
const cacheName = prefix + release.id;
const home = new URL(self.registration.scope);
const files = new Map(
  Object.entries(release.files).map(([name, hash]) => [new URL(name, home).href, hash]),
);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const all = Array.from(files.keys()),
        cache = await caches.open(cacheName);
      const listeners = (
        await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      ).filter((client) => client.url.startsWith(home.href));
      let done = 0,
        cursor = 0,
        failed = false;
      const download = async () => {
        while (!failed && cursor < all.length) {
          const address = all[cursor++];
          const response = await fetch(address, {
            cache: "reload",
            credentials: "omit",
            integrity: files.get(address),
          });
          if (!response.ok || response.redirected) throw new Error("Offline resource missing");
          await cache.put(address, response);
          done++;
          for (const listener of listeners) {
            listener.postMessage({ type: "qp-cache", done, total: all.length });
          }
        }
      };
      const workers = Array.from({ length: 4 }, () =>
        download().catch((error) => {
          failed = true;
          throw error;
        }),
      );
      await Promise.allSettled(workers);
      if (failed || done !== all.length) {
        await caches.delete(cacheName);
        throw new Error("Offline install incomplete");
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const versions = await caches.keys();
      await Promise.all(
        versions.filter((k) => k.startsWith(prefix) && k !== cacheName).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== home.origin) return;
  if (
    request.mode === "navigate" &&
    (url.pathname === home.pathname || url.pathname === home.pathname + "index.html")
  ) {
    url.pathname = home.pathname + "index.html";
    url.search = "";
  }
  url.hash = "";
  if (!files.has(url.href)) return;
  event.respondWith(caches.match(url.href, { cacheName }).then((hit) => hit || fetch(request)));
});
