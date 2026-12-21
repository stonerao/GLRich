import {
  assembleContext,
  buildCatalogBlock,
  computePrefixHash,
  diffPrefix,
  type ContextBlock,
} from './blocks';
import { DEFAULT_FRAME_OPTIONS, FrameManager } from './frames';
import { assertToolPairing, compactHistory, findRoundBoundaries } from './compaction';
import type { MessageLogRow } from '../session/message-log.types';

function stableBlocks(): ContextBlock[] {
  return [
    { key: 'system', cacheClass: 'stable', content: '你是数字孪生编辑器 Agent。' },
    {
      key: 'tool-catalog',
      cacheClass: 'stable',
      content: buildCatalogBlock({
        key: 'tool-catalog',
        items: [
          { name: 'w3d.add_component', risk: 'WRITE' },
          { name: 'w3d.list_components', risk: 'READ' },
          { name: 'data.list', risk: 'READ' },
        ],
        render: (tool) => `${tool.name} (${tool.risk})`,
      }).content,
    },
    {
      key: 'entity-catalog',
      cacheClass: 'stable',
      content: buildCatalogBlock({
        key: 'entity-catalog',
        items: [
          { id: 'c-ac-01', name: 'A栋3层-空调-01' },
          { id: 'c-model', name: '园区主模型' },
        ],
        render: (entity) => `${entity.id} ${entity.name}`,
      }).content,
    },
  ];
}

function volatileBlocks(stateText: string, history: string): ContextBlock[] {
  return [
    { key: 'state', cacheClass: 'volatile', content: stateText },
    { key: 'history', cacheClass: 'volatile', content: history },
  ];
}

describe('assembleContext：顺序稳定是缓存的前提', () => {
  it('输入顺序不影响输出（相关度排序无法泄漏进来）', () => {
    const shuffled = [...stableBlocks()].reverse();
    const canonical = assembleContext([...stableBlocks(), ...volatileBlocks('state-a', 'hist')]);
    const reordered = assembleContext([...shuffled, ...volatileBlocks('state-a', 'hist')]);

    expect(reordered.blocks.map((block) => block.key)).toEqual(
      canonical.blocks.map((block) => block.key),
    );
    expect(reordered.prefixHash).toBe(canonical.prefixHash);
  });

  it('稳定区排在易变区之前，且各自按规范顺序', () => {
    const assembled = assembleContext([
      ...volatileBlocks('s', 'h'),
      ...stableBlocks().reverse(),
    ]);
    expect(assembled.blocks.map((block) => block.key)).toEqual([
      'system',
      'tool-catalog',
      'entity-catalog',
      'state',
      'history',
    ]);
  });

  it('目录块忽略传入顺序，按 key 重排', () => {
    const forward = buildCatalogBlock({
      key: 'tool-catalog',
      items: [{ name: 'b' }, { name: 'a' }],
      render: (item) => item.name,
      sortKey: (item) => item.name,
    });
    const backward = buildCatalogBlock({
      key: 'tool-catalog',
      items: [{ name: 'a' }, { name: 'b' }],
      render: (item) => item.name,
      sortKey: (item) => item.name,
    });

    expect(forward.content).toBe(backward.content);
    expect(forward.content.split('\n')).toEqual(['a', 'b']);
  });

  it('只有易变内容变化时，前缀哈希必须不变（50 倍杠杆所在）', () => {
    const first = assembleContext([...stableBlocks(), ...volatileBlocks('状态A', '历史1')]);
    const second = assembleContext([...stableBlocks(), ...volatileBlocks('状态B', '历史2')]);

    expect(second.prefixHash).toBe(first.prefixHash);
    // 而整体文本确实变了 —— 证明变的是易变区
    expect(second.text).not.toBe(first.text);
  });

  it('稳定区任何一块变化都会改变前缀哈希', () => {
    const baseline = assembleContext([...stableBlocks(), ...volatileBlocks('s', 'h')]);
    const changed = assembleContext([
      { key: 'system', cacheClass: 'stable', content: '你是数字孪生编辑器 Agent。' },
      { key: 'tool-catalog', cacheClass: 'stable', content: 'w3d.list_components (READ)' },
      { key: 'entity-catalog', cacheClass: 'stable', content: 'c-model 园区主模型' },
      ...volatileBlocks('s', 'h'),
    ]);

    expect(changed.prefixHash).not.toBe(baseline.prefixHash);
  });

  it('diffPrefix 能指出到底哪一块变了（排查命中率下降用）', () => {
    const baseline = assembleContext([...stableBlocks(), ...volatileBlocks('s', 'h')]);
    // 只替换工具表这一块，其余保持原样，才能验证 diffPrefix 定位精确
    const changed = assembleContext([
      ...stableBlocks().map((block) =>
        block.key === 'tool-catalog'
          ? { ...block, content: 'w3d.list_components (READ)' }
          : block,
      ),
      ...volatileBlocks('s', 'h'),
    ]);

    const drift = diffPrefix(baseline, changed);
    expect(drift.changed).toBe(true);
    expect(drift.keys).toEqual(['tool-catalog']);
  });

  it('稳定区内容相同但块数量不同时，哈希不同（不会误判命中）', () => {
    const withCatalog = computePrefixHash(stableBlocks());
    const withoutCatalog = computePrefixHash(stableBlocks().slice(0, 1));
    expect(withoutCatalog).not.toBe(withCatalog);
  });
});

