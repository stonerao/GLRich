import { BadGatewayException, BadRequestException } from '@nestjs/common';
import type { AIService } from '../ai/ai.service';
import type { AgentAttachmentService } from './agent-attachment.service';
import { adapterFor } from './harness/provider/protocol';
import { fetchWithResponseDeadline } from '../ai/ai-provider-response-deadline';

import { buildTool, modelingInstructions, validatePlan } from './desktop-recipe';

const label = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 60;
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};

const toolName = 'build_blender_model';
export async function modelingReferences(files: AgentAttachmentService, userId: string, conversationId: string, projectId: string | null, payload: unknown) {
  const body = record(payload);
  const ids = body.attachmentIds ?? [];
  if (!Array.isArray(ids) || ids.length > 8 || !ids.every(id => typeof id === 'string' && /^[a-f\d-]{36}$/i.test(id))) throw new BadRequestException('无效的建模附件');
  const attachments = await files.getReadyForRun(userId, ids as string[], projectId ?? undefined);
  if (attachments.some(file => file.conversationId && file.conversationId !== conversationId)) throw new BadRequestException('附件属于另一段对话');
  const references = attachments.filter(file => file.extractedText).map(file => file.extractedText!.slice(0, 6000));
  const images = await files.readVisionDataUrls(userId, attachments);
  return { images, references };
}

export async function desktopModelingPlan(ai: AIService, files: AgentAttachmentService, userId: string, conversationId: string, projectId: string | null, payload: unknown, signal: AbortSignal) {
  const body = record(payload);
  if (!projectId || body.projectId !== projectId || !label(body.modelId || 'default') ||
      typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 6000 ||
      !Array.isArray(body.skills) || body.skills.length > 2 ||
      !body.skills.every(value => {
        const skill = record(value);
        return typeof skill.id === 'string' && /^(blender-modeling|blender-web-modeling-standard|skill:[a-f0-9-]{36})$/.test(skill.id) && typeof skill.guidance === 'string' && skill.guidance.length <= 14000;
      }) || JSON.stringify(body.previous ?? null).length > 12000) throw new BadRequestException('建模上下文或技能超出范围');
  const system = modelingInstructions(body.skills.map(value => String(record(value).guidance)));
  const { images, references } = await modelingReferences(files, userId, conversationId, projectId, body);
  const config = ai.resolveAgentModelConfig(body.modelId as string | undefined);
  if (images.length && !config.modalities.includes('image')) throw new BadRequestException('请选择支持图片的模型');
  const adapter = adapterFor(config.protocol), content = JSON.stringify({ request: body.prompt, previous: body.previous ?? null, referenceDocuments: references });
  const http = adapter.buildHttpRequest({ model: config.model, tools: [buildTool], maxTokens: 8192,
    messages: [{ role: 'system', content: system }, { role: 'user', content: images.length
      ? [{ type: 'text', text: content }, ...images.map(url => ({ type: 'image_url' as const, image_url: { url } }))] : content }] }, config);
  if (body.assistant) {
    const previous = record(body.assistant), receipt = record(body.receipt), callId = receipt.tool_call_id;
    if (previous.role !== 'assistant' || typeof callId !== 'string' || callId.length > 160 ||
        JSON.stringify(previous).length > 100000 || receipt.role !== 'tool' || receipt.content !== '已导出工作副本、GLB 和预览图') throw new BadRequestException('工具回执不完整');
    const messages = http.body.messages as unknown[];
    if (config.protocol === 'anthropic') {
      if (!Array.isArray(previous.content) || !previous.content.some(value => { const b = record(value); return b.type === 'tool_use' && b.name === toolName && b.id === callId; })) throw new BadRequestException('工具回执不匹配');
      messages.push(previous, { role: 'user', content: [{ type: 'tool_result', tool_use_id: callId, content: receipt.content }] });
    } else {
      if (!Array.isArray(previous.tool_calls) || previous.tool_calls.length !== 1 || record(previous.tool_calls[0]).id !== callId ||
          record(record(previous.tool_calls[0]).function).name !== toolName) throw new BadRequestException('工具回执不匹配');
      messages.push(previous, receipt);
    }
    delete http.body.tools;
    delete http.body.tool_choice;
  }
  const reply = await fetchWithResponseDeadline({ url: http.url, init: { method: 'POST', headers: http.headers, redirect: 'error', signal, body: JSON.stringify(http.body) },
    timeoutMs: config.timeoutMs, timeoutMessage: '所选建模模型请求超时' });
  if (!reply.response.ok) { reply.cancel(); throw new BadGatewayException('建模模型返回 HTTP ' + reply.response.status); }
  const raw = record(await reply.consume(r => r.json())), { turn } = adapter.parseResponse(raw);
  const assistant = config.protocol === 'anthropic' ? { role: raw.role, content: raw.content } : record(Array.isArray(raw.choices) ? raw.choices[0] : null).message;
  if (turn.toolCalls?.length) {
    const [call] = turn.toolCalls;
    if (body.assistant || turn.toolCalls.length !== 1 || call.function.name !== toolName) throw new BadGatewayException('模型请求了本轮范围之外的工具');
    let plan: Record<string, unknown>;
    try { plan = record(JSON.parse(call.function.arguments)); } catch { throw new BadGatewayException('模型返回了无效的建模参数'); }
    try { return { turn, assistant, plan: validatePlan(plan) }; }
    catch (error) { throw new BadGatewayException((error as Error).message); }
  }
  return { turn, assistant };
}
