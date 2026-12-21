import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Response } from 'express';
import { currentAIRequestSignal, recordAIRequestTokens } from '../ai/ai-request-context';
import { isTokenCount } from './harness/provider/protocol/types';
import type { ProviderMessage } from './harness/session/message-log.types';

interface DesktopPlanning {
  guidance?: string;
  ask?: (messages: ProviderMessage[]) => Promise<string>;
}
const requests = new AsyncLocalStorage<DesktopPlanning>();
const pending = new Map<string, { owner: string; complete: (text: string | null, promptTokens?: number) => void }>();
export const desktopPlanning = () => requests.getStore();

export function submitDesktopReply(owner: string, value: unknown) {
  const body = value as { ticket?: string; text?: unknown; promptTokens?: unknown };
  const entry = body?.ticket && pending.get(body.ticket);
  if (!entry || entry.owner !== owner) throw new ConflictException('本次规划请求已结束或不属于当前账号');
  if (body.text !== null && (typeof body.text !== 'string' || body.text.length > 262144)) throw new BadRequestException('模型建议超出范围');
  entry.complete(body.text, isTokenCount(body.promptTokens) ? body.promptTokens : undefined);
}

// 仅将模型输入委托给登录的桌面。回传的文本仍须经过原规划、工具目录、审批与版本检查。
export async function streamDesktopPlan(owner: string, modelId: string | undefined, guidance: string | undefined,
  response: Response, signal: AbortSignal, plan: () => Promise<unknown>) {
  const send = (value: unknown) => {
    signal.throwIfAborted();
    if (!response.headersSent) response.status(200).set({ 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    response.write(JSON.stringify(value) + '\n');
  };
  const ask = (messages: ProviderMessage[]) => new Promise<{ text: string; promptTokens?: number }>((resolve, reject) => {
    const deadline = AbortSignal.any([signal, currentAIRequestSignal() ?? signal, AbortSignal.timeout(240000)]);
    deadline.throwIfAborted();
    const ticket = randomUUID();
    const stop = () => complete(null);
    const complete = (text: string | null, promptTokens?: number) => {
      pending.delete(ticket);
      deadline.removeEventListener('abort', stop);
      if (text === null) reject(new Error('个人模型请求未完成'));
      else resolve({ text, promptTokens });
    };
    pending.set(ticket, { owner, complete });
    deadline.addEventListener('abort', stop, { once: true });
    try { send({ ticket, modelId, messages }); }
    catch { stop(); }
  }).then(({ text, promptTokens }) => {
    // 回执来自另一条 HTTP 请求，回到发起规划的异步上下文后再记录。
    recordAIRequestTokens(promptTokens);
    return text;
  });
  try {
    const data = await requests.run({ guidance, ask: modelId?.startsWith('local:') ? ask : undefined }, plan);
    send({ data });
  } catch (error) {
    if (!response.headersSent) throw error;
    if (!signal.aborted) send({ error: '站点未能完成规划，请检查任务记录' });
  }
  response.end();
}
