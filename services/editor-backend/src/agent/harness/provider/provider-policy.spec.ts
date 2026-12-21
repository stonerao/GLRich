import { classifyProviderError } from './error-classification';
import {
  RETRY_POLICIES,
  computeBackoff,
  estimateRetryWindowMs,
  shouldRetry,
} from './retry-policy';
import { cacheLeverageRatio, computeCost, addCosts, lookupModelPrice } from './cost';
import { AgentBudget } from '../session/budget';
import { decideTurnAction } from '../loop/termination';
import {
  MODALITY_LABELS,
  checkModalities,
  describeModality,
  normalizeModalities,
  requiredModalities,
} from './model-capability';
import {
  buildChatCompletionsBody,
  callChatCompletions,
  parseChatCompletionsResponse,
  detectRequestModalities,
  resolveChatCompletionsUrl,
} from './chat-completions-client';

const FIXED_RANDOM = () => 0.5;

describe('classifyProviderError：容量类必须与普通 5xx 分开', () => {
  it('502/503/504 归为容量类，且不消耗轮次预算', () => {
    for (const status of [502, 503, 504]) {
      const classified = classifyProviderError({ status, message: 'Service temporarily unavailable' });
      expect(classified.klass).toBe('capacity');
      expect(classified.retryable).toBe(true);
      // 上游不可用不是 Agent 的决策失败，不该占掉用户的三轮额度
      expect(classified.consumesBudget).toBe(false);
    }
  });

  it('500 仍是普通服务端错误，且消耗预算', () => {
    const classified = classifyProviderError({ status: 500, message: 'internal error' });
    expect(classified.klass).toBe('server-error');
    expect(classified.retryable).toBe(true);
    expect(classified.consumesBudget).toBe(true);
  });

  it('只有 body 描述没有状态码时也能识别容量类（中转站常见）', () => {
    const classified = classifyProviderError(new Error('Service temporarily unavailable'));
    expect(classified.klass).toBe('capacity');
  });

  it('429 归为限流并消耗预算', () => {
    const classified = classifyProviderError({ status: 429, message: 'rate limited' });
    expect(classified.klass).toBe('rate-limited');
    expect(classified.consumesBudget).toBe(true);
  });

  it('超时与网络错误分别归类', () => {
    expect(classifyProviderError({ name: 'AbortError', message: 'aborted' }).klass).toBe('timeout');
    expect(classifyProviderError({ code: 'ECONNRESET', message: 'socket hang up' }).klass).toBe(
      'network',
    );
  });

  it('未配置 / 输出非法 / 4xx 一律不重试', () => {
    expect(classifyProviderError(new Error('未配置 AI 服务')).klass).toBe('not-configured');
    expect(classifyProviderError(new Error('AI_OUTPUT_INVALID')).klass).toBe('invalid-output');
    expect(classifyProviderError({ status: 400, message: 'bad request' }).klass).toBe('rejected');

    for (const error of [
      new Error('未配置 AI 服务'),
      new Error('AI_OUTPUT_INVALID'),
      { status: 400, message: 'bad request' },
    ]) {
      expect(classifyProviderError(error).retryable).toBe(false);
    }
  });

  it('从多种字段形状里读取状态码', () => {
    expect(classifyProviderError({ statusCode: 503 }).klass).toBe('capacity');
    expect(classifyProviderError({ response: { status: 503 } }).klass).toBe('capacity');
    expect(classifyProviderError({ http_code: 503 }).klass).toBe('capacity');
    expect(classifyProviderError({ status: '503' }).klass).toBe('capacity');
  });
});