describe('FrameManager：去重、降级与长宽比', () => {
  const size = { width: 1024, height: 1024 };

  it('状态指纹与档位都相同时复用帧，不重新渲染', () => {
    const manager = new FrameManager();
    manager.beginRound();
    const first = manager.acquire({ target: '3d', stateHash: 'hash-1', detail: 'low', dataUrl: 'data:a', ...size });

    manager.beginRound();
    const second = manager.acquire({ target: '3d', stateHash: 'hash-1', detail: 'low', dataUrl: 'data:a', ...size });

    expect(second.id).toBe(first.id);
    expect(second.reused).toBe(true);
    expect(manager.activeFrameCount()).toBe(1);
  });

  it('状态变了就要重拍', () => {
    const manager = new FrameManager();
    manager.beginRound();
    const first = manager.acquire({ target: '3d', stateHash: 'hash-1', detail: 'low', dataUrl: 'd', ...size });
    const second = manager.acquire({ target: '3d', stateHash: 'hash-2', detail: 'low', dataUrl: 'd', ...size });

    expect(second.id).not.toBe(first.id);
    expect(second.reused).toBe(false);
  });

  it('档位不同视为不同帧（low 与 high 用途不同，不能互相顶替）', () => {
    const manager = new FrameManager();
    manager.beginRound();
    const low = manager.acquire({ target: '3d', stateHash: 'h', detail: 'low', dataUrl: 'd', ...size });
    const high = manager.acquire({ target: '3d', stateHash: 'h', detail: 'high', dataUrl: 'd', ...size });
    expect(high.id).not.toBe(low.id);
  });

  it('超出保留窗口的帧不再下发原图，改为文字摘要', () => {
    const manager = new FrameManager({ fullFrameRetentionRounds: 1 });
    manager.beginRound();
    const frame = manager.acquire({ target: '3d', stateHash: 'h', detail: 'low', dataUrl: 'd', ...size });

    expect(manager.keepsFullImage(frame)).toBe(true);
    manager.beginRound();
    manager.beginRound();

    expect(manager.keepsFullImage(frame)).toBe(false);
    expect(manager.toContentPart(frame)).toBeNull();
    // 摘要必须带状态指纹与轮次，否则模型会反复重拍同一画面
    expect(manager.toTextSummary(frame)).toContain(frame.stateHash.slice(0, 8));
  });

  it('过宽的长宽比被拒绝，并说明计费原因', () => {
    const manager = new FrameManager();
    expect(() =>
      manager.acquire({
        target: '2d',
        stateHash: 'h',
        detail: 'low',
        width: 3840,
        height: 1080,
        dataUrl: 'd',
      }),
    ).toThrow(/长宽比/);
  });

  it('接近正方形的尺寸被接受（默认上限内）', () => {
    const manager = new FrameManager();
    expect(() =>
      manager.acquire({
        target: '2d',
        stateHash: 'h',
        detail: 'low',
        width: 1280,
        height: 800,
        dataUrl: 'd',
      }),
    ).not.toThrow();
  });

  it('尺寸非法或缺少图像引用时拒绝，绝不静默丢图', () => {
    const manager = new FrameManager();
    expect(() =>
      manager.acquire({ target: '2d', stateHash: 'h', detail: 'low', width: 0, height: 100, dataUrl: 'd' }),
    ).toThrow(/尺寸非法/);
    expect(() =>
      manager.acquire({ target: '2d', stateHash: 'h', detail: 'low', width: 100, height: 100 }),
    ).toThrow(/拒绝静默丢弃图像/);
  });

  it('同一 target 帧数超限时淘汰最旧的', () => {
    const manager = new FrameManager({ maxFramesPerTarget: 2 });
    for (const hash of ['h1', 'h2', 'h3']) {
      manager.beginRound();
      manager.acquire({ target: '3d', stateHash: hash, detail: 'low', dataUrl: 'd', ...size });
    }
    expect(manager.activeFrameCount()).toBe(2);
  });

  it('默认长宽比上限是 1.6（覆盖常见 16:10 视口）', () => {
    expect(DEFAULT_FRAME_OPTIONS.maxAspectRatio).toBe(1.6);
  });
});

