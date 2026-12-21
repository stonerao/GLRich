import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AgentRunContextDto } from './dto/agent-run.dto';

/**
 * 上下文里的项目页面清单（pages）。
 *
 * 模型靠它回答「项目有哪些页面」并按名称引用页面（切换由客户端确定性解析）。
 * 校验必须挡住错误形状（超长名称/非法角色/非数组），否则垃圾数据会直接进模型提示词。
 */
describe('AgentRunContextDto：pages 字段校验', () => {
  const base = {
    source: 'GLOBAL_CHAT',
    editorKind: 'chart',
  };

  const validateContext = (payload: Record<string, unknown>) =>
    validate(plainToInstance(AgentRunContextDto, payload as object));

  const pageErrors = async (page: Record<string, unknown>) => {
    const errors = await validateContext({ ...base, pages: [page] });
    return errors.find(error => error.property === 'pages');
  };

  it('合法页面清单通过校验', async () => {
    const errors = await validateContext({
      ...base,
      pages: [
        { id: 'p1', pageUid: 'u1', name: '首页', isHome: 1, pageRole: 'display' },
        { id: 'p2', pageUid: 'u2', name: '操作端', pageRole: 'control' },
      ],
    });
    expect(errors).toHaveLength(0);
  });

  it('name 超长被拒', async () => {
    expect(await pageErrors({ id: 'p1', pageUid: 'u1', name: 'x'.repeat(300) })).toBeTruthy();
  });

  it('pageRole 非法被拒', async () => {
    expect(await pageErrors({ id: 'p1', pageUid: 'u1', name: '页面', pageRole: 'other' })).toBeTruthy();
  });

  it('pages 非数组被拒', async () => {
    const errors = await validateContext({ ...base, pages: 'not-an-array' });
    expect(errors.find(error => error.property === 'pages')).toBeTruthy();
  });

  it('超过 100 条被拒', async () => {
    const errors = await validateContext({
      ...base,
      pages: Array.from({ length: 101 }, (_, index) => ({
        id: `p${index}`,
        pageUid: `u${index}`,
        name: `页面${index}`,
      })),
    });
    expect(errors.find(error => error.property === 'pages')).toBeTruthy();
  });
  it('页面设计续问接收结构化回答，拒绝伪造 Run 和非法方案数量', async () => {
    const context = { ...base, dashboardDesign: { runId: '11111111-1111-4111-8111-111111111111', answers: { focus: '能耗管理' }, candidateKey: 'B', dataMode: 'pending', candidateCount: 3 } };
    expect(await validateContext(context)).toHaveLength(0);
    expect((await validateContext({ ...context, dashboardDesign: { ...context.dashboardDesign, runId: 'fake' } })).some(error => error.property === 'dashboardDesign')).toBe(true);
    expect((await validateContext({ ...context, dashboardDesign: { ...context.dashboardDesign, candidateCount: 1 } })).some(error => error.property === 'dashboardDesign')).toBe(true);
  });
});
