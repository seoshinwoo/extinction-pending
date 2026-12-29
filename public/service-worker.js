self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Always load the current deployment. Provide a retry page when offline.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;

  event.respondWith(fetch(event.request).catch(() => new Response(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Extinction Pending</title>
    <style>body { background: #0a151c; color: #fff3df; font: 1rem system-ui, sans-serif; text-align: center; padding: 24px; } a { color: #ffaf61; }</style>
  </head>
  <body>
    <h1>Extinction Pending</h1>
    <p>Connect to the internet to play.</p>
    <a href="./">Try again</a>
  </body>
</html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
