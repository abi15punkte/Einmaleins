export const STARTUP_LOADING_ASSET = "Ladebildschirm.webp";

// Kritische UI-Assets fuer sofortigen, ruckelfreien Spielstart
export const CRITICAL_STARTUP_IMAGE_ASSETS = [
  STARTUP_LOADING_ASSET,
  "einmaleins-icon.svg",
  "Querformathinweis.webp",
  "Background.webp",
  "Alien.webp",
  "Tablet3.webp",
  "Stern1.webp",
  "Stern2.webp",
  "Stern3.webp",
  "RahmenB.webp",
  "RahmenS.webp",
  "RahmenG.webp"
] as const;

export const STARTUP_IMAGE_ASSETS = [
  STARTUP_LOADING_ASSET,
  "einmaleins-icon.svg",
  "10.webp",
  "50.webp",
  "100.webp",
  "200.webp",
  "10000.webp",
  "Querformathinweis.webp",
  "Background.webp",
  "Alien.webp",
  ...Array.from({ length: 16 }, (_, index) => `P${index + 1}.webp`),
  ...Array.from({ length: 16 }, (_, index) => `M${index + 1}.webp`),
  "Stern1.webp",
  "Stern2.webp",
  "Stern3.webp",
  "RahmenB.webp",
  "RahmenS.webp",
  "RahmenG.webp",
  "Tablet3.webp"
] as const;

// Einheitlicher Cache-Name (identisch zu public/sw.js)
export const IMAGE_CACHE_NAME = "einmaleins-images-v2";

const MAX_CONCURRENT_CRITICAL = 4;
const MAX_CONCURRENT_BACKGROUND = 2;
const MAX_ATTEMPTS_PER_IMAGE = 2;
const IMAGE_FETCH_TIMEOUT_MS = 8_000;
const CRITICAL_PRELOAD_BUDGET_MS = 10_000;

let backgroundWarmupStarted = false;

function resolveAssetUrls(assets: readonly string[]): string[] {
  const baseUrl = new URL("./", document.baseURI);
  return assets.map((asset) => new URL(asset, baseUrl).href);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function cacheImageBestEffort(cache: Cache, url: string): Promise<boolean> {
  if (await cache.match(url)) return true;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_IMAGE; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fuer ${url}`);
      }
      await cache.put(url, response);
      return true;
    } catch {
      if (attempt < MAX_ATTEMPTS_PER_IMAGE) {
        await wait(400 * attempt);
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  return false;
}

async function runPool(cache: Cache, urls: string[], concurrency: number): Promise<void> {
  if (urls.length === 0) return;

  let nextIndex = 0;
  const worker = async (): Promise<void> => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= urls.length) return;
      await cacheImageBestEffort(cache, urls[index]);
    }
  };

  const count = Math.min(concurrency, urls.length);
  await Promise.all(Array.from({ length: count }, () => worker()));
}

async function cleanupLegacyImageCaches(): Promise<void> {
  const keys = await caches.keys();
  const legacyKeys = keys.filter(
    (name) =>
      name === "einmaleins-startup-images"
      || name.startsWith("einmaleins-startup-images-")
  );
  await Promise.all(legacyKeys.map((name) => caches.delete(name)));
}

function startBackgroundWarmup(cache: Cache, remainingUrls: string[]): void {
  if (backgroundWarmupStarted || remainingUrls.length === 0) return;
  backgroundWarmupStarted = true;

  const kickOff = () => {
    void runPool(cache, remainingUrls, MAX_CONCURRENT_BACKGROUND).catch(() => {
      // Hintergrund-Vorladung ist optional und darf nie den Spielfluss stoeren.
    });
  };

  const idleCallback = (
    window as Window & { requestIdleCallback?: (cb: () => void) => number }
  ).requestIdleCallback;
  if (typeof idleCallback === "function") {
    idleCallback(kickOff);
  } else {
    globalThis.setTimeout(kickOff, 1_500);
  }
}

export async function prepareStartupImages(): Promise<void> {
  if (!("caches" in window)) {
    return;
  }

  try {
    await cleanupLegacyImageCaches();

    const cache = await caches.open(IMAGE_CACHE_NAME);
    const cachedUrls = new Set((await cache.keys()).map((request) => request.url));

    const criticalUrls = resolveAssetUrls(CRITICAL_STARTUP_IMAGE_ASSETS);
    const allUrls = resolveAssetUrls(STARTUP_IMAGE_ASSETS);
    const criticalSet = new Set(criticalUrls);

    const missingCritical = criticalUrls.filter((url) => !cachedUrls.has(url));
    const missingRemaining = allUrls.filter((url) => !criticalSet.has(url) && !cachedUrls.has(url));

    if (missingCritical.length > 0) {
      // Zeitlich begrenztes Vorladen: selbst bei schwachem Schul-WLAN startet die App garantiert.
      await Promise.race([
        runPool(cache, missingCritical, MAX_CONCURRENT_CRITICAL),
        wait(CRITICAL_PRELOAD_BUDGET_MS)
      ]);
    }

    startBackgroundWarmup(cache, missingRemaining);
  } catch (error) {
    console.warn("Bild-Vorladung konnte nicht vollstaendig abgeschlossen werden.", error);
  }
}
