import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AIService } from './ai.service';
import type { AIModelManagementConfig } from './ai-management.config';

/**
 * 「API Key 放在 .env、不进配置文件」的取值链路测试。
 *
 * 默认预置的 DeepSeek 模型就是这条链路的用户：条目只声明
 * `apiKeyEnvKey: 'DEEPSEEK_API_KEY'`，密钥由部署环境提供。
 * 取值顺序是三段兜底：存量 `apiKey` → 条目声明的环境变量 → 协议兜底。
 * 顺序错了会发生很隐蔽的事：比如把界面填的 key 优先级排到环境变量之后，
 * 用户在界面换了 key 却发现"不生效"。
 */

function createService(options: {
  env?: Record<string, string | undefined>;
  fileContent?: unknown;
}): { service: AIService; configPath: string; cleanup(): void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'w3d-ai-env-key-'));
  const configPath = path.join(dir, 'ai-management.config.json');
  if (options.fileContent !== undefined) {
    fs.writeFileSync(configPath, JSON.stringify(options.fileContent, null, 2), 'utf8');
  }

  const service = Object.create(AIService.prototype) as AIService;
  const record = service as unknown as Record<string, unknown>;
  record.managementConfigPath = configPath;
  record.managementConfigCache = undefined;
  record.logger = { log: () => {}, warn: () => {}, error: () => {} };
  record.configService = {
    get: (key: string) => (options.env ? options.env[key] : undefined),
  };

  return {
    service,
    configPath,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function entry(partial: Partial<AIModelManagementConfig>): AIModelManagementConfig {
  return {
    id: 'm',
    protocol: 'openai',
    displayName: 'M',
    baseUrl: 'https://api.example.com',
    defaultModel: 'm-1',
    advancedModel: 'm-1',
    fastModel: 'm-1',
    temperature: 0.7,
    maxTokens: 2000,
    contextTokens: 1000000,
    timeoutMs: 60000,
    enabled: true,
    modalities: ['text'],
    ...partial,
  };
}

describe('getActiveApiKey：三段兜底的顺序', () => {
  const env: Record<string, string | undefined> = {
    DEEPSEEK_API_KEY: 'sk-from-entry-env',
    OPENAI_API_KEY: 'sk-from-protocol',
  };

  function apiKeyOf(
    model: AIModelManagementConfig,
    envMap: Record<string, string | undefined> = env,
  ): string {
    const { service, cleanup } = createService({ env: envMap });
    try {
      return (
        service as unknown as {
          getActiveApiKey: (c: AIModelManagementConfig) => string;
        }
      ).getActiveApiKey(model);
    } finally {
      cleanup();
    }
  }

  it('1. 条目里存的 apiKey 最优先（界面填的必须生效）', () => {
    expect(
      apiKeyOf(entry({ apiKey: 'sk-stored', apiKeyEnvKey: 'DEEPSEEK_API_KEY' })),
    ).toBe('sk-stored');
  });

  it('2. 没存 key 时用条目声明的环境变量（默认 DeepSeek 的路径）', () => {
    expect(apiKeyOf(entry({ apiKeyEnvKey: 'DEEPSEEK_API_KEY' }))).toBe('sk-from-entry-env');
  });

  it('3. 都没有时按协议兜底 OPENAI_API_KEY / ANTHROPIC_API_KEY', () => {
    expect(apiKeyOf(entry({}))).toBe('sk-from-protocol');
    expect(
      apiKeyOf(entry({ protocol: 'anthropic' }), {
        ANTHROPIC_API_KEY: 'sk-ant-protocol',
      }),
    ).toBe('sk-ant-protocol');
  });

  it('声明的环境变量未配置时落到协议兜底，而不是用空串断掉链路', () => {
    expect(
      apiKeyOf(entry({ apiKeyEnvKey: 'NOT_SET_VAR' }), {
        OPENAI_API_KEY: 'sk-from-protocol',
      }),
    ).toBe('sk-from-protocol');
  });
});

describe('isConfigured：默认预置 + 环境变量 key 的组合', () => {
  it('未明确启用模型时，即使环境变量中已有密钥也保持停用', () => {
    const { service, cleanup } = createService({
      env: { DEEPSEEK_API_KEY: 'sk-live' },
      fileContent: undefined, // 无文件 → 默认预置生效
    });
    try {
      expect(service.isConfigured()).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('用户明确启用预置模型且提供密钥后可用', () => {
    const { service, cleanup } = createService({
      env: { DEEPSEEK_API_KEY: 'sk-live' },
      fileContent: {
        schemaVersion: 2,
        models: [
          entry({ id: 'deepseek', apiKeyEnvKey: 'DEEPSEEK_API_KEY', enabled: true }),
        ],
        activeModelId: 'deepseek',
      },
    });
    try {
      expect(service.isConfigured()).toBe(true);
    } finally {
      cleanup();
    }
  });

  it('环境变量没配且没存 key → 未配置（不假装可用）', () => {
    const { service, cleanup } = createService({ env: {} });
    try {
      expect(service.isConfigured()).toBe(false);
    } finally {
      cleanup();
    }
  });
});

describe('toClientModelConfig：key 遮罩对界面可见，密钥本身不外泄', () => {
  function clientOf(model: AIModelManagementConfig, env?: Record<string, string>) {
    const { service, cleanup } = createService({ env });
    try {
      return (
        service as unknown as {
          toClientModelConfig: (c: AIModelManagementConfig) => Record<string, unknown>;
        }
      ).toClientModelConfig(model);
    } finally {
      cleanup();
    }
  }

  it('key 来自环境变量时：遮罩取**解析后真实 key**的前 3 后 3，且不泄漏 key 本体', () => {
    const mockKey = ['abc', '987654', '321'].join('');
    const client = clientOf(entry({ apiKeyEnvKey: 'DEEPSEEK_API_KEY' }), {
      DEEPSEEK_API_KEY: mockKey,
    });
    expect(client.apiKeyConfigured).toBe(true);
    expect(client.apiKeyMask).toBe('abc…321');
    expect(client).not.toHaveProperty('apiKey');
    expect(client).not.toHaveProperty('apiKeyEnvKey');
    expect(JSON.stringify(client)).not.toContain(mockKey);
  });

  it('key 来自条目本身时同样遮罩前 3 后 3', () => {
    const client = clientOf(entry({ apiKey: 'sk-stored-key-abcdef' }), {});
    expect(client.apiKeyMask).toBe('sk-…def');
  });

  it('过短的 key 全遮（前 3 后 3 会重叠）', () => {
    const client = clientOf(entry({ apiKey: 'short' }), {});
    expect(client.apiKeyMask).toBe('******');
  });

  it('没有任何 key：如实报未配置', () => {
    const client = clientOf(entry({}), {});
    expect(client.apiKeyConfigured).toBe(false);
    expect(client.apiKeyMask).toBeUndefined();
  });
});

describe('resolveModelConfigById：Agent 会话的模型选择', () => {
  function serviceWithModels(models: AIModelManagementConfig[], env?: Record<string, string>) {
    const { service, cleanup } = createService({
      env,
      fileContent: { schemaVersion: 2, models, activeModelId: models[0]?.id ?? null },
    });
    return { service, cleanup };
  }

  function resolveById(models: AIModelManagementConfig[], modelId?: string, env?: Record<string, string>) {
    const { service, cleanup } = serviceWithModels(models, env);
    try {
      return {
        result: (
          service as unknown as {
            resolveModelConfigById: (id?: string) => AIModelManagementConfig;
          }
        ).resolveModelConfigById(modelId),
      };
    } finally {
      cleanup();
    }
  }

  const models = [
    entry({ id: 'active-one', displayName: '默认模型', apiKey: 'sk-a' }),
    entry({ id: 'other', displayName: '另一条', apiKeyEnvKey: 'OTHER_KEY' }),
  ];

  it('不传 modelId → 平台「当前使用」的模型', () => {
    expect(resolveById(models, undefined).result.id).toBe('active-one');
  });

  it('传入命中的 id → 用那一条（覆盖生效）', () => {
    expect(resolveById(models, 'other', { OTHER_KEY: 'sk-o' }).result.id).toBe('other');
  });

  it('**不存在的 id 抛可执行错误，绝不静默回落**（否则换了等于没换）', () => {
    expect(() => resolveById(models, 'ghost').result).toThrow(/不存在或已被删除/);
  });

  it('**被停用的模型拒绝使用**，提示先启用', () => {
    const disabled = [entry({ id: 'active-one', apiKey: 'sk-a' }), entry({ id: 'off', enabled: false, apiKey: 'sk-b' })];
    expect(() => resolveById(disabled, 'off').result).toThrow(/已被停用/);
  });

  it('启用但缺 key（环境变量也没配）→ 拒绝并指明去哪补', () => {
    const noKey = [entry({ id: 'active-one', apiKey: 'sk-a' }), entry({ id: 'nokey', apiKeyEnvKey: 'NOT_SET' })];
    expect(() => resolveById(noKey, 'nokey', {}).result).toThrow(/缺少 API Key/);
  });
});

describe('apiKeyEnvKey 的归一化与合并', () => {
  function normalizeOf(input: unknown): AIModelManagementConfig | null {
    const { service, cleanup } = createService({ env: {} });
    try {
      return (
        service as unknown as {
          normalizeModelConfig: (i: unknown) => AIModelManagementConfig | null;
        }
      ).normalizeModelConfig(input);
    } finally {
      cleanup();
    }
  }

  it('小写自动转大写；非法值直接丢弃（可选字段不拖垮整条模型）', () => {
    expect(normalizeOf({ id: 'a', baseUrl: 'https://a.com', defaultModel: 'm', apiKeyEnvKey: 'deepseek_api_key' })?.apiKeyEnvKey).toBe(
      'DEEPSEEK_API_KEY',
    );
    expect(
      normalizeOf({ id: 'a', baseUrl: 'https://a.com', defaultModel: 'm', apiKeyEnvKey: 'not a name!' }),
    ).not.toHaveProperty('apiKeyEnvKey');
  });

  it('合并时：字段缺席 = 保留原值；空串 = 显式清除（与 apiKey 同语义）', () => {
    const { service, cleanup } = createService({ env: {} });
    try {
      const helper = service as unknown as {
        mergeModelConfig: (
          c: AIModelManagementConfig,
          i?: Record<string, unknown>,
        ) => AIModelManagementConfig;
      };
      const current = entry({ apiKeyEnvKey: 'DEEPSEEK_API_KEY' });

      // 只改显示名：环境变量声明必须还在
      const renamed = helper.mergeModelConfig(current, { displayName: '新名字' });
      expect(renamed.apiKeyEnvKey).toBe('DEEPSEEK_API_KEY');

      // 显式清空：声明被移除
      const cleared = helper.mergeModelConfig(current, { apiKeyEnvKey: '' });
      expect(cleared.apiKeyEnvKey).toBeUndefined();
    } finally {
      cleanup();
    }
  });
});
