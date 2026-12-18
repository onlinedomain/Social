/*
 * sw.js — Service worker : met l'app en cache pour qu'elle marche hors-ligne.
 * Stratégie : réseau d'abord (pour avoir les mises à jour), cache en secours.
 */
const CACHE_NAME = "social-v4";
const APP_FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/social.css",
  "js/model.js",
  "js/photos.js",
  "js/store.js",
  "js/graph.js",
  "js/ui.js",
  "js/app.js",
  "vendor/cytoscape.min.js",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

self.addEventListener("install", function (evt) {
  evt.waitUntil(caches.open(CACHE_NAME).then(function (cache) { return cache.addAll(APP_FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (evt) {
  evt.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (evt) {
  if (evt.request.method !== "GET" || new URL(evt.request.url).origin !== self.location.origin) return;
  evt.respondWith(
    fetch(evt.request).then(function (response) {
      const copy = response.clone();
      if (response.ok) caches.open(CACHE_NAME).then(function (cache) { cache.put(evt.request, copy); });
      return response;
    }).catch(function () {
      return caches.match(evt.request, { ignoreSearch: true }).then(function (hit) { return hit || caches.match("index.html"); });
    })
  );
});
