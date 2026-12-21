const CACHE_NAME = "spy-block-v9";
const APP_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=9",
  "./app.js?v=9",
  "./config.js?v=9",
  "./manifest.webmanifest",
  "./assets/icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/spy-logo-v3.png?v=6",
  "./assets/spy-mask.wav?v=9",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function audioRangeResponse(request) {
  const cached = await caches.match(new Request(request.url, { method: "GET" }));
  const response = cached || await fetch(request.url);
  if (!response.ok) return response;

  const range = request.headers.get("range");
  if (!range) return response;

  const bytes = await response.arrayBuffer();
  const match = /bytes=(\d+)-(\d*)/.exec(range);
  if (!match) return new Response(null, { status: 416 });

  const start = Number(match[1]);
  if (start >= bytes.byteLength) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${bytes.byteLength}` },
    });
  }
  const requestedEnd = match[2] ? Number(match[2]) : bytes.byteLength - 1;
  const end = Math.min(requestedEnd, bytes.byteLength - 1);
  const chunk = bytes.slice(start, end + 1);

  return new Response(chunk, {
    status: 206,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Length": String(chunk.byteLength),
      "Content-Range": `bytes ${start}-${end}/${bytes.byteLength}`,
      "Content-Type": response.headers.get("Content-Type") || "audio/wav",
    },
  });
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  if (new URL(event.request.url).pathname.endsWith("/config.js")) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
    return;
  }

  if (event.request.destination === "audio") {
    // Let the origin/CDN handle byte ranges while online. Android media
    // stacks are more reliable with native HTTP range responses. The cached
    // range implementation remains available when the network is unavailable.
    event.respondWith(fetch(event.request).catch(() => audioRangeResponse(event.request)));
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("./index.html")));
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      return response;
    })),
  );
});
