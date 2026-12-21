import { AgentRunScope, type AgentPlanDefinition } from '../agent.types';
import type { AgentProviderResult } from '../agent-provider-gateway.service';
import type { AgentToolCatalogService } from '../agent-tool-catalog.service';
import type { CreateAgentRunDto } from '../dto/agent-run.dto';

const toolName = 'update_page_scene_components';
const capability = 'chart.' + toolName;
const normalize = (value: string) => value.trim().normalize('NFKC').toLocaleLowerCase();

function named<T extends { name: string }>(items: T[], value: unknown): T[] {
  return typeof value === 'string'
    ? items.filter(({ name }) => normalize(name) === normalize(value))
    : [];
}

export function pageSceneUpdateRequest(dto: CreateAgentRunDto) {
  const context = dto.context;
  if (dto.scope !== AgentRunScope.CHART || context?.runtimeOnly ||
      !context?.availableActions?.includes(capability) || !context.embeddedScenes?.length) return;
  const input = normalize(dto.input);
  if (!/改名|重命名|修改|调整|改为|设为|位置|旋转|缩放/.test(input)) return;
  const layers = (context.components || []).filter(({ type }) => type.toLowerCase() !== 'w3deditor');
  const scenes = context.embeddedScenes;
  const hasLayer = layers.some(({ name }) => input.includes(normalize(name))) || /二维|文字组件|文本组件|图层/.test(input);
  const hasScene = scenes.some(scene => scene.components?.some(({ name }) => input.includes(normalize(name)))) ||
    /(?:三维|3d)[^。；]*(?:组件|箱体|几何体)/.test(input);
  if (!hasLayer || !hasScene) return;

  return {
    layers, scenes, input,
    prompt: [
      '用户请求同时修改当前页的二维图层和独立内嵌三维组件。只能输出一个 update_page_scene_components 操作。',
      'params 格式为 { "layerRef": "二维图层的完整名称", "layerName": "原文中的新图层名", "sceneRef": "场景完整名称（只有一个可省略）", "componentRef": "三维组件的完整名称", "config": { "name": "原文的新名称", "position": { "x": 6 } } }。',
      'config 只能包含 name、position、rotation、scale，保留用户未点名的轴。仅使用用户原文中明确给出的名称及数值。只给名称，不使用 ID 或序号。两个修改必须同时完整且目标唯一。缺少信息或超出工具能力时返回空 actions。',
      JSON.stringify({
        layers: layers.map(({ name, type }) => ({ name, type })),
        scenes: scenes.map(({ name, editable, components }) => ({
          name, editable, components: components?.map(({ name, type }) => ({ name, type })),
        })),
        userInput: dto.input,
      }),
    ].join('\n'),
  };
}

export function pageSceneUpdatePlan(
  request: NonNullable<ReturnType<typeof pageSceneUpdateRequest>>,
  response: AgentProviderResult,
  catalog: AgentToolCatalogService,
): AgentPlanDefinition {
  const clarify = (summary: string): AgentPlanDefinition => ({ version: 1, summary, steps: [] });
  const [action] = response.actions;
  if (response.actions.length !== 1 || ![toolName, capability].includes(action.type)) {
    return clarify('请明确二维图层及其新名称，以及独立三维场景、三维组件及要修改的名称或坐标。');
  }
  const params = action.params;
  const candidates = named(request.layers, params.layerRef);
  const scenes = params.sceneRef ? named(request.scenes, params.sceneRef) : request.scenes;
  if (candidates.length !== 1 || scenes.length !== 1) return clarify('当前页的图层或三维场景名称无法唯一定位，请提供完整名称。');
  const [layer] = candidates, [scene] = scenes;
  if (!scene.editable) return clarify('该三维场景当前无法直接编辑。引用快照需到源项目编辑，或转为独立场景后再操作。');
  const targets = named(scene.components || [], params.componentRef);
  if (targets.length !== 1) return clarify('当前场景的三维组件名称无法唯一定位，请提供完整名称。');
  const [component] = targets;
  const layerName = typeof params.layerName === 'string' ? params.layerName.trim() : '';
  const changes = params.config;
  const userNamed = (value: unknown) => typeof value === 'string' && Boolean(value.trim()) &&
    value.length <= 160 && request.input.includes(normalize(value));
  const numbers = new Set((request.input.match(/[-+]?\d+(?:\.\d+)?/g) || []).map(Number));
  const coordinatesValid = (value: unknown) => {
    const explicit = (axis: unknown) => typeof axis === 'number' && Number.isFinite(axis) && numbers.has(axis);
    if (Array.isArray(value)) return value.length === 3 && value.every(explicit);
    if (!value || typeof value !== 'object') return false;
    const entries = Object.entries(value);
    return entries.length > 0 && entries.every(([axis, amount]) => ['x', 'y', 'z'].includes(axis) && explicit(amount));
  };
  const validConfig = changes && typeof changes === 'object' && !Array.isArray(changes) &&
    Object.entries(changes).length > 0 && Object.entries(changes).every(([key, value]) =>
      key === 'name' ? userNamed(value) : ['position', 'rotation', 'scale'].includes(key) && coordinatesValid(value));
  if (!userNamed(layer.name) || !userNamed(component.name) || !userNamed(layerName) || !validConfig) {
    return clarify('请在指令中明确两个组件的原名称、新名称或要修改的坐标轴与数值。');
  }
  const tool = catalog.resolve(AgentRunScope.CHART, toolName);
  const input = { layerId: layer.id, layerName, sceneId: scene.componentId, componentId: component.id, config: changes };
  catalog.validateInput(tool, input);
  return {
    version: 1,
    summary: `将二维图层「${layer.name}」改名为「${layerName}」，并更新「${scene.name}」中的三维组件「${component.name}」。一次保存，可整体撤销。`,
    steps: [{ key: 'step-1', title: '同时修改二维图层与内嵌三维组件', toolName: capability, input, dependsOn: [],
      riskLevel: tool.riskLevel, executionTarget: tool.executionTarget, requiresConfirmation: tool.requiresConfirmation }],
  };
}