describe('retry-policy：容量窗口必须够长', () => {
  it('容量类的总窗口足以穿过 30 秒级风暴', () => {
    const window = estimateRetryWindowMs('capacity');
    // 实测中转站出现过连续 30 秒以上的 502 风暴；原实现窗口约 6 秒，结构上无解
    expect(window).toBeGreaterThan(30_000);
    expect(window).toBeLessThan(120_000);
  });

  it('容量类窗口显著长于普通服务端错误（说明分档真的生效）', () => {
    expect(estimateRetryWindowMs('capacity')).toBeGreaterThan(
      estimateRetryWindowMs('server-error') * 10,
    );
  });

  it('退避指数增长并受上限约束', () => {
    const first = computeBackoff(1, { klass: 'capacity' }, { random: FIXED_RANDOM });
    const second = computeBackoff(2, { klass: 'capacity' }, { random: FIXED_RANDOM });
    const later = computeBackoff(4, { klass: 'capacity' }, { random: FIXED_RANDOM });

    expect(second).toBeGreaterThan(first);
    expect(later).toBeLessThanOrEqual(RETRY_POLICIES.capacity.maxDelayMs * 1.2);
  });

  it('抖动只往上加，不会让退避短于基准（避免抖动反而提前重试）', () => {
    const floor = RETRY_POLICIES.capacity.baseDelayMs;
    for (const random of [() => 0, () => 1, () => 0.37]) {
      expect(computeBackoff(1, { klass: 'capacity' }, { random })).toBeGreaterThanOrEqual(floor);
    }
  });

  it('超出尝试次数后返回 0', () => {
    expect(computeBackoff(RETRY_POLICIES.capacity.maxAttempts, { klass: 'capacity' })).toBe(0);
  });

  it('半开探测不重试（只放行一次真实探测）', () => {
    expect(computeBackoff(1, { klass: 'capacity' }, { halfOpenProbe: true })).toBe(0);
    expect(
      shouldRetry(1, { klass: 'capacity', retryable: true }, { halfOpenProbe: true }),
    ).toBe(false);
  });

  it('不可重试的错误不会被 shouldRetry 放行', () => {
    expect(shouldRetry(1, { klass: 'rejected', retryable: false })).toBe(false);
  });

  it('同一输入下注入随机源后完全确定', () => {
    const first = computeBackoff(3, { klass: 'capacity' }, { random: () => 0.42 });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(computeBackoff(3, { klass: 'capacity' }, { random: () => 0.42 })).toBe(first);
    }
  });
});

describe('cost：缓存感知核算', () => {
  const deepseek = { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.003 };

  it('按缓存命中与未命中分别计价', () => {
    // 用实测数字：gpt-5.6 上 4546 输入 / 3584 命中
    const cost = computeCost({ promptTokens: 4546, cachedTokens: 3584, completionTokens: 13 }, deepseek);

    expect(cost.cachedInputTokens).toBe(3584);
    expect(cost.uncachedInputTokens).toBe(962);
    // 命中部分按缓存价
    expect(cost.cachedInputCost).toBeCloseTo((3584 / 1e6) * 0.003, 10);
    expect(cost.inputCost).toBeCloseTo((962 / 1e6) * 0.15, 10);
    expect(cost.cacheHitRate).toBeCloseTo(0.7883, 3);
  });

  it('缓存命中价是全价的 1/50，忽略它会高估成本一个数量级', () => {
    const usage = { promptTokens: 1_000_000, cachedTokens: 1_000_000 };
    const withCache = computeCost(usage, deepseek).totalCost;
    const naive = (1_000_000 / 1e6) * deepseek.inputPerMillion;

    expect(withCache).toBeCloseTo(0.003, 6);
    expect(naive / withCache).toBeCloseTo(50, 0);
  });

  it('未声明缓存价时命中部分仍按全价计（保守，不低估）', () => {
    const cost = computeCost(
      { promptTokens: 1000, cachedTokens: 1000 },
      { inputPerMillion: 10, outputPerMillion: 50 },
    );
    expect(cost.cachedInputCost).toBeCloseTo((1000 / 1e6) * 10, 10);
  });

  it('缓存 token 超过输入总量时夹紧，不产生负的未命中量', () => {
    const cost = computeCost({ promptTokens: 100, cachedTokens: 999 }, deepseek);
    expect(cost.cachedInputTokens).toBe(100);
    expect(cost.uncachedInputTokens).toBe(0);
  });

  it('负值与缺失值不抛错（provider 脏数据不该让 run 失败）', () => {
    expect(() => computeCost({ promptTokens: -5, completionTokens: Number.NaN }, deepseek)).not.toThrow();
    expect(computeCost(null, deepseek).totalCost).toBe(0);
    expect(computeCost({}, deepseek).totalCost).toBe(0);
  });

  it('聚合成本时命中率按 token 量重算，而非对比例取平均', () => {
    const big = computeCost({ promptTokens: 10_000, cachedTokens: 10_000 }, deepseek);
    const tiny = computeCost({ promptTokens: 10, cachedTokens: 0 }, deepseek);
    const total = addCosts([big, tiny]);

    // 若对比例取平均会得到约 0.5，按 token 量重算应接近 0.999
    expect(total.cacheHitRate).toBeGreaterThan(0.99);
  });

  it('价目表查找与缓存杠杆倍数', () => {
    const price = lookupModelPrice('deepseek-flash');
    expect(price).not.toBeNull();
    expect(cacheLeverageRatio(price!)).toBeCloseTo(50, 0);
    expect(lookupModelPrice('unknown-model')).toBeNull();
  });
});

