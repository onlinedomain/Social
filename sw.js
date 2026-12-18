/*
 * sw.js — Service worker : met l'app en cache pour qu'elle marche hors-ligne.
 * Stratégie : réseau d'abord en revalidant toujours auprès du serveur (cache HTTP ignoré),
 * copie locale seulement hors-ligne. Ainsi chaque mise en ligne est visible dès l'ouverture suivante.
 * Changer APP_VERSION à chaque publication force aussi la mise à jour du service worker.
 */
const APP_VERSION = "2026.12.18-11";
const CACHE_NAME = "social-" + APP_VERSION;
const APP_FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/social.css",
  "js/model.js",
  "js/photos.js",
  "js/lock.js",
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
  evt.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
    // cache: "reload" : on télécharge les fichiers frais, jamais la copie du cache HTTP du navigateur
    return cache.addAll(APP_FILES.map(function (url) { return new Request(url, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (evt) {
  evt.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (evt) {
  if (evt.request.method !== "GET" || new URL(evt.request.url).origin !== self.location.origin) return;
  evt.respondWith(
    // cache: "no-cache" : le navigateur redemande toujours au serveur s'il y a du nouveau (réponse 304 légère sinon)
    fetch(evt.request.url, { cache: "no-cache", credentials: "same-origin" }).then(function (response) {
      const copy = response.clone();
      if (response.ok) caches.open(CACHE_NAME).then(function (cache) { cache.put(evt.request, copy); });
      return response;
    }).catch(function () {
      return caches.match(evt.request, { ignoreSearch: true }).then(function (hit) { return hit || caches.match("index.html"); });
    })
  );
});

self.addEventListener("message", function (evt) {
  if (evt.data === "version" && evt.ports[0]) evt.ports[0].postMessage(APP_VERSION);
});
