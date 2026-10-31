// Roblox public-API asset resolution with caching, single-flight and a
// universe-first chain, so sub-places show the real game name + icon.

const POS_TTL = 24 * 60 * 60 * 1000; // positive cache: 24h
const NEG_TTL = 5 * 60 * 1000; // negative cache: 5min

type Entry = { value: string | null; at: number };

const g = globalThis as unknown as {
  __uplinkAssets?: {
    cache: Map<string, Entry>;
    inflight: Map<string, Promise<string | null>>;
  };
};

const assets = g.__uplinkAssets ?? (g.__uplinkAssets = {
  cache: new Map<string, Entry>(),
  inflight: new Map<string, Promise<string | null>>(),
});

const UA = { "User-Agent": "UplinkBridge/1.0", Accept: "application/json" };

async function robloxJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { ...UA, ...(init?.headers as Record<string, string>) },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function getCached(key: string): string | null | undefined {
  const e = assets.cache.get(key);
  if (!e) return undefined;
  const ttl = e.value === null ? NEG_TTL : POS_TTL;
  if (Date.now() - e.at > ttl) {
    assets.cache.delete(key);
    return undefined;
  }
  return e.value;
}

function setCached(key: string, value: string | null): void {
  assets.cache.set(key, { value, at: Date.now() });
}

function singleFlight(key: string, fn: () => Promise<string | null>): Promise<string | null> {
  const existing = assets.inflight.get(key);
  if (existing) return existing;
  const p = fn().finally(() => assets.inflight.delete(key));
  assets.inflight.set(key, p);
  return p;
}

// ---------- universe resolution ----------

export async function resolveUniverseId(placeId: number): Promise<number | null> {
  const key = `v2:universe:${placeId}`;
  const hit = getCached(key);
  if (hit !== undefined) return hit === null ? null : Number(hit);
  const raw = await singleFlight(key, async () => {
    const j = await robloxJson<{ universeId?: number | null }>(
      `https://apis.roblox.com/universes/v1/places/${placeId}/universe`,
    );
    const value = j && typeof j.universeId === "number" ? String(j.universeId) : null;
    setCached(key, value);
    return value;
  });
  return raw === null ? null : Number(raw);
}

async function universeName(universeId: number): Promise<string | null> {
  const key = `v2:name:${universeId}`;
  const hit = getCached(key);
  if (hit !== undefined) return hit;
  return singleFlight(key, async () => {
    const j = await robloxJson<{ data?: Array<{ name?: string }> }>(
      `https://games.roblox.com/v1/games?universeIds=${universeId}`,
    );
    const value = j?.data?.[0]?.name ?? null;
    setCached(key, value);
    return value;
  });
}

async function universeIcon(universeId: number): Promise<string | null> {
  const key = `v2:uicon:${universeId}`;
  const hit = getCached(key);
  if (hit !== undefined) return hit;
  return singleFlight(key, async () => {
    const j = await robloxJson<{ data?: Array<{ state?: string; imageUrl?: string }> }>(
      `https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=512x512&format=Png`,
    );
    const d = j?.data?.[0];
    const value = d && d.state === "Completed" && d.imageUrl ? d.imageUrl : null;
    setCached(key, value);
    return value;
  });
}

async function placeIcon(placeId: number): Promise<string | null> {
  const key = `v2:picon:${placeId}`;
  const hit = getCached(key);
  if (hit !== undefined) return hit;
  return singleFlight(key, async () => {
    const j = await robloxJson<{ data?: Array<{ state?: string; imageUrl?: string }> }>(
      `https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${placeId}&size=512x512&format=Png`,
    );
    const d = j?.data?.[0];
    const value = d && d.state === "Completed" && d.imageUrl ? d.imageUrl : null;
    setCached(key, value);
    return value;
  });
}

async function universeBanner(universeId: number): Promise<string | null> {
  const key = `v2:ubanner:${universeId}`;
  const hit = getCached(key);
  if (hit !== undefined) return hit;
  return singleFlight(key, async () => {
    const j = await robloxJson<{ data?: Array<{ state?: string; imageUrl?: string }> }>(
      `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universeId}&size=768x432&format=Png`,
    );
    const d = j?.data?.[0];
    const value = d && d.state === "Completed" && d.imageUrl ? d.imageUrl : null;
    setCached(key, value);
    return value;
  });
}

