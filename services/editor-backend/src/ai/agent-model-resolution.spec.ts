import { AIService } from './ai.service';
import type { AIModelManagementConfig } from './ai-management.config';
import type { ProviderMessage } from '../agent/harness/session/message-log.types';

/**
 * 「AI Agent 使用的模型 = AI 管理里选择的那一个」的回归测试。
 *
 * 为什么值得单测：这条要求最容易在重构中静默失效 ——
 * 如果 Agent 另有一套默认值，就会出现"平台管理里改了配置、Agent 还在用旧的"，
 * 而两边各自都"正常工作"，没有任何报错信号。
 *
 * 用一个只挂原型、不跑构造函数的实例来隔离依赖：`resolveAgentModelConfig`
 * 只依赖 `getActiveModelConfig` / `getActiveApiKey` 两个私有方法，
 * 把这两个替换掉就能精确验证"它确实从活动配置取值"。
 */

function createServiceWithActive(config: Partial<AIModelManagementConfig>, apiKey = 'sk-live') {
  const service = Object.create(AIService.prototype) as AIService;
  const full: AIModelManagementConfig = {
    id: 'my-deepseek',
    protocol: 'openai',
    displayName: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-flash',
    advancedModel: 'deepseek-v4-pro',
    fastModel: 'deepseek-v4-flash',
    temperature: 0.7,
    maxTokens: 2000,
    contextTokens: 1000000,
    timeoutMs: 60000,
    enabled: true,
    modalities: ['text'],
    ...config,
  };
  jest
    .spyOn(service as unknown as { getActiveModelConfig: () => AIModelManagementConfig }, 'getActiveModelConfig')
    .mockReturnValue(full);
  jest
    .spyOn(service as unknown as { getActiveApiKey: (c: unknown) => string }, 'getActiveApiKey')
    .mockReturnValue(apiKey);
  return service;
}

describe('resolveAgentModelConfig：Agent 用的就是"当前使用"的那一套', () => {
  it('modelId / protocol / baseUrl / apiKey 全部取自活动配置，不另立默认值', () => {
    const service = createServiceWithActive({});
    const resolved = service.resolveAgentModelConfig();

    expect(resolved.modelId).toBe('my-deepseek');
    expect(resolved.protocol).toBe('openai');
    expect(resolved.baseUrl).toBe('https://api.deepseek.com');
    expect(resolved.apiKey).toBe('sk-live');
  });

  it('**用 defaultModel**（主循环要稳定可用的模型，advanced 留给显式重推理）', () => {
    const resolved = createServiceWithActive({
      defaultModel: 'my-default',
      advancedModel: 'my-advanced',
    }).resolveAgentModelConfig();

    expect(resolved.model).toBe('my-default');
    expect(resolved.model).not.toBe('my-advanced');
  });

  it('带上 timeoutMs（否则 Agent 会用自己的默认超时，与平台配置不一致）', () => {
    const resolved = createServiceWithActive({ timeoutMs: 12345 }).resolveAgentModelConfig();
    expect(resolved.timeoutMs).toBe(12345);
  });

  it('模态声明被原样带出，供调用前做能力校验', () => {
    const resolved = createServiceWithActive({ modalities: ['text', 'image'] }).resolveAgentModelConfig();
    expect(resolved.modalities).toEqual(['image', 'text']);
  });

  it('模态为空 / 非法时退回 text（不让模型变成"什么都干不了"）', () => {
    expect(createServiceWithActive({ modalities: [] }).resolveAgentModelConfig().modalities).toEqual([
      'text',
    ]);
    expect(
      createServiceWithActive({ modalities: ['garbage'] as never }).resolveAgentModelConfig()
        .modalities,
    ).toEqual(['text']);
  });

  it('换一条自建模型（含 Anthropic 协议），解析结果跟着变（证明不是硬编码）', () => {
    const resolved = createServiceWithActive({
      id: 'my-claude',
      protocol: 'anthropic',
      baseUrl: 'https://api.anthropic.com',
      defaultModel: 'claude-sonnet-4-5',
      modalities: ['text', 'image'],
    }).resolveAgentModelConfig();

    expect(resolved.modelId).toBe('my-claude');
    expect(resolved.protocol).toBe('anthropic');
    expect(resolved.model).toBe('claude-sonnet-4-5');
    expect(resolved.modalities).toContain('image');
  });

  it('未添加任何模型时**抛错而不是回落到某个默认模型**，且提示可执行', () => {
    const service = Object.create(AIService.prototype) as AIService;
    jest
      .spyOn(
        service as unknown as { getActiveModelConfig: () => AIModelManagementConfig | null },
        'getActiveModelConfig',
      )
      .mockReturnValue(null);

    expect(() => service.resolveAgentModelConfig()).toThrow(/尚未添加任何 AI 模型/);
  });
});

describe('Agent 实际请求使用会话模型和完整历史', () => {
  it.each([false, true])('图片输入=%s：请求不会回到平台默认模型', async (vision) => {
    const service = createServiceWithActive({});
    const selected = {
      id: 'selected', protocol: 'openai', defaultModel: 'selected-text',
      advancedModel: 'selected-vision', enabled: true, maxTokens: 8192,
    } as AIModelManagementConfig;
    const internals = service as unknown as {
      resolveModelConfigById(id?: string): AIModelManagementConfig;
      requestCompletionWithModelConfig(config: AIModelManagementConfig, payload: Record<string, unknown>): Promise<unknown>;
      withDefaultAIRules(prompt: string): string;
    };
    jest.spyOn(internals, 'resolveModelConfigById').mockReturnValue(selected);
    jest.spyOn(internals, 'withDefaultAIRules').mockImplementation(prompt => prompt);
    jest.spyOn(service, 'isConfigured').mockReturnValue(false);
    const request = jest.spyOn(internals, 'requestCompletionWithModelConfig').mockResolvedValue({
      choices: [{ message: { content: '{"message":"继续原需求","actions":[]}' }, finish_reason: 'stop' }],
    });
    const history: ProviderMessage[] = [
      { role: 'user', content: '需要生成高铁站数字孪生项目' },
      { role: 'assistant', content: null, reasoning_content: '原始思考', tool_calls: [
        { id: 'call-1', type: 'function', function: { name: 'lookup', arguments: '{ "ref": "高铁站" }' } },
      ] },
      { role: 'tool', tool_call_id: 'call-1', content: '未找到模型资源' },
    ];
    const result = await service.agentExecute('确认', undefined, vision ? ['data:image/png;base64,fixture'] : [], 'selected', history);
    expect(result.message).toBe('继续原需求');
    expect(request).toHaveBeenCalledWith(selected, expect.objectContaining({
      model: vision ? 'selected-vision' : 'selected-text',
    }));
    const messages = request.mock.calls[0][1].messages as ProviderMessage[];
    expect(messages.slice(1, 4)).toEqual(history);
    expect(messages[2]).toBe(history[1]);
    expect(messages[4].content).toEqual(vision ? [
      { type: 'text', text: '确认' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,fixture' } },
    ] : '确认');
  });
});
