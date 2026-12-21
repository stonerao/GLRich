import { createHash } from 'node:crypto';
import type { AgentToolCall } from '@w3d/contracts/schemas';
import type { ModelTurn } from '../loop/termination';

/**
 * 录像回放式假模型（FauxProvider）。
 *
 * ## 为什么这是投入产出比最高的一块
 *
 * 模型调用便宜（DeepSeek 档位），所以**录制真实响应做 fixture 的成本极低**；
 * 而收益是整条 harness（循环、护栏、验证器、预算、成本核算）可以在
 * **CI 里零 API 调用、完全确定性地回归**。
 *
 * 这件事必须在主线一起做，而不是事后补：事后补意味着所有既有行为都
 * 没有可回归的基线，而 Agent 的行为恰恰是最容易"改一处坏三处"的地方。
 *
 * ## 一条设计原则
 *
 * **脚本走完时明确报错，绝不返回编造的响应。** 静默返回一个空 turn 会让
 * 循环把它当成正常结束，测试于是"通过"了但什么都没验证 ——
 * 这比测试失败严重得多。
 */

/** fixture 格式版本。改动录制结构时递增，避免旧录像被静默误用。 */
export const FAUX_FIXTURE_VERSION = 1;

export interface FauxFixture {
  version: number;
  /** 录制来源描述，便于追溯（模型名、时间、场景）。 */
  source?: string;
  turns: ModelTurn[];
}

export interface FauxProviderOptions {
  /** 每次调用前的钩子，便于测试观察调用次序。 */
  onCall?: (input: { round: number; callIndex: number }) => void;
}

export interface FauxProvider {
  /** 可直接作为 `LoopDeps.callModel` 传入。 */
  callModel(input: { contextText: string; round: number }): Promise<ModelTurn>;
  /** 已消耗的 turn 数。 */
  readonly consumed: number;
  readonly remaining: number;
}

/** 用固定脚本创建假模型。 */
export function createFauxProvider(
  fixture: FauxFixture | ModelTurn[],
  options: FauxProviderOptions = {},
): FauxProvider {
  const turns = normalizeFixture(fixture);
  let index = 0;

  return {
    async callModel(input) {
      options.onCall?.({ round: input.round, callIndex: index });
      if (index >= turns.length) {
        // 明确失败，而不是返回一个编造的 turn
        throw new Error(
          `FauxProvider 脚本已耗尽（共 ${turns.length} 个 turn，第 ${index + 1} 次被调用）。` +
            '请检查是否出现了未预期的重试或多轮循环 —— 不要放宽断言来让它通过。',
        );
      }
      const turn = turns[index];
      index += 1;
      return cloneTurn(turn);
    },
    get consumed() {
      return index;
    },
    get remaining() {
      return turns.length - index;
    },
  };
}

function normalizeFixture(fixture: FauxFixture | ModelTurn[]): ModelTurn[] {
  if (Array.isArray(fixture)) return fixture;
  if (fixture.version !== FAUX_FIXTURE_VERSION) {
    throw new Error(
      `FauxProvider 录像版本不匹配：期望 ${FAUX_FIXTURE_VERSION}，实际 ${fixture.version}。` +
        '请重新录制，不要手工改版本号。',
    );
  }
  return fixture.turns;
}

/**
 * 深拷贝一份 turn。
 *
 * 必须拷贝：循环会把 turn 的内容写进消息日志，若测试之间共享同一对象，
 * 上一轮的修改会污染下一轮（这类 bug 极难定位）。
 */
function cloneTurn(turn: ModelTurn): ModelTurn {
  return {
    finishReason: turn.finishReason,
    content: turn.content,
    reasoningContent: turn.reasoningContent ?? null,
    usage: turn.usage ? JSON.parse(JSON.stringify(turn.usage)) : null,
    toolCalls: turn.toolCalls?.map(
      (call): AgentToolCall => ({
        id: call.id,
        type: 'function',
        function: { name: call.function.name, arguments: call.function.arguments },
      }),
    ),
  };
}

/**
 * 把真实调用结果录制成 fixture。
 *
 * 录制时**保留原始 usage 的字段形状**（不归一化）—— 归一化发生在 trace 层，
 * 录像保留原样才能在回放中复现"两种缓存字段形状"的真实差异。
 */
export class FauxRecorder {
  private readonly turns: ModelTurn[] = [];

  constructor(private readonly source?: string) {}

  record(turn: ModelTurn): void {
    this.turns.push(cloneTurn(turn));
  }

  /** 从 `LoopDeps.callModel` 包装出一个录制器。 */
  wrap(
    callModel: (input: { contextText: string; round: number }) => Promise<ModelTurn>,
  ): (input: { contextText: string; round: number }) => Promise<ModelTurn> {
    return async (input) => {
      const turn = await callModel(input);
      this.record(turn);
      return turn;
    };
  }

  toFixture(): FauxFixture {
    return {
      version: FAUX_FIXTURE_VERSION,
      source: this.source,
      turns: this.turns.map(cloneTurn),
    };
  }

  toJSON(): string {
    return JSON.stringify(this.toFixture(), null, 2);
  }

  get size(): number {
    return this.turns.length;
  }
}

/**
 * 按输入指纹索引的脚本。
 *
 * 用于"同一输入必须产出同一结果"的确定性断言：把多次运行的录像按
 * 「输入指纹 → turn 序列」存放，回放时若指纹不匹配就明确失败。
 * 这样输入一变（例如上下文装配顺序漂移）测试立刻发现，
 * 而不是悄悄用旧录像通过。
 */
export interface KeyedFauxScript {
  version: number;
  /** 输入指纹 → 该输入的 turn 序列。 */
  byInput: Record<string, ModelTurn[]>;
}

export function createKeyedFauxProvider(
  script: KeyedFauxScript,
  inputFingerprint: string,
): FauxProvider {
  if (script.version !== FAUX_FIXTURE_VERSION) {
    throw new Error(`录像版本不匹配：期望 ${FAUX_FIXTURE_VERSION}，实际 ${script.version}`);
  }
  const turns = script.byInput[inputFingerprint];
  if (!turns) {
    throw new Error(
      `录像中没有该输入指纹的脚本（${inputFingerprint.slice(0, 12)}…）。` +
        '若输入确实变了，请重新录制；若不该变，说明上下文装配出现了漂移。',
    );
  }
  return createFauxProvider(turns);
}

/** 计算输入指纹，用于按输入索引录像。 */
export function fingerprintInput(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}