/** Roblox serves a generic tile (no /WxH/ path segment) for iconless places. */
function isDefaultTile(url: string): boolean {
  return !/\/\d+x\d+\//.test(url);
}

// ---------- game name (peek + warm, never blocks a poller) ----------

export async function warmGameName(
  placeId: number,
  universeId: number | null | undefined,
  fallback?: string | null,
): Promise<string | null> {
  if (!placeId || placeId <= 0) return fallback ?? null;
  const uid = universeId && universeId > 0 ? universeId : await resolveUniverseId(placeId);
  if (uid) {
    const name = await universeName(uid);
    if (name) return name;
  }
  return fallback ?? null;
}

/** Synchronous best-effort name for state polls; schedules a background warm. */
export function peekGameName(
  placeId: number,
  universeId: number | null | undefined,
  fallback?: string | null,
): string | null {
  if (!placeId || placeId <= 0) return fallback ?? null;
  const uid = universeId && universeId > 0 ? universeId : null;
  if (uid) {
    const hit = getCached(`v2:name:${uid}`);
    if (hit !== undefined) return hit ?? fallback ?? null;
  } else {
    // might already know the universe for this place
    const u = getCached(`v2:universe:${placeId}`);
    if (u) {
      const hit = getCached(`v2:name:${u}`);
      if (hit !== undefined) return hit ?? fallback ?? null;
    }
  }
  void warmGameName(placeId, uid, fallback).catch(() => undefined);
  return fallback ?? null;
}

// ---------- covers / avatars (route-facing) ----------

export async function resolveGameCover(
  placeId: number,
  universeIdHint?: number | null,
): Promise<string | null> {
  if (!placeId || placeId <= 0) return null;
  const key = `v2:cover:${placeId}:${universeIdHint ?? 0}`;
  const hit = getCached(key);
  if (hit !== undefined) return hit;
  return singleFlight(key, async () => {
    let uid = universeIdHint && universeIdHint > 0 ? universeIdHint : null;
    // 1. universe icon - the real icon the creator uploaded
    if (!uid) uid = await resolveUniverseId(placeId);
    if (uid) {
      const icon = await universeIcon(uid);
      if (icon) {
        setCached(key, icon);
        return icon;
      }
    }
    // 2. place icon, unless it is Roblox's default tile
    const pIcon = await placeIcon(placeId);
    if (pIcon && !isDefaultTile(pIcon)) {
      setCached(key, pIcon);
      return pIcon;
    }
    // 3. universe banner
    if (uid) {
      const banner = await universeBanner(uid);
      if (banner) {
        setCached(key, banner);
        return banner;
      }
    }
    // 4. place icon even if default (better than nothing)
    const value = pIcon ?? null;
    setCached(key, value);
    return value;
  });
}

export async function resolveAvatar(user: string): Promise<string | null> {
  const key = `v2:avatar:${user.toLowerCase()}`;
  const hit = getCached(key);
  if (hit !== undefined) return hit;
  return singleFlight(key, async () => {
    let userId: number | null = null;
    const asNum = Number(user);
    if (Number.isFinite(asNum) && asNum > 0 && String(asNum) === user.trim()) {
      userId = asNum;
    } else {
      const j = await robloxJson<{ data?: Array<{ id?: number }> }>(
        "https://users.roblox.com/v1/usernames/users",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usernames: [user], excludeBannedUsers: false }),
        },
      );
      userId = j?.data?.[0]?.id ?? null;
    }
    if (!userId) {
      setCached(key, null);
      return null;
    }
    const batch = await robloxJson<{ data?: Array<{ state?: string; imageUrl?: string }> }>(
      "https://thumbnails.roblox.com/v1/batch",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            requestId: String(userId),
            targetId: userId,
            type: "AvatarHeadShot",
            size: "150x150",
            format: "png",
          },
        ]),
      },
    );
    const d = batch?.data?.[0];
    const value = d && d.state === "Completed" && d.imageUrl ? d.imageUrl : null;
    setCached(key, value);
    return value;
  });
}