describe('AgentBudget：容量类错误不消耗轮次', () => {
  function createBudget() {
    let clock = 0;
    const budget = new AgentBudget({
      limits: { maxRounds: 3, maxTokens: 1000, maxWallClockMs: 60_000 },
      now: () => clock,
      price: { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.003 },
    });
    return { budget, advance: (ms: number) => (clock += ms) };
  }

  it('决策消耗轮次，容量重试不消耗', () => {
    const { budget } = createBudget();

    expect(budget.consume('decision')).toBe(true);
    expect(budget.consume('capacity-retry')).toBe(false);
    expect(budget.consume('capacity-retry')).toBe(false);
    expect(budget.consume('decision')).toBe(true);

    // 两次容量重试之后仍应只算 2 轮
    expect(budget.snapshot().rounds).toBe(2);
    expect(budget.snapshot().remainingRounds).toBe(1);
  });

  it('一轮内多次工具调用不消耗轮次（轮次计的是模型决策）', () => {
    const { budget } = createBudget();
    budget.consume('decision');
    // 工具调用属于同一轮，不调用 consume
    expect(budget.snapshot().rounds).toBe(1);
  });

  it('轮次耗尽后可解释原因', () => {
    const { budget } = createBudget();
    for (let round = 0; round < 3; round += 1) budget.consume('decision');

    const snapshot = budget.snapshot();
    expect(snapshot.exhausted).toBe(true);
    expect(snapshot.cause).toBe('rounds');
    expect(budget.describeExhaustion()).toContain('3 轮');
  });

  it('token 与时间始终累计，不受错误类别影响', () => {
    const { budget, advance } = createBudget();
    budget.addUsage({ promptTokens: 600, completionTokens: 200 });
    advance(30_000);

    const snapshot = budget.snapshot();
    expect(snapshot.tokens).toBe(800);
    expect(snapshot.elapsedMs).toBe(30_000);
    expect(snapshot.remainingMs).toBe(30_000);
  });

  it('时间耗尽单独报出，不与轮次混淆', () => {
    const { budget, advance } = createBudget();
    budget.consume('decision');
    advance(60_001);

    const snapshot = budget.snapshot();
    expect(snapshot.cause).toBe('wall-clock');
    expect(budget.describeExhaustion()).toContain('时间预算');
  });

  it('token 耗尽单独报出', () => {
    const { budget } = createBudget();
    budget.addUsage({ promptTokens: 900, completionTokens: 200 });
    expect(budget.snapshot().cause).toBe('tokens');
  });

  it('累计成本随用量增长并记录命中率', () => {
    const { budget } = createBudget();
    budget.addUsage({ promptTokens: 10_000, cachedTokens: 8_000, completionTokens: 100 });
    budget.addUsage({ promptTokens: 5_000, cachedTokens: 1_000, completionTokens: 50 });

    const snapshot = budget.snapshot();
    expect(snapshot.cost).not.toBeNull();
    expect(snapshot.cost!.totalCost).toBeGreaterThan(0);
    expect(snapshot.cost!.cacheHitRate).toBeCloseTo(9_000 / 15_000, 3);
  });

  it('未配置价目表时不产出成本，而不是产出 0 成本', () => {
    const budget = new AgentBudget({ limits: { maxRounds: 1, maxTokens: 10, maxWallClockMs: 1000 } });
    budget.addUsage({ promptTokens: 100, completionTokens: 10 });
    expect(budget.snapshot().cost).toBeNull();
  });
});

