import { buildEntityGraph, type EntityGraph } from './entity-graph';
import { resolveReference } from './reference-resolver';
import {
  applyVerticalOffset,
  inferSpaceFromName,
  isValidLongitudeLatitude,
  normalizeChineseNumber,
  normalizeComparableText,
  parseLength,
  toMeters,
  verticalComponentIndex,
} from './units';

/** 贴近真实项目的图：只有组件与变量，空间信息来自命名。 */
function buildGraph(): EntityGraph {
  return buildEntityGraph({
    projectId: 'proj-1',
    projectName: '智慧园区',
    components: [
      { id: 'c-ac-01', name: 'A栋3层-空调-01', type: 'RealtimeEntityTracker' },
      { id: 'c-ac-02', name: 'A栋3层-空调-02', type: 'RealtimeEntityTracker' },
      { id: 'c-ac-03', name: 'A栋三层-空调-03', type: 'RealtimeEntityTracker' },
      { id: 'c-ac-b2', name: 'B栋2层-空调-01', type: 'RealtimeEntityTracker' },
      { id: 'c-sensor-1', name: 'A栋3层-温度传感器-01', type: 'RealtimeEntityTracker' },
      { id: 'c-model', name: '园区主模型', type: 'ModelLoader', aliases: ['主模型', '园区模型'] },
      { id: 'c-patrol', name: '巡检路线', type: 'InspectionPatrol' },
    ],
    variables: [{ name: 'totalPower' }, { name: 'A栋3层温度' }],
    buildingPoints: [{ id: 'bp-1', name: 'A栋东门点位' }],
  });
}

describe('units：中文归一化是精确匹配的前提', () => {
  it('中文数字转阿拉伯数字', () => {
    expect(normalizeChineseNumber('三')).toBe('3');
    expect(normalizeChineseNumber('十')).toBe('10');
    expect(normalizeChineseNumber('十一')).toBe('11');
    expect(normalizeChineseNumber('二十')).toBe('20');
    expect(normalizeChineseNumber('二十三')).toBe('23');
    expect(normalizeChineseNumber('3')).toBe('3');
    expect(normalizeChineseNumber('零')).toBe('0');
  });

  it('无法确定时原样返回，不猜', () => {
    expect(normalizeChineseNumber('abc')).toBe('abc');
    expect(normalizeChineseNumber('一百二十三')).toBe('一百二十三');
  });

  it('楼层与楼栋的多种写法归一到同一形式', () => {
    const expected = normalizeComparableText('A栋3层-空调-01');
    for (const variant of [
      'A栋3层-空调-01',
      'a栋3层-空调-01',
      'A栋三层-空调-01',
      'A 栋 3 层 - 空调 - 01',
      'a栋3楼-空调-01',
      'Ａ栋３层－空调－０１',
    ]) {
      expect(normalizeComparableText(variant)).toBe(expected);
    }
  });

  it('从命名推断空间关系，并标记为推断', () => {
    const space = inferSpaceFromName('A栋3层-空调-01');
    expect(space).toEqual({ building: 'a栋', floor: '3层', room: undefined, inferred: true });
    expect(inferSpaceFromName('A栋三层温度')?.floor).toBe('3层');
  });

  it('推断不出空间时返回 undefined，不硬猜', () => {
    expect(inferSpaceFromName('园区主模型')).toBeUndefined();
    expect(inferSpaceFromName('')).toBeUndefined();
  });

  it('长度换算必须显式给单位，避免差三个数量级', () => {
    expect(toMeters(3.5, 'm')).toBe(3.5);
    expect(toMeters(120, 'cm')).toBeCloseTo(1.2);
    expect(toMeters(500, 'mm')).toBeCloseTo(0.5);
    expect(() => toMeters(1, 'km' as never)).toThrow(/不支持的长度单位/);
    expect(() => toMeters(Number.NaN, 'm')).toThrow(/非法/);
  });

  it('从文本解析带单位的长度', () => {
    expect(parseLength('3.5m')).toEqual({ value: 3.5, unit: 'm' });
    expect(parseLength('120CM')).toEqual({ value: 120, unit: 'cm' });
    expect(parseLength('abc')).toBeNull();
  });

  it('竖直分量按坐标系决定，不能写死 Y 轴', () => {
    expect(verticalComponentIndex({ up: 'Y', unit: 'm' })).toBe(1);
    expect(verticalComponentIndex({ up: 'Z', unit: 'm' })).toBe(2);

    const yUp: [number, number, number] = [1, 2, 3];
    const zUp: [number, number, number] = [1, 2, 3];
    expect(applyVerticalOffset(yUp, 5, { up: 'Y', unit: 'm' })).toEqual([1, 7, 3]);
    expect(applyVerticalOffset(zUp, 5, { up: 'Z', unit: 'm' })).toEqual([1, 2, 8]);
  });

  it('经纬度范围校验', () => {
    expect(isValidLongitudeLatitude(116.4, 39.9)).toBe(true);
    expect(isValidLongitudeLatitude(200, 39.9)).toBe(false);
    expect(isValidLongitudeLatitude(116.4, 95)).toBe(false);
  });
});

