import { BadRequestException } from '@nestjs/common';
import type { AgentClarification } from '@w3d/contracts/schemas';
import { AgentRunScope, AgentRunStatus, type AgentPlanDefinition } from './agent.types';
import type { CreateAgentRunDto } from './dto/agent-run.dto';
import type { AgentRun } from './entities/agent-run.entity';
import type { ComponentKnowledge } from '../component-catalog/catalog';

export const clarificationPrompt =
  '先判断本轮是问答还是操作。回答时先给结论，只依据当前组件和工具已声明的能力；缺少可写字段时说明实际支持范围，不虚构属性面板选项，也不要求用户查找 option 路径。请求已清楚且可执行时直接规划。只有缺失的信息会实质改变结果时，返回一个具体问题：clarification 为 {"question":"要确认的问题","options":["第一个可用选项","第二个可用选项"],"inputLabel":"用户可填写的内容"}，最多四个可用选项，没有可信选项时用 []。选项使用用户能理解的名称，不写内部 ID、字段路径或指令。此时 actions 必须为空，requireConfirmation 为 false。';

export function clarificationPlan(clarification: AgentClarification): AgentPlanDefinition {
  return { version: 1, summary: clarification.question, steps: [], clarification };
}

export const pageNameQuestion: AgentClarification = {
  question: '空白页要叫什么？',
  options: [],
  inputLabel: '页面名称（1–100 个字符）',
};

export function resolveClarificationReply(dto: CreateAgentRunDto, parent: AgentRun) {
  const reply = dto.context?.clarification;
  const context = parent.contextJson;
  const question = parent.planJson?.clarification;
  if (!reply || !question || parent.status !== AgentRunStatus.SUCCEEDED || !dto.conversationId ||
    dto.conversationId !== parent.conversationId || dto.scope !== parent.scope ||
    (dto.projectId ?? null) !== parent.projectId || (dto.pageUid ?? null) !== parent.pageUid ||
    dto.context?.resolutionProfile?.key !== context?.resolutionProfile?.key ||
    (dto.scope === AgentRunScope.W3D && dto.context?.editorInstanceId !== context?.editorInstanceId) ||
    dto.context?.referencedComponentId !== context?.referencedComponentId || dto.context?.runtimeOnly ||
    dto.context?.dashboardDesign || dto.attachmentIds?.length) {
    throw new BadRequestException('请在原会话和工作区回答该问题');
  }
  const option = reply.option?.trim(), detail = reply.detail?.trim();
  if ((option && !question.options.includes(option)) || (!option && !detail)) {
    throw new BadRequestException('请选择有效选项或填写补充内容');
  }
  const selectedComponentIds = context?.selectedComponentIds;
  if (selectedComponentIds?.some(id => !dto.context?.components?.some(component => component.id === id))) {
    throw new BadRequestException('原请求所选的组件已不在当前范围，请重新指定目标');
  }
  return {
    request: context?.clarificationOriginalRequest ?? parent.inputText,
    attachmentIds: context?.attachmentIds,
    selectedComponentIds,
    question: question.question,
    option,
    detail,
  };
}

export function earthAppearanceReply(input: string, context: CreateAgentRunDto['context'], knowledge: ComponentKnowledge): AgentPlanDefinition | undefined {
  if (/[，,；;\n]|(?:同时|然后|顺便|并且|并将|并把)/.test(input) ||
    !/主题|颜色|配色|改(?:为|成).{0,12}色|(?:飞线|发光|球体).{0,8}(?:改|变|设|换).{0,5}(?:色|红|绿|蓝|黄|黑|白|紫|橙)/u.test(input)) return;
  const components = context?.components ?? [];
  const named = components.filter(component => component.name && input.includes(component.name));
  const referencedId = context?.referencedComponentId;
  const selectedIds = referencedId ? [referencedId]
    : context?.selectedComponentIds;
  const targets = named.length ? named : components.filter(({ id }) => selectedIds?.includes(id));
  if (targets.length !== 1 || targets[0].type !== 'ThreeEarth01') return;
  const capability = knowledge.entries.find(entry => entry.metadata.key === targets[0].type)?.capability;
  const limitation = capability?.limitations.find(text => text.includes('飞线颜色'));
  if (!limitation || !capability) return;
  return {
    version: 1,
    summary: `「${targets[0].name}」${limitation} ${capability.data.description}`,
    steps: [],
  };
}
