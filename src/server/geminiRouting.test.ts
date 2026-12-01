import test from 'node:test';
import assert from 'node:assert/strict';
import { ThinkingLevel } from '@google/genai';
import {
  FREE_ADVISOR_MODEL,
  FREE_ANALYZE_MODEL,
  FREE_FALLBACK_MODELS,
  PAID_ADVISOR_MODEL,
  PAID_ADVISOR_TIMEOUT_MS,
  PAID_ANALYZE_MODEL,
  executeWithRouteFallback,
  formatFullGeminiError,
  isClientAbortError,
  isDowngradeableFreeTierError,
  isRateLimitError,
  isServiceUnavailableError,
  isTimeoutError,
  resolveGeminiRoute,
} from './geminiRouting';

const sampleEnv = {
  FREE_GEMINI_API_KEY: 'free-key-12345678',
  PAID_GEMINI_API_KEY: 'paid-key-87654321',
};

const instantSleep = async () => {};

test('resolveGeminiRoute assigns gemini-4-hydrogen primary and 2-step downgrade targets in free mode', () => {
  const analyzeRoute = resolveGeminiRoute('analyze-food', false, sampleEnv);
  assert.equal(analyzeRoute.mode, 'free');
  assert.equal(analyzeRoute.apiKeyEnvVar, 'FREE_GEMINI_API_KEY');
  assert.equal(analyzeRoute.apiKey, 'free-key-12345678');
  assert.equal(analyzeRoute.model, FREE_ANALYZE_MODEL);
  assert.equal(analyzeRoute.model, 'gemini-4-hydrogen');
  assert.deepEqual(analyzeRoute.fallbackModels, [...FREE_FALLBACK_MODELS]);
  assert.deepEqual(analyzeRoute.fallbackModels, ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  assert.deepEqual(analyzeRoute.thinkingConfig, { thinkingLevel: ThinkingLevel.LOW });

  const advisorRoute = resolveGeminiRoute('meal-advice', undefined, sampleEnv);
  assert.equal(advisorRoute.mode, 'free');
  assert.equal(advisorRoute.apiKeyEnvVar, 'FREE_GEMINI_API_KEY');
  assert.equal(advisorRoute.apiKey, 'free-key-12345678');
  assert.equal(advisorRoute.model, FREE_ADVISOR_MODEL);
  assert.equal(advisorRoute.model, 'gemini-4-hydrogen');
  assert.deepEqual(advisorRoute.fallbackModels, ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
  assert.deepEqual(advisorRoute.thinkingConfig, { thinkingLevel: ThinkingLevel.MEDIUM });

  // Non-boolean truthy strings should NOT enable paid mode
  const stringRoute = resolveGeminiRoute('analyze-food', 'true', sampleEnv);
  assert.equal(stringRoute.mode, 'free');
  assert.equal(stringRoute.apiKeyEnvVar, 'FREE_GEMINI_API_KEY');
});

test('resolveGeminiRoute assigns paid Gemini 4 models without silent downgrade when paid toggle is ON', () => {
  const analyzeRoute = resolveGeminiRoute('analyze-food', true, sampleEnv);
  assert.equal(analyzeRoute.mode, 'paid');
  assert.equal(analyzeRoute.apiKeyEnvVar, 'PAID_GEMINI_API_KEY');
  assert.equal(analyzeRoute.apiKey, 'paid-key-87654321');
  assert.equal(analyzeRoute.model, PAID_ANALYZE_MODEL);
  assert.equal(analyzeRoute.model, 'gemini-4-hydrogen');
  assert.equal(analyzeRoute.fallbackModels, undefined);
  assert.deepEqual(analyzeRoute.thinkingConfig, { thinkingLevel: ThinkingLevel.LOW });

  const advisorRoute = resolveGeminiRoute('meal-advice', true, sampleEnv);
  assert.equal(advisorRoute.mode, 'paid');
  assert.equal(advisorRoute.apiKeyEnvVar, 'PAID_GEMINI_API_KEY');
  assert.equal(advisorRoute.apiKey, 'paid-key-87654321');
  assert.equal(advisorRoute.model, PAID_ADVISOR_MODEL);
  assert.equal(advisorRoute.model, 'gemini-4-neon');
  assert.equal(advisorRoute.fallbackModels, undefined);
  assert.deepEqual(advisorRoute.thinkingConfig, { thinkingLevel: ThinkingLevel.MEDIUM });
  assert.equal(advisorRoute.attemptTimeoutMs, PAID_ADVISOR_TIMEOUT_MS);
  assert.ok(advisorRoute.attemptTimeoutMs >= 90_000);
});

test('error classifiers detect HTTP 429 and 503 patterns accurately', () => {
  assert.equal(isRateLimitError(Object.assign(new Error('Too Many Requests'), { status: 429 })), true);
  assert.equal(isRateLimitError(new Error('RESOURCE_EXHAUSTED: Quota exceeded for requests')), true);
  assert.equal(isServiceUnavailableError(Object.assign(new Error('Service Unavailable'), { status: 503 })), true);
  assert.equal(isServiceUnavailableError(new Error('503 UNAVAILABLE model overloaded')), true);
  assert.equal(isDowngradeableFreeTierError(Object.assign(new Error('Too Many Requests'), { status: 429 })), true);
  assert.equal(isDowngradeableFreeTierError(Object.assign(new Error('Service Unavailable'), { status: 503 })), true);
  assert.equal(isDowngradeableFreeTierError(Object.assign(new Error('Forbidden'), { status: 403 })), false);
  assert.equal(isDowngradeableFreeTierError(Object.assign(new Error('Not Found'), { status: 404 })), false);
});

test('executeWithRouteFallback cascades analyze-food from gemini-4-hydrogen (low) -> gemini-3.8-flash -> gemini-3.5-flash-lite on 429/503', async () => {
  const route = resolveGeminiRoute('analyze-food', false, sampleEnv);
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel }> = [];

  const result = await executeWithRouteFallback(
    route,
    async ({ model, thinkingConfig }) => {
      attempts.push({ model, thinkingLevel: thinkingConfig?.thinkingLevel });
      if (model === 'gemini-4-hydrogen') {
        throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
      }
      if (model === 'gemini-3.8-flash') {
        throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
      }
      return { text: '{"ok":true}' };
    },
    { sleepFn: instantSleep }
  );

  assert.deepEqual(attempts, [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
    { model: 'gemini-3.8-flash', thinkingLevel: undefined },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: undefined },
  ]);
  assert.equal(result.usedModel, 'gemini-3.5-flash-lite');
  assert.equal(result.downgradedFrom, 'gemini-4-hydrogen -> gemini-3.8-flash');
  assert.deepEqual(result.response, { text: '{"ok":true}' });
});

