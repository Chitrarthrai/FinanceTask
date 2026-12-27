/* global self, caches, fetch, Response, URL */
// Keeps the app's own files, so the page still opens without internet. It never touches the user's data.
const CACHE = "app";
const PAGE = "/";

/** Stores a new page with the files it names, and drops the ones of the version before. */
async function keep(response) {
  const html = await response.text();
  const cache = await caches.open(CACHE);
  const old = await cache.match(PAGE);
  if (old && (await old.text()) === html) return;
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|svg|png|ico|webmanifest))"/g)].map((m) => m[1]);
  const fresh = await Promise.all(files.map(async (f) => [f, await fetch(f)]));
  if (fresh.some(([, r]) => !r.ok)) return;
  for (const request of await cache.keys()) await cache.delete(request);
  await Promise.all(fresh.map(([f, r]) => cache.put(f, r)));
  await cache.put(PAGE, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
}

self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(fetch(PAGE).then(keep)); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Always the newest page when there is a connection.
    e.respondWith(fetch(request).then((r) => {
      if (r.ok && r.headers.get("Content-Type")?.includes("text/html")) e.waitUntil(keep(r.clone()).catch(() => {}));
      return r;
    }, async (error) => { const page = await caches.match(PAGE, { ignoreVary: true }); if (page) return page; throw error; }));
  } else if (url.pathname.startsWith("/assets/")) {
    // Their names change with their content, so a kept one is never out of date.
    e.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit ?? fetch(request).then((r) => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy))); }
      return r;
    })));
  }
});
// From the server, for when no page is open. A page in view shows its own card.
self.addEventListener("push", (e) => {
  const m = e.data.json();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((open) => (!m.always && open.some((c) => c.visibilityState === "visible") ? undefined : self.registration.showNotification(m.title, { body: m.body, tag: m.tag, icon: "/favicon.svg", data: { to: m.to } }))));
});
// A reminder's message brings the open page forward, or opens one.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow(e.notification.data?.to ?? "/"))));
});
