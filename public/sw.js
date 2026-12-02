const BUILD_ID_PARAM = new URL(self.location.href).searchParams.get("v");
const PLACEHOLDER_BUILD_ID = "__" + "BUILD_ID__";
const STAMPED_BUILD_ID = "__BUILD_ID__";
const BUILD_ID = (
  BUILD_ID_PARAM && BUILD_ID_PARAM !== PLACEHOLDER_BUILD_ID
    ? BUILD_ID_PARAM
    : (STAMPED_BUILD_ID !== PLACEHOLDER_BUILD_ID ? STAMPED_BUILD_ID : "dev")
).replace(/[^a-zA-Z0-9._-]/g, "_");

const SCOPE_PATH = new URL("./", self.location.href).pathname;
const SCOPE_KEY = SCOPE_PATH.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "root";
const APP_CACHE_PREFIX = `einmaleins-app-${SCOPE_KEY}-`;
const APP_CACHE_NAME = `${APP_CACHE_PREFIX}${BUILD_ID}`;
// Einheitlicher Bild-Cache-Name (identisch zu src/startupImages.ts),
// damit Service Worker und Startup-Preloader sich nicht gegenseitig loeschen.
const IMAGE_CACHE_NAME = "einmaleins-images-v2";

const APP_SHELL = [
  "./",
  "./index.html",
  "./einmaleins-icon.svg",
  "./space-theme.css?v=23",
  "./game-layout-tweaks.css?build=__BUILD_ID__",
  "./orientation-lock.css?build=__BUILD_ID__",
  "./result-screen-tweaks.css?build=__BUILD_ID__",
  "./result-screen-tweaks-base.css",
  "./game-feedback.js?build=__BUILD_ID__"
];

const IMAGE_PATH_RE = /\.(?:png|webp|svg|jpe?g|ico)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL.map(async (asset) => {
          const response = await fetch(asset, { cache: "no-store" });
          if (response.ok) {
            await cache.put(asset, response);
          }
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((key) => {
              if (key === APP_CACHE_NAME || key === IMAGE_CACHE_NAME) return false;
              if (key.startsWith(APP_CACHE_PREFIX)) return true;
              // Alte unspezifische App-/Bild-Caches aufraeumen, aber fremde Scopes (z. B. Prod vs. Test) unangetastet lassen
              if (key.startsWith("einmaleins-images-") && key !== IMAGE_CACHE_NAME) return true;
              if (key.startsWith("einmaleins-startup-images")) return true;
              if (
                key.startsWith("einmaleins-app-")
                && !SCOPE_PATH.includes("/test/")
                && !key.includes("-test-")
              ) {
                return true;
              }
              return false;
            })
            .map((key) => caches.delete(key))
        )
      ),
      self.clients.claim()
    ])
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const requestUrl = new URL(event.request.url);
  // Fremde Origins (Firebase/Firestore/Google APIs) niemals abfangen
  if (requestUrl.origin !== self.location.origin) return;

  // version.json immer direkt vom Netzwerk laden (kein Caching)
  if (requestUrl.pathname.endsWith("/version.json")) {
    event.respondWith(fetch(event.request, { cache: "no-store" }));
    return;
  }

  // Bilder: Cache-First im persistenten Bild-Cache
  if (IMAGE_PATH_RE.test(requestUrl.pathname)) {
    event.respondWith(
      caches.open(IMAGE_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;

        const response = await fetch(event.request);
        if (response.ok) {
          const imageCopy = response.clone();
          void cache.put(event.request, imageCopy);
        }
        return response;
      })
    );
    return;
  }

  const isNavigation =
    event.request.mode === "navigate"
    || requestUrl.pathname.endsWith("/index.html");

  // App-Dateien und Navigation: Network-First mit Offline-Fallback
  event.respondWith(
    fetch(event.request, { cache: "no-store" })
      .then((response) => {
        if (response.ok) {
          // Alle Clones synchron VOR return response erstellen (sonst "Response body is already used")
          const copy = response.clone();
          const indexCopy =
            isNavigation && !requestUrl.pathname.endsWith("/highscore.html")
              ? response.clone()
              : null;
          void caches.open(APP_CACHE_NAME).then((cache) => {
            void cache.put(event.request, copy);
            if (indexCopy) {
              void cache.put("./index.html", indexCopy);
            }
          });
        }
        return response;
      })
      .catch(async () => {
        const cache = await caches.open(APP_CACHE_NAME);
        const exactMatch = await cache.match(event.request);
        if (exactMatch) return exactMatch;
        if (isNavigation) {
          const fallback = await cache.match("./index.html");
          if (fallback) return fallback;
        }
        throw new Error("Offline und Ressource nicht im Cache.");
      })
  );
});