describe('compactHistory：压缩不得破坏工具配对', () => {
  const rows: MessageLogRow[] = [
    { role: 'user', content: '第1轮：把设备放到A栋', parts: null, toolCalls: null, toolCallId: null, reasoningContent: null },
    {
      role: 'assistant',
      content: null,
      parts: null,
      toolCalls: [{ id: 'call-1', type: 'function', function: { name: 'w3d.add_component', arguments: '{}' } }],
      toolCallId: null,
      reasoningContent: '先查能力',
    },
    { role: 'tool', content: '{"ok":true}', parts: null, toolCalls: null, toolCallId: 'call-1', reasoningContent: null },
    { role: 'user', content: '第2轮：调整相机', parts: null, toolCalls: null, toolCallId: null, reasoningContent: null },
    { role: 'assistant', content: '已完成', parts: null, toolCalls: null, toolCallId: null, reasoningContent: null },
    { role: 'user', content: '第3轮：导出', parts: null, toolCalls: null, toolCallId: null, reasoningContent: null },
  ];

  it('轮次边界落在 user 消息上（保证工具配对不被切开）', () => {
    expect(findRoundBoundaries(rows)).toEqual([0, 3, 5]);
  });

  it('保留最近 N 轮原文，更早的降级为摘要', () => {
    const result = compactHistory(rows, { keepRecentRounds: 2 });
    expect(result.summarized).toBe(3);
    // 最近两轮原文保留
    expect(result.rows.slice(-3).map((row) => row.content)).toEqual([
      '第2轮：调整相机',
      '已完成',
      '第3轮：导出',
    ]);
  });

  it('压缩后工具配对仍然完整（否则回放 provider 会 400）', () => {
    const result = compactHistory(rows, { keepRecentRounds: 1 });
    expect(assertToolPairing(result.rows).ok).toBe(true);
  });

  it('压缩保留 role 与配对字段：压缩的是内容，不是结构', () => {
    const result = compactHistory(rows, { keepRecentRounds: 1 });
    const toolRow = result.rows.find((row) => row.role === 'tool');
    expect(toolRow?.toolCallId).toBe('call-1');

    const assistantRow = result.rows.find((row) => row.role === 'assistant' && row.toolCalls);
    expect(assistantRow?.toolCalls?.[0].id).toBe('call-1');
  });

  it('压缩区不再下发图像（原图只保留近几轮）', () => {
    const withImage: MessageLogRow[] = [
      {
        role: 'user',
        content: '看图',
        parts: [{ type: 'image', mimeType: 'image/png', dataUrl: 'data:image/png;base64,AA' }],
        toolCalls: null,
        toolCallId: null,
        reasoningContent: null,
      },
      { role: 'user', content: '第2轮', parts: null, toolCalls: null, toolCallId: null, reasoningContent: null },
    ];
    const result = compactHistory(withImage, { keepRecentRounds: 1 });
    expect(result.rows[0].parts).toBeNull();
  });

  it('长内容被截断并标注', () => {
    const long: MessageLogRow[] = [
      { role: 'user', content: 'x'.repeat(500), parts: null, toolCalls: null, toolCallId: null, reasoningContent: null },
      { role: 'user', content: '第2轮', parts: null, toolCalls: null, toolCallId: null, reasoningContent: null },
    ];
    const result = compactHistory(long, { keepRecentRounds: 1, summaryMaxChars: 50 });
    expect(result.rows[0].content).toContain('已压缩');
    expect(result.rows[0].content!.length).toBeLessThan(70);
  });

  it('空历史不抛错', () => {
    expect(compactHistory([])).toEqual({ rows: [], summarized: 0, dropped: 0, protectedPairs: 0 });
  });

  it('assertToolPairing 能抓出孤儿 tool_call', () => {
    const broken: MessageLogRow[] = [
      {
        role: 'assistant',
        content: null,
        parts: null,
        toolCalls: [{ id: 'call-x', type: 'function', function: { name: 'f', arguments: '{}' } }],
        toolCallId: null,
        reasoningContent: null,
      },
    ];
    const check = assertToolPairing(broken);
    expect(check.ok).toBe(false);
    expect(check.orphans).toEqual(['call-x']);
  });
});