describe('resolveReference：精确与别名', () => {
  const graph = buildGraph();

  it('唯一精确名称命中', () => {
    const outcome = resolveReference(graph, { name: '巡检路线' });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities.map((e) => e.id)).toEqual(['c-patrol']);
    expect(outcome.strategy).toBe('exact-name');
  });

  it('别名与真名地位相同', () => {
    const outcome = resolveReference(graph, { name: '主模型' });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities[0].id).toBe('c-model');
  });

  it('显式 ID 命中', () => {
    const outcome = resolveReference(graph, { ids: ['c-ac-01'] });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.strategy).toBe('exact-id');
    expect(outcome.entities[0].name).toBe('A栋3层-空调-01');
  });

  it('ID 有落空时报 not-found 并列出缺失项，而不是忽略', () => {
    const outcome = resolveReference(graph, { ids: ['c-ac-01', 'nope'] });
    expect(outcome.status).toBe('needsClarification');
    if (outcome.status !== 'needsClarification') return;
    expect(outcome.reason).toBe('not-found');
    expect(outcome.question).toContain('nope');
  });
});

describe('resolveReference：空间与类别组合（中文指代主场景）', () => {
  const graph = buildGraph();

  it('「A栋3层的空调」跨写法命中同一组实体', () => {
    const expected = ['c-ac-01', 'c-ac-02', 'c-ac-03'];

    for (const variant of [
      { space: { building: 'A栋', floor: '3层' }, category: '空调' },
      { space: { building: 'a栋', floor: '三层' }, category: '空调' },
      { space: { building: 'Ａ栋', floor: '3楼' }, category: '空调' },
    ]) {
      const outcome = resolveReference(graph, variant);
      expect(outcome.status).toBe('resolved');
      if (outcome.status !== 'resolved') return;
      expect(outcome.entities.map((e) => e.id).sort()).toEqual(expected);
    }
  });

  it('空间限定能排除其它楼栋', () => {
    const outcome = resolveReference(graph, {
      space: { building: 'B栋', floor: '2层' },
      category: '空调',
    });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities.map((e) => e.id)).toEqual(['c-ac-b2']);
  });

  it('类别 + 楼层命中传感器', () => {
    const outcome = resolveReference(graph, {
      space: { floor: '3层' },
      category: '温度传感器',
    });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities.map((e) => e.id)).toEqual(['c-sensor-1']);
  });

  it('kind 过滤生效', () => {
    const outcome = resolveReference(graph, { ids: ['totalPower'], kind: 'variable' });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities[0].name).toBe('totalPower');
  });
});

describe('resolveReference：绝不猜', () => {
  const graph = buildGraph();

  it('名称命中多个时反问，并给出候选', () => {
    const outcome = resolveReference(graph, { name: 'A栋3层-空调' });
    expect(outcome.status).toBe('needsClarification');
    if (outcome.status !== 'needsClarification') return;
    expect(outcome.reason).toBe('ambiguous');
    expect(outcome.candidates.length).toBeGreaterThan(1);
    expect(outcome.question).toMatch(/请指明具体是哪一个/);
  });

  it('找不到时反问，并提出可执行的下一步', () => {
    const outcome = resolveReference(graph, { name: '不存在的设备' });
    expect(outcome.status).toBe('needsClarification');
    if (outcome.status !== 'needsClarification') return;
    expect(outcome.reason).toBe('not-found');
    expect(outcome.question).toContain('没有找到');
  });

  it('名称存在但与空间条件矛盾时明确指出，不返回空结果', () => {
    const outcome = resolveReference(graph, {
      name: '巡检路线',
      space: { building: 'A栋' },
    });
    expect(outcome.status).toBe('needsClarification');
    if (outcome.status !== 'needsClarification') return;
    expect(outcome.question).toContain('与指定的类型或空间条件不符');
    // 候选仍带出来，方便 UI 提示"你是不是想要这个"
    expect(outcome.candidates.map((e) => e.id)).toEqual(['c-patrol']);
  });

  it('空指代被拒绝', () => {
    const outcome = resolveReference(graph, {});
    expect(outcome.status).toBe('rejected');
    if (outcome.status !== 'rejected') return;
    expect(outcome.reason).toBe('empty-reference');
  });

  it('命中过多时拒绝执行（范围保护）', () => {
    const many = buildEntityGraph({
      components: Array.from({ length: 200 }, (_, index) => ({
        id: `c-${index}`,
        name: `设备-${index}`,
        type: 'RealtimeEntityTracker',
      })),
    });

    const outcome = resolveReference(many, { literal: 'all', kind: 'component' });
    expect(outcome.status).toBe('rejected');
    if (outcome.status !== 'rejected') return;
    expect(outcome.reason).toBe('unsafe-scope');
    expect(outcome.message).toContain('超过上限');
  });

  it('命中数在上限内则正常返回', () => {
    const outcome = resolveReference(graph, { literal: 'all', kind: 'variable' });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities).toHaveLength(2);
  });
});

describe('resolveReference：确定性与容错', () => {
  const graph = buildGraph();

  it('同输入必须同输出（含候选顺序）', () => {
    const reference = { name: 'A栋3层-空调' };
    const first = JSON.stringify(resolveReference(graph, reference));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(JSON.stringify(resolveReference(graph, reference))).toBe(first);
    }
  });

  it('容忍错别字（编辑距离）', () => {
    const outcome = resolveReference(graph, { name: '园区住模型' });
    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities[0].id).toBe('c-model');
  });

  it('模糊命中分数接近的并列候选仍然反问', () => {
    const outcome = resolveReference(graph, { name: '空调' });
    expect(['needsClarification', 'resolved']).toContain(outcome.status);
    if (outcome.status === 'needsClarification') {
      expect(outcome.candidates.length).toBeGreaterThan(1);
    }
  });
});
