import { AIService } from './ai.service';

/**
 * Agent 动作输出被截断时的**抢救**与**如实告知**。
 *
 * 为什么值得单测：这不是理论问题。实测踩过——用户说"所有的数据需要给出模拟数据"，
 * 模型按旧动作协议一次性输出 19 个组件的动作，超出 token 上限被截断，于是：
 *  - 整段 JSON 解析失败 → actions 为空 → **一个组件都没改**；
 *  - 回退逻辑把模型原文当正文 → 聊天里糊了几千字裸 JSON。
 *
 * 所以两条不变式要锁住：
 *  1. 截断时**尽量救回已写完整的动作**，而不是全丢；
 *  2. 解析失败时**绝不把协议原文当正文**回给用户，而是给可执行提示。
 */
describe('parseAgentResponse：截断输出的抢救与告知', () => {
  function createService(): AIService {
    const service = Object.create(AIService.prototype) as AIService;
    (service as unknown as Record<string, unknown>).logger = {
      log: () => {},
      warn: () => {},
      error: () => {},
    };
    return service;
  }

  function parse(response: string) {
    const service = createService();
    return (
      service as unknown as {
        parseAgentResponse: (r: string) => {
          message: string;
          actions: Array<{ type: string; params: Record<string, unknown> }>;
        };
      }
    ).parseAgentResponse(response);
  }

  const action = (id: string) =>
    `{"type":"update_component","params":{"id":"${id}","config":{"value":12.86,"unit":"万吨"}}}`;

  it('正常 JSON：动作与正文都原样带出（回归基线）', () => {
    const result = parse(
      `{"message":"已补充模拟数据","actions":[${action('c1')},${action('c2')}]}`,
    );
    expect(result.message).toBe('已补充模拟数据');
    expect(result.actions).toHaveLength(2);
    expect(result.actions[0].type).toBe('update_component');
    expect(result.actions[0].params.id).toBe('c1');
  });

  it('**截断在数组中间：救回已完整的动作，并如实说明只保留了一部分**', () => {
    // 第 3 个动作写到一半就被截断（模拟 token 用尽）
    const truncated = `{"message":"将为当前大屏中所有数据类组件补充模拟数据（含 5 个核心指标卡）","actions":[${action(
      'c1',
    )},${action('c2')},{"type":"update_component","params":{"id":"c3","componentId":"c3","config":{"value":`;

    const result = parse(truncated);
    expect(result.actions).toHaveLength(2);
    expect(result.actions.map(item => item.params.id)).toEqual(['c1', 'c2']);
    // 用户必须知道"只改了一部分"，否则会以为全改完了
    expect(result.message).toContain('截断');
    expect(result.message).toContain('2');
  });

  it('**完全不合法时：不把协议原文当正文**，改为可执行提示', () => {
    const broken = '{"message":"补充数据","actions":[{"type":"update_component","params":{"id":"c1","config":{';
    const result = parse(broken);
    // 关键：正文里不能出现协议字段（以前就是整段 JSON 糊在气泡里）
    expect(result.message).not.toContain('"actions"');
    expect(result.message).not.toContain('update_component');
    expect(result.message).toMatch(/拆小|重试/);
  });

  it('模型返回纯文本（非协议）时原样作为正文，不被误判', () => {
    const result = parse('当前页面有 19 个数据类组件，我可以逐个补充模拟数据。');
    expect(result.message).toBe('当前页面有 19 个数据类组件，我可以逐个补充模拟数据。');
    expect(result.actions).toHaveLength(0);
  });

  it('动作缺少 params 时被过滤（保持既有的结构校验）', () => {
    const result = parse(
      `{"message":"x","actions":[{"type":"update_component"},${action('c1')}]}`,
    );
    expect(result.actions).toHaveLength(1);
    expect(result.actions[0].params.id).toBe('c1');
  });

  it('带 markdown 围栏的输出仍能解析（模型偶尔加 ```json）', () => {
    const result = parse(
      '```json\n{"message":"已补充","actions":[' + action('c1') + ']}\n```',
    );
    expect(result.message).toBe('已补充');
    expect(result.actions).toHaveLength(1);
  });
});