describe('chat-completions 客户端：原生 tool calling', () => {
  const messages = [
    { role: 'user' as const, content: '看一下场景' },
  ];

  it('端点归一化不会拼出 /v1/v1/', () => {
    expect(resolveChatCompletionsUrl('https://api.example.com')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
    expect(resolveChatCompletionsUrl('https://api.example.com/v1')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
    expect(resolveChatCompletionsUrl('https://api.example.com/v1/chat/completions')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
    expect(resolveChatCompletionsUrl('https://api.example.com/')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
  });

  it('有工具时带上 tools 与 tool_choice', () => {
    const body = buildChatCompletionsBody({
      model: 'gpt-5.6',
      messages,
      tools: [
        {
          type: 'function',
          function: { name: 'w3d.list_components', description: '列出组件', parameters: { type: 'object' } },
        },
      ],
    });

    expect(body.tools).toHaveLength(1);
    expect(body.tool_choice).toBe('auto');
  });

  it('无工具时不下发 tools（避免 provider 报错）', () => {
    const body = buildChatCompletionsBody({ model: 'm', messages });
    expect(body.tools).toBeUndefined();
    expect(body.tool_choice).toBeUndefined();
  });

  it('thinking 开关按 DeepSeek 形状下发', () => {
    expect(buildChatCompletionsBody({ model: 'm', messages, thinking: true }).thinking).toEqual({
      type: 'enabled',
    });
    expect(buildChatCompletionsBody({ model: 'm', messages, thinking: false }).thinking).toEqual({
      type: 'disabled',
    });
  });

  it('解析 finish_reason 与 tool_calls（arguments 保持字符串）', () => {
    const parsed = parseChatCompletionsResponse({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            content: null,
            reasoning_content: '先查组件',
            tool_calls: [
              {
                id: 'call_1',
                type: 'function',
                function: { name: 'w3d.list_components', arguments: '{ "type" : "ModelLoader" }' },
              },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 80 } },
    });

    expect(parsed.turn.finishReason).toBe('tool_calls');
    expect(parsed.turn.reasoningContent).toBe('先查组件');
    expect(parsed.turn.toolCalls?.[0].function.arguments).toBe('{ "type" : "ModelLoader" }');
    expect(parsed.usage?.cachedTokens).toBe(80);
  });

  it('**空 content + stop 是合法组合**（实测假阳性）', () => {
    const parsed = parseChatCompletionsResponse({
      choices: [{ finish_reason: 'stop', message: { content: '' } }],
    });
    expect(parsed.turn.finishReason).toBe('stop');
    expect(parsed.turn.content).toBe('');
  });

  it('缺失 finish_reason 时不猜成 stop，交给终止判定 escalate', () => {
    const parsed = parseChatCompletionsResponse({ choices: [{ message: { content: '看着挺好' } }] });
    expect(parsed.turn.finishReason).toBe('');
    expect(decideTurnAction(parsed.turn, { hasVerifier: false }).kind).toBe('escalate');
  });

  it('响应里的 error 被抛出而不是当成空结果', () => {
    expect(() =>
      parseChatCompletionsResponse({ error: { message: 'model not found', code: 'invalid_model' } }),
    ).toThrow(/model not found/);
  });

  it('缺少 choices 时抛 AI_OUTPUT_INVALID（不静默返回空 turn）', () => {
    expect(() => parseChatCompletionsResponse({})).toThrow(/choices/);
  });

  it('可注入 fetch：请求体与鉴权头正确', async () => {
    let captured: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      captured = { url, init };
      return new Response(
        JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '好' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const result = await callChatCompletions(
      { model: 'gpt-5.6', messages },
      { baseUrl: 'https://api.example.com', apiKey: 'sk-test', fetchImpl },
    );

    expect(result.turn.content).toBe('好');
    expect(result.attempts).toBe(1);
    expect(captured!.url).toBe('https://api.example.com/v1/chat/completions');
    expect((captured!.init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
    expect(JSON.parse(String(captured!.init.body)).model).toBe('gpt-5.6');
  });

  it('**容量类错误（503）退避重试且窗口足够长**', async () => {
    let calls = 0;
    const retries: Array<{ attempt: number; delayMs: number; klass: string }> = [];
    const fetchImpl = (async () => {
      calls += 1;
      if (calls < 3) {
        return new Response(JSON.stringify({ error: { message: 'Service temporarily unavailable' } }), {
          status: 503,
        });
      }
      return new Response(
        JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '恢复' } }] }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const result = await callChatCompletions(
      { model: 'm', messages },
      {
        baseUrl: 'https://api.example.com',
        apiKey: 'k',
        fetchImpl,
        random: () => 0,
        onRetry: (info) => retries.push(info),
      },
    );

    expect(result.turn.content).toBe('恢复');
    expect(result.attempts).toBe(3);
    expect(retries.map((item) => item.klass)).toEqual(['capacity', 'capacity']);
    // 容量类首次退避是秒级（2s），不是毫秒级
    expect(retries[0].delayMs).toBeGreaterThanOrEqual(2000);
  }, 20_000);

  it('不可重试错误（400）立即失败，不做无意义重试', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: { message: 'bad request' } }), { status: 400 });
    }) as unknown as typeof fetch;

    await expect(
      callChatCompletions({ model: 'm', messages }, { baseUrl: 'https://api.example.com', apiKey: 'k', fetchImpl }),
    ).rejects.toThrow(/rejected/);
    expect(calls).toBe(1);
  });
});

