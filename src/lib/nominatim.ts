export type NominatimPlace = {
  lat: number;
  lng: number;
  displayName: string;
  boundingBox?: [number, number, number, number]; // [south, north, west, east]
};

const CACHE_KEY = "ai_travel_planner_geocode_cache_v1";
const MIN_INTERVAL_MS = 1100; // Respect Nominatim's 1 req/sec usage limit

let lastRequestAt = 0;
let queueChain: Promise<void> = Promise.resolve();
const memoryCache = new Map<string, NominatimPlace | null>();

function loadCacheEntry(key: string): NominatimPlace | null | undefined {
  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return undefined;
    const obj = JSON.parse(raw) as Record<string, NominatimPlace | null>;
    if (key in obj) {
      memoryCache.set(key, obj[key]);
      return obj[key];
    }
  } catch {
    // Ignore storage issues
  }
  return undefined;
}

function saveCacheEntry(key: string, value: NominatimPlace | null): void {
  memoryCache.set(key, value);
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    const obj = raw ? (JSON.parse(raw) as Record<string, NominatimPlace | null>) : {};
    obj[key] = value;
    // Keep cache compact
    const keys = Object.keys(obj);
    if (keys.length > 150) {
      delete obj[keys[0]];
    }
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota issues
  }
}

function waitTurn(): Promise<void> {
  const next = queueChain.then(async () => {
    const elapsed = Date.now() - lastRequestAt;
    if (elapsed < MIN_INTERVAL_MS) {
      await new Promise((r) => setTimeout(r, MIN_INTERVAL_MS - elapsed));
    }
    lastRequestAt = Date.now();
  });
  queueChain = next.catch(() => undefined);
  return next;
}

export async function geocodePlace(
  query: string,
  options?: {
    boundingBox?: [number, number, number, number];
    signal?: AbortSignal;
  }
): Promise<NominatimPlace | null> {
  const normalized = query.trim();
  if (!normalized) return null;

  const cacheKey = normalized.toLowerCase();
  const cached = loadCacheEntry(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  await waitTurn();
  if (options?.signal?.aborted) {
    return null;
  }

  const params = new URLSearchParams({
    q: normalized,
    format: "jsonv2",
    limit: "1",
    addressdetails: "0",
  });

  if (options?.boundingBox) {
    // Nominatim viewbox order: left(west), top(north), right(east), bottom(south)
    const [south, north, west, east] = options.boundingBox;
    params.set("viewbox", `${west},${north},${east},${south}`);
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: {
          Accept: "application/json",
        },
        signal: options?.signal,
      }
    );

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as Array<{
      lat?: string;
      lon?: string;
      display_name?: string;
      boundingbox?: [string, string, string, string];
    }>;

    if (!Array.isArray(data) || data.length === 0) {
      saveCacheEntry(cacheKey, null);
      return null;
    }

    const first = data[0];
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      saveCacheEntry(cacheKey, null);
      return null;
    }

    let boundingBox: [number, number, number, number] | undefined;
    if (Array.isArray(first.boundingbox) && first.boundingbox.length === 4) {
      const nums = first.boundingbox.map(Number);
      if (nums.every(Number.isFinite)) {
        boundingBox = [nums[0], nums[1], nums[2], nums[3]];
      }
    }

    const result: NominatimPlace = {
      lat,
      lng,
      displayName: first.display_name || normalized,
      boundingBox,
    };
    saveCacheEntry(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}
