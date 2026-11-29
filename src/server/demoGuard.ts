export interface DemoRateLimitConfig {
  perMinute: number;
  perDay: number;
}

export interface AppRuntimeConfig {
  demoMode: boolean;
  paidApiAllowed: boolean;
  rateLimit: DemoRateLimitConfig | null;
}

export interface RateLimitDecision {
  allowed: boolean;
  limitType?: 'minute' | 'day';
  retryAfterSeconds?: number;
  remainingMinute: number;
  remainingDay: number;
  message?: string;
}

const ONE_MINUTE_MS = 60_000;
const ONE_DAY_MS = 86_400_000;
const DEFAULT_DEMO_PER_MIN = 5;
const DEFAULT_DEMO_PER_DAY = 30;
const MAX_TRACKED_KEYS = 5_000;

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function isDemoModeEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  const raw = (env.DEMO_MODE || '').trim().toLowerCase();
  return raw === 'true' || raw === '1';
}

export function getDemoRateLimitConfig(
  env: Record<string, string | undefined> = process.env
): DemoRateLimitConfig {
  return {
    perMinute: parsePositiveInt(
      env.DEMO_RATE_LIMIT_PER_MIN,
      DEFAULT_DEMO_PER_MIN,
      1,
      120
    ),
    perDay: parsePositiveInt(
      env.DEMO_RATE_LIMIT_PER_DAY,
      DEFAULT_DEMO_PER_DAY,
      1,
      2000
    ),
  };
}

export function getAppRuntimeConfig(
  env: Record<string, string | undefined> = process.env
): AppRuntimeConfig {
  const demoMode = isDemoModeEnabled(env);
  return {
    demoMode,
    paidApiAllowed: !demoMode,
    rateLimit: demoMode ? getDemoRateLimitConfig(env) : null,
  };
}

export function normalizeClientIp(rawIp: string | undefined | null): string {
  const value = (rawIp || '').trim();
  if (!value) return 'unknown';
  // Strip IPv6-mapped IPv4 prefix (::ffff:1.2.3.4)
  if (value.startsWith('::ffff:')) {
    return value.slice(7);
  }
  return value.slice(0, 128);
}

export class SlidingWindowRateLimiter {
  private readonly hitsByKey = new Map<string, number[]>();
  private readonly config: DemoRateLimitConfig;
  private readonly nowFn: () => number;

  constructor(config: DemoRateLimitConfig, nowFn: () => number = () => Date.now()) {
    this.config = config;
    this.nowFn = nowFn;
  }

  private pruneOldKeys(now: number): void {
    if (this.hitsByKey.size < MAX_TRACKED_KEYS) return;
    const dayCutoff = now - ONE_DAY_MS;
    for (const [key, timestamps] of this.hitsByKey.entries()) {
      const fresh = timestamps.filter((ts) => ts > dayCutoff);
      if (fresh.length === 0) {
        this.hitsByKey.delete(key);
      } else {
        this.hitsByKey.set(key, fresh);
      }
    }
    // If still at cap, evict oldest inserted keys
    while (this.hitsByKey.size >= MAX_TRACKED_KEYS) {
      const oldestKey = this.hitsByKey.keys().next().value;
      if (oldestKey === undefined) break;
      this.hitsByKey.delete(oldestKey);
    }
  }

  consume(clientKey: string): RateLimitDecision {
    const key = normalizeClientIp(clientKey);
    const now = this.nowFn();
    const minuteCutoff = now - ONE_MINUTE_MS;
    const dayCutoff = now - ONE_DAY_MS;

    const existing = this.hitsByKey.get(key) || [];
    const dayHits = existing.filter((ts) => ts > dayCutoff);
    const minuteHits = dayHits.filter((ts) => ts > minuteCutoff);

    if (minuteHits.length >= this.config.perMinute) {
      const oldestInMinute = minuteHits[0];
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldestInMinute + ONE_MINUTE_MS - now) / 1000)
      );
      this.hitsByKey.set(key, dayHits);
      return {
        allowed: false,
        limitType: 'minute',
        retryAfterSeconds,
        remainingMinute: 0,
        remainingDay: Math.max(0, this.config.perDay - dayHits.length),
        message: `公開展示模式為保護共用 AI 額度，每分鐘上限 ${this.config.perMinute} 次，請於 ${retryAfterSeconds} 秒後再試。`,
      };
    }

    if (dayHits.length >= this.config.perDay) {
      const oldestInDay = dayHits[0];
      const retryAfterSeconds = Math.max(
        60,
        Math.ceil((oldestInDay + ONE_DAY_MS - now) / 1000)
      );
      const retryAfterMinutes = Math.ceil(retryAfterSeconds / 60);
      this.hitsByKey.set(key, dayHits);
      return {
        allowed: false,
        limitType: 'day',
        retryAfterSeconds,
        remainingMinute: Math.max(0, this.config.perMinute - minuteHits.length),
        remainingDay: 0,
        message: `公開展示模式今日已達單一連線上限（每日 ${this.config.perDay} 次），請約 ${retryAfterMinutes} 分鐘後再試，或參考 README 使用自己的免費 Gemini API Key 本機啟動。`,
      };
    }

    if (!this.hitsByKey.has(key)) {
      this.pruneOldKeys(now);
    }

    dayHits.push(now);
    this.hitsByKey.set(key, dayHits);

    return {
      allowed: true,
      remainingMinute: Math.max(0, this.config.perMinute - (minuteHits.length + 1)),
      remainingDay: Math.max(0, this.config.perDay - dayHits.length),
    };
  }
}