describe('模型能力：把静默降级变成显式拒绝', () => {
  it('文本永远必需', () => {
    expect(requiredModalities({})).toEqual(['text']);
    expect(requiredModalities({ hasImages: true })).toEqual(['image', 'text']);
  });

  it('声明覆盖所需时通过', () => {
    expect(checkModalities(['text', 'image'], { hasImages: true }).ok).toBe(true);
  });

  it('**带图但模型未声明 image 时必须拒绝**（否则 provider 会静默把图换成占位文本）', () => {
    const result = checkModalities(['text'], { hasImages: true });
    expect(result.ok).toBe(false);
    expect(result.missing).toEqual(['image']);
    expect(result.message).toContain('未声明支持图像');
    expect(result.message).toContain('多模态');
  });

  it('空声明退回 text 而不是"什么都不能做"', () => {
    expect(normalizeModalities([])).toEqual(['text']);
    expect(normalizeModalities(undefined)).toEqual(['text']);
    expect(checkModalities([], {}).ok).toBe(true);
    expect(checkModalities([], { hasImages: true }).ok).toBe(false);
  });

  it('未知取值被丢弃、重复被去重、大小写被归一', () => {
    expect(normalizeModalities(['TEXT', 'image', 'image', 'audio', '', null])).toEqual([
      'image',
      'text',
    ]);
  });

  it('模态文案可读（直接展示给用户）', () => {
    expect(describeModality('image')).toBe('图像');
    expect(MODALITY_LABELS).toEqual({ text: '文本', image: '图片', video: '视频' });
  });

  it('从消息内容里检测是否真的带了图（不靠猜）', () => {
    expect(detectRequestModalities([{ role: 'user', content: '看图' }])).toEqual({
      hasImages: false,
      hasVideo: false,
    });
    expect(
      detectRequestModalities([
        {
          role: 'user',
          content: [
            { type: 'text', text: '看这张图' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } },
          ],
        },
      ]),
    ).toEqual({ hasImages: true, hasVideo: false });
  });
});

describe('provider 客户端：发送前拦截模态不足', () => {
  const messages = [{ role: 'user' as const, content: '你好' }];
  const imageMessages = [
    {
      role: 'user' as const,
      content: [
        { type: 'text' as const, text: '看图' },
        { type: 'image_url' as const, image_url: { url: 'data:image/png;base64,AA' } },
      ],
    },
  ];

  it('**模态不足时不发请求，直接抛错**（发出去就查不到了）', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    await expect(
      callChatCompletions(
        { model: 'm', messages: imageMessages },
        {
          baseUrl: 'https://api.example.com',
          apiKey: 'k',
          fetchImpl,
          declaredModalities: ['text'],
        },
      ),
    ).rejects.toThrow(/未声明支持图像/);

    // 关键：一次 HTTP 都没有发出
    expect(called).toBe(false);
  });

  it('声明了 image 就正常发出', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      return new Response(
        JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '好' } }] }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const result = await callChatCompletions(
      { model: 'm', messages: imageMessages },
      {
        baseUrl: 'https://api.example.com',
        apiKey: 'k',
        fetchImpl,
        declaredModalities: ['text', 'image'],
      },
    );

    expect(called).toBe(true);
    expect(result.turn.content).toBe('好');
  });

  it('不传 declaredModalities 时不做能力校验（保持向后兼容）', async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '好' } }] }),
        { status: 200 },
      )) as unknown as typeof fetch;

    await expect(
      callChatCompletions(
        { model: 'm', messages: imageMessages },
        { baseUrl: 'https://api.example.com', apiKey: 'k', fetchImpl },
      ),
    ).resolves.toBeDefined();
  });
});
