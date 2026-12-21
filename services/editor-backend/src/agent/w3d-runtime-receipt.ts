import { ConflictException } from '@nestjs/common';
import { AGENT_POINTER_ONLY_MESSAGE, isAgentTrustedPointerCall, validateComponentMethodArguments } from '@w3d/contracts';
import { queryW3DCatalog } from '../ai/w3d/catalog';
import type { Project } from '../projects/entities/project.entity';
import { normalizeProjectPageIds } from '../projects/page-identity';
import type { AgentRun } from './entities/agent-run.entity';
import type { AgentStep } from './entities/agent-step.entity';
import { AgentRunScope } from './agent.types';

type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const rows = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
export const isW3DRuntimeMethod = (name: string) => name === 'w3d.call_component_method';

function components(project: Project, run: AgentRun): RecordValue[] {
  const config = record(project.config);
  if (!run.pageUid) {
    if (project.projectType !== '3d') throw new ConflictException('运行方法的目标不是独立三维工程');
    return rows(record(config.w3dProjectData).components);
  }
  const sceneRefs = rows(record(run.contextJson).embeddedScenes);
  if (sceneRefs.length !== 1) throw new ConflictException('嵌入场景目标不唯一');
  const page = normalizeProjectPageIds(project.id, rows(config.pages)).find(item => item.pageUid === run.pageUid);
  if (!page) throw new ConflictException('运行方法所属页面已不存在');
  let document: RecordValue;
  try { document = record(typeof page.contentJson === 'string' ? JSON.parse(page.contentJson) : page.contentJson); }
  catch { throw new ConflictException('运行方法所属页面内容无效'); }
  function find(list: RecordValue[]): RecordValue | undefined {
    for (const item of list) {
      if (item.id === sceneRefs[0].componentId) return item;
      const child = find([...rows(item.groupList), ...rows(item.childrenList)]);
      if (child) return child;
    }
  }
  const target = find(rows(document.componentList));
  if (!target || (target.key || record(target.chartConfig).key) !== 'W3DEditor') throw new ConflictException('嵌入三维组件已不存在');
  const option = record(target.option);
  if (option.projectSource) throw new ConflictException('引用场景不能执行工程组件方法');
  return rows(record(option.projectData).components);
}

function methodTarget(project: Project, run: AgentRun, step: AgentStep, receipt?: RecordValue) {
  const list = components(project, run), input = step.inputJson;
  const id = (item: RecordValue) => item.id || record(item.config).id;
  let matches: RecordValue[];
  if (input.id || input.componentId) matches = list.filter(item => id(item) === (input.id || input.componentId));
  else if (typeof input.index === 'number') matches = Number.isInteger(input.index) && list[input.index] ? [list[input.index]] : [];
  else if (input.name || input.query || input.type) {
    const text = String(input.name || input.query || '').trim(), candidates = list.filter(item => !input.type || item.type === input.type);
    const exact = candidates.filter(item => id(item) === text || item.name === text);
    matches = text ? exact.length ? exact : candidates.filter(item => String(item.name || '').includes(text)) : candidates;
  } else matches = receipt ? list.filter(item => id(item) === receipt.componentId) : [];
  if (!receipt && !Object.keys(input).some(key => ['id', 'componentId', 'name', 'type', 'query', 'index'].includes(key))) return;
  if (matches.length !== 1) throw new ConflictException('运行方法目标不存在或不唯一');
  const target = matches[0], methodName = String(input.methodName || input.method || '').trim();
  const catalog = queryW3DCatalog({ type: String(target.type || '') });
  const definition = ('component' in catalog ? catalog.component.methods : [])?.find(item => item.name === methodName) as { name: string; params?: Array<{ name: string; type: string; required?: boolean }> } | undefined;
  if (!definition) throw new ConflictException('运行方法不在当前SDK目录中');
  const args = input.args !== undefined ? input.args : input.parameters !== undefined ? input.parameters : [];
  const check = validateComponentMethodArguments(definition, args);
  if (!check.success) throw new ConflictException(check.message);
  if (receipt && (receipt.componentId !== id(target) || receipt.type !== target.type || receipt.methodName !== methodName)) throw new ConflictException('运行方法回执与审批目标不一致');
}

export function assertW3DRuntimeMethod(project: Project, run: AgentRun, step: AgentStep) {
  if (run.scope !== AgentRunScope.W3D || !run.contextJson?.editorInstanceId) throw new ConflictException('运行方法缺少原三维实例');
  if (isAgentTrustedPointerCall(step.toolName, step.inputJson)) throw new ConflictException(AGENT_POINTER_ONLY_MESSAGE);
  methodTarget(project, run, step);
}

export function verifyW3DRuntimeReceipt(project: Project, run: AgentRun, step: AgentStep, result: RecordValue | undefined) {
  assertW3DRuntimeMethod(project, run, step);
  const revision = Number(step.baseRevision);
  if (!result || result.runtimeEffect !== true || result.persisted !== false || result.completed !== true || result.editorInstanceId !== run.contextJson?.editorInstanceId || result.draftRevision !== revision || project.draftRevision !== revision) {
    throw new ConflictException({ code: 'AGENT_RUNTIME_RESULT_INVALID', message: '组件运行回执的实例、完成状态或工程版本不一致' });
  }
  methodTarget(project, run, step, result);
}
