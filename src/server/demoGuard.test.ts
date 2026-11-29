import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAppRuntimeConfig,
  getDemoRateLimitConfig,
  isDemoModeEnabled,
  normalizeClientIp,
  SlidingWindowRateLimiter,
} from './demoGuard';

test('isDemoModeEnabled parses DEMO_MODE accurately and defaults to false', () => {
  assert.equal(isDemoModeEnabled({}), false);
  assert.equal(isDemoModeEnabled({ DEMO_MODE: 'false' }), false);
  assert.equal(isDemoModeEnabled({ DEMO_MODE: '0' }), false);
  assert.equal(isDemoModeEnabled({ DEMO_MODE: 'true' }), true);
  assert.equal(isDemoModeEnabled({ DEMO_MODE: 'TRUE' }), true);
  assert.equal(isDemoModeEnabled({ DEMO_MODE: '1' }), true);
});

test('getAppRuntimeConfig hides rateLimit and allows paid API in personal mode, and locks down in demo mode', () => {
  const personal = getAppRuntimeConfig({});
  assert.deepEqual(personal, {
    demoMode: false,
    paidApiAllowed: true,
    rateLimit: null,
  });

  const demoDefault = getAppRuntimeConfig({ DEMO_MODE: 'true' });
  assert.deepEqual(demoDefault, {
    demoMode: true,
    paidApiAllowed: false,
    rateLimit: { perMinute: 5, perDay: 30 },
  });

  const demoCustom = getAppRuntimeConfig({
    DEMO_MODE: 'true',
    DEMO_RATE_LIMIT_PER_MIN: '8',
    DEMO_RATE_LIMIT_PER_DAY: '50',
  });
  assert.deepEqual(demoCustom.rateLimit, { perMinute: 8, perDay: 50 });

  const clamped = getDemoRateLimitConfig({
    DEMO_RATE_LIMIT_PER_MIN: '0',
    DEMO_RATE_LIMIT_PER_DAY: '99999',
  });
  assert.deepEqual(clamped, { perMinute: 1, perDay: 2000 });
});

test('normalizeClientIp strips IPv6-mapped IPv4 prefixes and handles missing values', () => {
  assert.equal(normalizeClientIp('::ffff:203.0.113.10'), '203.0.113.10');
  assert.equal(normalizeClientIp('198.51.100.7'), '198.51.100.7');
  assert.equal(normalizeClientIp(''), 'unknown');
  assert.equal(normalizeClientIp(undefined), 'unknown');
});

test('SlidingWindowRateLimiter enforces per-minute and per-day limits and recovers after window elapses', () => {
  let now = 1_700_000_000_000;
  const limiter = new SlidingWindowRateLimiter({ perMinute: 2, perDay: 3 }, () => now);

  const r1 = limiter.consume('203.0.113.1');
  assert.equal(r1.allowed, true);
  assert.equal(r1.remainingMinute, 1);
  assert.equal(r1.remainingDay, 2);

  now += 5_000;
  const r2 = limiter.consume('203.0.113.1');
  assert.equal(r2.allowed, true);
  assert.equal(r2.remainingMinute, 0);
  assert.equal(r2.remainingDay, 1);

  // 3rd request within same minute must be blocked by minute window
  now += 5_000;
  const r3 = limiter.consume('203.0.113.1');
  assert.equal(r3.allowed, false);
  assert.equal(r3.limitType, 'minute');
  assert.equal(r3.retryAfterSeconds, 50);
  assert.ok(r3.message?.includes('每分鐘上限 2 次'));

  // Another IP is independent
  const otherIp = limiter.consume('203.0.113.2');
  assert.equal(otherIp.allowed, true);

  // After 1 minute passes, 3rd daily request succeeds
  now += 55_000;
  const r4 = limiter.consume('203.0.113.1');
  assert.equal(r4.allowed, true);
  assert.equal(r4.remainingDay, 0);

  // After another minute, daily cap (3) still blocks
  now += 65_000;
  const r5 = limiter.consume('203.0.113.1');
  assert.equal(r5.allowed, false);
  assert.equal(r5.limitType, 'day');
  assert.ok(r5.message?.includes('每日 3 次'));

  // After 24 hours pass, daily cap resets
  now += 86_400_000;
  const r6 = limiter.consume('203.0.113.1');
  assert.equal(r6.allowed, true);
});