test('executeWithRouteFallback downgrades meal-advice from gemini-4-hydrogen to gemini-3.8-flash on 503', async () => {
  const route = resolveGeminiRoute('meal-advice', false, sampleEnv);
  const calledModels: string[] = [];

  const result = await executeWithRouteFallback(
    route,
    async ({ model }) => {
      calledModels.push(model);
      if (model === 'gemini-4-hydrogen') {
        throw Object.assign(new Error('503 Service Unavailable'), { status: 503 });
      }
      return { text: '{"summary":"ok"}' };
    },
    { sleepFn: instantSleep }
  );

  assert.deepEqual(calledModels, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
  assert.equal(result.usedModel, 'gemini-3.8-flash');
  assert.equal(result.downgradedFrom, 'gemini-4-hydrogen');
});

test('executeWithRouteFallback does NOT downgrade in paid mode or on non-429/503 errors', async () => {
  const paidRoute = resolveGeminiRoute('meal-advice', true, sampleEnv);
  const paidCalls: string[] = [];
  await assert.rejects(
    () =>
      executeWithRouteFallback(
        paidRoute,
        async ({ model }) => {
          paidCalls.push(model);
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        },
        { sleepFn: instantSleep }
      ),
    /RESOURCE_EXHAUSTED/
  );
  assert.deepEqual(paidCalls, ['gemini-4-neon']);

  const freeRoute = resolveGeminiRoute('analyze-food', false, sampleEnv);
  const freeCalls: string[] = [];
  await assert.rejects(
    () =>
      executeWithRouteFallback(
        freeRoute,
        async ({ model }) => {
          freeCalls.push(model);
          throw Object.assign(new Error('403 PERMISSION_DENIED'), { status: 403 });
        },
        { sleepFn: instantSleep }
      ),
    /PERMISSION_DENIED/
  );
  assert.deepEqual(freeCalls, ['gemini-4-hydrogen']);
});

test('formatFullGeminiError shows full downgrade chain and redacts raw API keys when final fallback fails', async () => {
  const route = resolveGeminiRoute('meal-advice', false, sampleEnv);
  let caught: unknown;
  try {
    await executeWithRouteFallback(
      route,
      async ({ model }) => {
        if (model === 'gemini-4-hydrogen') {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        }
        if (model === 'gemini-3.8-flash') {
          throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
        }
        throw Object.assign(
          new Error('429 Quota exceeded on fallback for key free-key-12345678'),
          { status: 429 }
        );
      },
      { sleepFn: instantSleep }
    );
  } catch (err) {
    caught = err;
  }

  const formatted = formatFullGeminiError(caught, {
    mode: route.mode,
    model: route.model,
    secretValuesToRedact: ['free-key-12345678', 'paid-key-87654321'],
  });

  assert.equal(formatted.status, 429);
  assert.ok(formatted.message.includes('標準模式'));
  assert.ok(
    formatted.message.includes('gemini-4-hydrogen -> gemini-3.8-flash 限流降級 -> gemini-3.5-flash-lite')
  );
  assert.ok(formatted.message.includes('[REDACTED_API_KEY]'));
  assert.equal(formatted.message.includes('free-key-12345678'), false);
});

test('resolveGeminiRoute throws descriptive error when required API key is missing', () => {
  assert.throws(
    () =>
      resolveGeminiRoute('analyze-food', false, {
        GEMINI_API_KEY: 'legacy-ignored',
        PAID_GEMINI_API_KEY: 'paid-only',
      }),
    /FREE_GEMINI_API_KEY/
  );
  assert.throws(
    () => resolveGeminiRoute('meal-advice', true, { FREE_GEMINI_API_KEY: 'free-only' }),
    /PAID_GEMINI_API_KEY/
  );
  assert.throws(
    () =>
      resolveGeminiRoute('analyze-food', true, {
        DEMO_MODE: 'true',
        FREE_GEMINI_API_KEY: 'personal-free',
        PAID_GEMINI_API_KEY: 'personal-paid',
      }),
    /DEMO_GEMINI_API_KEY/
  );
});

test('DEMO_MODE forces standard routing with isolated DEMO_GEMINI_API_KEY even when usePaidApi is true', () => {
  const demoEnv = {
    DEMO_MODE: 'true',
    DEMO_GEMINI_API_KEY: 'demo-key-99999999',
    FREE_GEMINI_API_KEY: 'personal-free-11111111',
    PAID_GEMINI_API_KEY: 'personal-paid-22222222',
  };

  const analyzeRoute = resolveGeminiRoute('analyze-food', true, demoEnv);
  assert.equal(analyzeRoute.mode, 'free');
  assert.equal(analyzeRoute.isDemo, true);
  assert.equal(analyzeRoute.apiKeyEnvVar, 'DEMO_GEMINI_API_KEY');
  assert.equal(analyzeRoute.apiKey, 'demo-key-99999999');
  assert.equal(analyzeRoute.model, FREE_ANALYZE_MODEL);
  assert.deepEqual(analyzeRoute.fallbackModels, [...FREE_FALLBACK_MODELS]);
  assert.deepEqual(analyzeRoute.thinkingConfig, { thinkingLevel: ThinkingLevel.LOW });

  const advisorRoute = resolveGeminiRoute('meal-advice', true, demoEnv);
  assert.equal(advisorRoute.mode, 'free');
  assert.equal(advisorRoute.isDemo, true);
  assert.equal(advisorRoute.apiKeyEnvVar, 'DEMO_GEMINI_API_KEY');
  assert.equal(advisorRoute.apiKey, 'demo-key-99999999');
  assert.equal(advisorRoute.model, FREE_ADVISOR_MODEL);
  assert.deepEqual(advisorRoute.fallbackModels, [...FREE_FALLBACK_MODELS]);
  assert.deepEqual(advisorRoute.thinkingConfig, { thinkingLevel: ThinkingLevel.MEDIUM });

  const formatted = formatFullGeminiError(
    new Error('429 Quota exceeded for demo-key-99999999'),
    {
      mode: advisorRoute.mode,
      model: advisorRoute.model,
      secretValuesToRedact: [demoEnv.DEMO_GEMINI_API_KEY],
    }
  );
  assert.equal(formatted.status, 429);
  assert.equal(formatted.message.includes('demo-key-99999999'), false);
  assert.ok(formatted.message.includes('[REDACTED_API_KEY]'));
});

test('executeWithRouteFallback aborts stalled primary model on timeout and downgrades automatically in free/demo mode', async () => {
  const baseRoute = resolveGeminiRoute('analyze-food', false, sampleEnv);
  const fastRoute = {
    ...baseRoute,
    attemptTimeoutMs: 30,
    fallbackTimeoutMs: [100, 100],
  };

  const called: string[] = [];
  let primarySignalAborted = false;

  const result = await executeWithRouteFallback(
    fastRoute,
    async ({ model, abortSignal }) => {
      called.push(model);
      if (model === 'gemini-4-hydrogen') {
        abortSignal.addEventListener('abort', () => {
          primarySignalAborted = true;
        });
        // Simulate a permanently hanging upstream model call
        return await new Promise<never>(() => {});
      }
      return { text: '{"ok":true}' };
    },
    { sleepFn: instantSleep }
  );

  assert.equal(primarySignalAborted, true);
  assert.deepEqual(called, ['gemini-4-hydrogen', 'gemini-3.8-flash']);
  assert.equal(result.usedModel, 'gemini-3.8-flash');
  assert.equal(result.downgradedFrom, 'gemini-4-hydrogen');
  assert.deepEqual(result.response, { text: '{"ok":true}' });
});

test('paid mode timeout does NOT downgrade silently and formats as HTTP 504', async () => {
  const paidRoute = {
    ...resolveGeminiRoute('meal-advice', true, sampleEnv),
    attemptTimeoutMs: 25,
  };
  const called: string[] = [];
  let caught: unknown;

  try {
    await executeWithRouteFallback(
      paidRoute,
      async ({ model }) => {
        called.push(model);
        return await new Promise<never>(() => {});
      },
      { sleepFn: instantSleep }
    );
  } catch (err) {
    caught = err;
  }

  assert.deepEqual(called, ['gemini-4-neon']);
  assert.equal(isTimeoutError(caught), true);
  const formatted = formatFullGeminiError(caught, {
    mode: paidRoute.mode,
    model: paidRoute.model,
    secretValuesToRedact: ['paid-key-87654321'],
  });
  assert.equal(formatted.status, 504);
  assert.ok(formatted.message.includes('高精度模式'));
  assert.ok(formatted.message.includes('逾時'));
});

test('clientSignal abort stops execution immediately without downgrading or retrying', async () => {
  const route = {
    ...resolveGeminiRoute('analyze-food', false, sampleEnv),
    attemptTimeoutMs: 5_000,
    fallbackTimeoutMs: [5_000, 5_000],
  };

  const clientController = new AbortController();
  const called: string[] = [];
  let caught: unknown;

  try {
    await executeWithRouteFallback(
      route,
      async ({ model, abortSignal }) => {
        called.push(model);
        setTimeout(() => clientController.abort(), 15);
        return await new Promise<never>((_resolve, reject) => {
          abortSignal.addEventListener('abort', () => reject(new Error('aborted')));
        });
      },
      { sleepFn: instantSleep, clientSignal: clientController.signal }
    );
  } catch (err) {
    caught = err;
  }

  assert.deepEqual(called, ['gemini-4-hydrogen']);
  assert.equal(isClientAbortError(caught), true);
  assert.equal(isTimeoutError(caught), false);
});


