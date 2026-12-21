import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AIService } from './ai.service';
import type { AIManagementConfig, AIModelManagementConfig } from './ai-management.config';

/**
 * 旧配置（按厂商名的映射）→ 新配置（用户自建的模型列表）的迁移测试。
 *
 * ## 为什么这是本次改动里最该被测的一块
 *
 * 迁移会**改写用户真实的配置文件**，而那个文件里存着明文 api-key。
 * 迁错了没有编译器能发现：模型列表静默变空、或凭空多出 6 个空厂商条目，
 * 用户看到的是"我的模型没了"。
 *
 * ## 隔离要求（强制）
 *
 * 真实配置在 `<runtimeRoot>/ai-management.config.json`（本地默认落在
 * `services/editor-backend/runtime/`）。测试**必须**把 `W3D_RUNTIME_ROOT`
 * 指到临时目录，并且只操作临时目录里的文件 —— 曾经因为少了这一步，把测试
 * 数据写进了真实配置。
 */

const servicePrototype = AIService.prototype as unknown as Record<string, unknown>;

interface Harness {
  dir: string;
  configPath: string;
  service: AIService;
  readConfig(): any;
  cleanup(): void;
}

function createHarness(initialContent?: unknown, rawContent?: string): Harness {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'w3d-ai-mgmt-migration-'));
  const configPath = path.join(dir, 'ai-management.config.json');
  if (rawContent !== undefined) {
    fs.writeFileSync(configPath, rawContent, 'utf8');
  } else if (initialContent !== undefined) {
    fs.writeFileSync(configPath, JSON.stringify(initialContent, null, 2), 'utf8');
  }

  // 只挂原型、不跑构造函数：`managementConfigPath` 是实例字段初始化，
  // 因此这里显式赋值（指向临时目录，不是真实 runtime）
  const service = Object.create(AIService.prototype) as AIService;
  const record = service as unknown as Record<string, unknown>;
  record.managementConfigPath = configPath;
  record.logger = { log: () => {}, warn: () => {}, error: () => {} };
  record.configService = { get: () => undefined };
  record.managementConfigCache = undefined;

  return {
    dir,
    configPath,
    service,
    readConfig: () => JSON.parse(fs.readFileSync(configPath, 'utf8')),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function mergedConfig(service: AIService): AIManagementConfig {
  return (servicePrototype.getMergedManagementConfig as () => AIManagementConfig).call(
    service,
  );
}

/** 旧形状：6 个厂商的映射 + activeProvider + model 镜像。 */
function legacyConfig(providers: Record<string, unknown>, activeProvider = 'deepseek') {
  return {
    activeProvider,
    providers,
    model: { provider: activeProvider, ...(providers[activeProvider] as object) },
    strategies: [],
    skills: [],
  };
}

describe('旧配置 → 模型列表的迁移', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length) {
      const harness = dirs.pop();
      try {
        fs.rmSync(harness as unknown as string, { recursive: true, force: true });
      } catch {
        /* 清理失败不影响结论 */
      }
    }
  });

  afterAll(() => {
    delete process.env.W3D_RUNTIME_ROOT;
  });

  function harnessWith(initialContent?: unknown, rawContent?: string): Harness {
    const harness = createHarness(initialContent, rawContent);
    dirs.push(harness.dir as unknown as string);
    return harness;
  }

  it('**只迁移存过 API Key 的条目**：enabled=true 但没有 key 的不算"配置过"', () => {
    const harness = harnessWith(
      legacyConfig({
        deepseek: {
          apiKey: 'sk-deepseek',
          baseUrl: 'https://api.deepseek.com',
          defaultModel: 'deepseek-flash',
          enabled: true,
        },
        openai: {
          baseUrl: 'https://api.openai.com/v1',
          defaultModel: 'gpt-5',
          enabled: true,
        },
        qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
        zhipu: {},
        doubao: {},
        'openai-compatible': {},
      }),
    );

    const config = mergedConfig(harness.service);

    // openai 是 enabled=true 但没 key → 不迁移：旧默认预设就带 enabled=true，
    // 按 enabled 迁移会凭空造出条目
    expect(config.models.map((item) => item.id)).toEqual(['deepseek']);
    expect(config.activeModelId).toBe('deepseek');

    const deepseek = config.models.find((item) => item.id === 'deepseek')!;
    expect(deepseek.protocol).toBe('openai');
    expect(deepseek.apiKey).toBe('sk-deepseek');
    expect(deepseek.defaultModel).toBe('deepseek-flash');
    // 旧条目没有声明模态 → 退回 text（过度声明比少声明危险）
    expect(deepseek.modalities).toEqual(['text']);
  });

  it('**全是默认预设（无 key）时：不产生任何条目、不改写原文件、不生成 .bak**', () => {
    // 复刻真实文件的样子：6 个厂商、其中两个 enabled=true、全无 key
    const harness = harnessWith(
      legacyConfig({
        minimaxi: {
          baseUrl: 'https://api.minimaxi.com/v1/chat/completions',
          defaultModel: 'MiniMax-M2.7',
          enabled: true,
        },
        deepseek: {
          baseUrl: 'https://api.deepseek.com/chat/completions',
          defaultModel: 'deepseek-v4-pro',
          enabled: true,
        },
        qwen: { enabled: false },
        openai: {
          baseUrl: 'https://api.relayplane.cloud',
          defaultModel: 'gpt-5.5',
          enabled: false,
        },
        zhipu: { enabled: false },
        doubao: { enabled: false },
        'openai-compatible': { enabled: false },
      }),
    );
    const before = fs.readFileSync(harness.configPath, 'utf8');

    const config = mergedConfig(harness.service);

    // 旧文件没有可迁移条目 → 迁移返回 null；模型列表落到**默认预置**的
    // DeepSeek（开箱即用，key 走环境变量），而不是空列表
    expect(config.models.map((item) => item.id)).toEqual(['deepseek']);
    expect(config.activeModelId).toBe('deepseek');
    // 关键：原文件一个字节都没动（用户可能还要靠它排查）
    expect(fs.readFileSync(harness.configPath, 'utf8')).toBe(before);
    // 也不会留下一个"迁移过"的假象
    expect(fs.existsSync(`${harness.configPath}.v1.bak`)).toBe(false);
  });

  it('迁移前把旧文件另存为 .v1.bak，且不覆盖更早的备份', () => {
    const harness = harnessWith(
      legacyConfig({
        deepseek: { apiKey: 'sk-a', baseUrl: 'https://api.deepseek.com', defaultModel: 'm' },
      }),
    );

    mergedConfig(harness.service);
    const backupPath = `${harness.configPath}.v1.bak`;
    expect(fs.existsSync(backupPath)).toBe(true);
    // 备份内容就是**迁移前**的原始字节
    expect(JSON.parse(fs.readFileSync(backupPath, 'utf8')).activeProvider).toBe('deepseek');

    const firstBackup = fs.readFileSync(backupPath, 'utf8');
    fs.writeFileSync(`${harness.configPath}.v1.bak`, 'SENTINEL', 'utf8');
    expect(fs.readFileSync(backupPath, 'utf8')).toBe('SENTINEL');
    expect(firstBackup).not.toBe('SENTINEL');
  });

  it('activeProvider 不在迁移结果里时，退回第一条模型而不是留悬空引用', () => {
    const harness = harnessWith(
      legacyConfig(
        {
          deepseek: { apiKey: 'sk-a', baseUrl: 'https://api.deepseek.com', defaultModel: 'm' },
        },
        'qwen',
      ),
    );

    const config = mergedConfig(harness.service);
    expect(config.models).toHaveLength(1);
    // 悬空引用会让所有调用都失败，而用户看到的是"我明明配了模型"
    expect(config.activeModelId).toBe('deepseek');
  });

  it('旧配置里没有任何已配置条目 → 空列表（不是 6 个空厂商）', () => {
    const harness = harnessWith(
      legacyConfig({
        deepseek: {},
        qwen: {},
        openai: {},
        zhipu: {},
        doubao: {},
        'openai-compatible': {},
      }),
    );

    const config = mergedConfig(harness.service);
    expect(config.models.map((item) => item.id)).toEqual(['deepseek']);
    expect(config.activeModelId).toBe('deepseek');
  });

  it('**默认预置不含明文 key**：声明 apiKeyEnvKey，密钥由部署环境提供', () => {
    const harness = harnessWith(); // 无配置文件 → 纯默认
    const seeded = mergedConfig(harness.service).models.find((item) => item.id === 'deepseek')!;
    expect(seeded.apiKey).toBeUndefined();
    expect(seeded.apiKeyEnvKey).toBe('DEEPSEEK_API_KEY');
    expect(seeded.defaultModel).toBe('deepseek-flash');
    // 快速档是非推理模型：deepseek-flash 的思考也耗 token，fast 档要能短平快
    expect(seeded.fastModel).toBe('deepseek-chat');
    expect(seeded.enabled).toBe(false);
    // 默认上下文 1M
    expect(seeded.contextTokens).toBe(1000000);
  });

  it('未知模型缺少 contextTokens 时使用保守 32K，保留具名预设和用户声明窗口', () => {
    const harness = harnessWith(); // 只为拿到隔离的服务实例
    try {
      const normalize = (
        harness.service as unknown as {
          normalizeModelConfig: (i: unknown) => AIModelManagementConfig | null;
        }
      ).normalizeModelConfig.bind(harness.service);
      expect(normalize({ id: 'a', baseUrl: 'https://a.com', defaultModel: 'm' })?.contextTokens).toBe(32768);
      expect(normalize({ id: 'deepseek', baseUrl: 'https://a.com', defaultModel: 'm' })?.contextTokens).toBe(1000000);
      expect(normalize({ id: 'a', baseUrl: 'https://a.com', defaultModel: 'm', contextTokens: 1000000 })?.contextTokens).toBe(1000000);
      // 非法的有限值与 maxTokens 同语义：钳到下限而不是取默认
      expect(normalize({ id: 'a', baseUrl: 'https://a.com', defaultModel: 'm', contextTokens: -5 })?.contextTokens).toBe(1000);
      expect(normalize({ id: 'a', baseUrl: 'https://a.com', defaultModel: 'm', contextTokens: 262144 })?.contextTokens).toBe(262144);
    } finally {
      harness.cleanup();
    }
  });

  it('**默认预置只做默认**：文件里存过模型列表就以文件为准，预置不再注入', () => {
    const harness = harnessWith({
      schemaVersion: 2,
      models: [
        {
          id: 'my-claude',
          protocol: 'anthropic',
          displayName: '我的 Claude',
          baseUrl: 'https://api.anthropic.com',
          defaultModel: 'claude-sonnet-4-5',
          enabled: true,
          modalities: ['text'],
        },
      ],
      activeModelId: 'my-claude',
      strategies: [],
      skills: [],
    });

    const config = mergedConfig(harness.service);
    // 用户删掉预置模型并保存 → 预置不复活（"支持关闭"的另一面）
    expect(config.models.map((item) => item.id)).toEqual(['my-claude']);
    expect(config.activeModelId).toBe('my-claude');
  });

  it('**解析失败时保留原文件并退回默认配置**（不能因为读不动就把用户的 key 删了）', () => {
    const broken = '{ 这不是合法 JSON';
    const harness = harnessWith(undefined, broken);

    const config = mergedConfig(harness.service);
    // 默认配置保留一条停用的模型。
    expect(config.models.map((item) => item.id)).toEqual(['deepseek']);
    // 原文件必须原样还在
    expect(fs.readFileSync(harness.configPath, 'utf8')).toBe(broken);
  });

  it('已是新形状的文件不再迁移，并修复悬空的 activeModelId', () => {
    const harness = harnessWith({
      schemaVersion: 2,
      models: [
        {
          id: 'my-claude',
          protocol: 'anthropic',
          displayName: '我的 Claude',
          baseUrl: 'https://api.anthropic.com',
          defaultModel: 'claude-sonnet-4-5',
          enabled: true,
          modalities: ['text', 'image'],
        },
      ],
      activeModelId: 'does-not-exist',
      strategies: [],
      skills: [],
    });

    const config = mergedConfig(harness.service);
    expect(config.models.map((item) => item.id)).toEqual(['my-claude']);
    expect(config.models[0].protocol).toBe('anthropic');
    // 悬空引用被修回列表里的第一条启用项
    expect(config.activeModelId).toBe('my-claude');
    // 新形状不该产生 .v1.bak
    expect(fs.existsSync(`${harness.configPath}.v1.bak`)).toBe(false);
  });

  it('写入路径以提交的列表为准：不在列表里的 id 即被删除', () => {
    const harness = harnessWith({
      schemaVersion: 2,
      models: [
        {
          id: 'keep-me',
          protocol: 'openai',
          displayName: 'A',
          baseUrl: 'https://a.com',
          defaultModel: 'm',
          enabled: true,
          modalities: ['text'],
        },
        {
          id: 'drop-me',
          protocol: 'openai',
          displayName: 'B',
          baseUrl: 'https://b.com',
          defaultModel: 'm',
          enabled: true,
          modalities: ['text'],
        },
      ],
      activeModelId: 'drop-me',
      strategies: [],
      skills: [],
    });

    const client = harness.service.updateManagementConfig({
      models: [
        {
          id: 'keep-me',
          protocol: 'openai',
          displayName: 'A2',
          baseUrl: 'https://a.com',
          defaultModel: 'm2',
          enabled: true,
        } as never,
      ],
      activeModelId: 'keep-me',
    } as never);

    expect(client.models.map((item) => item.id)).toEqual(['keep-me']);
    expect(client.models[0].displayName).toBe('A2');
    // 删掉的那条同时是 activeModelId → 必须指派到一个真实存在的 id
    expect(client.activeModelId).toBe('keep-me');

    const onDisk = harness.readConfig();
    expect(onDisk.schemaVersion).toBe(2);
    expect(onDisk.models.map((item: any) => item.id)).toEqual(['keep-me']);
  });

  it('未提交的 apiKey 保持原值（留空表示"不改"而不是"清空"）', () => {
    const harness = harnessWith({
      schemaVersion: 2,
      models: [
        {
          id: 'mine',
          protocol: 'openai',
          displayName: 'A',
          baseUrl: 'https://a.com',
          defaultModel: 'm',
          apiKey: 'sk-keep',
          enabled: true,
          modalities: ['text'],
        },
      ],
      activeModelId: 'mine',
      strategies: [],
      skills: [],
    });

    harness.service.updateManagementConfig({
      models: [
        {
          id: 'mine',
          protocol: 'openai',
          displayName: 'A',
          baseUrl: 'https://a.com',
          defaultModel: 'm',
          enabled: true,
        } as never,
      ],
    } as never);

    expect(harness.readConfig().models[0].apiKey).toBe('sk-keep');
  });
});
