import { BadRequestException } from '@nestjs/common';
import { availableSceneFeatures, compileSceneRecipe, sceneFeatureDefinitions } from '@w3d/contracts';
import type { SceneRecipeSpec } from '@w3d/contracts/schemas';
import { AgentRiskLevel, AgentRunScope, type AgentPlanDefinition } from '../agent.types';
import type { AgentToolCatalogService } from '../agent-tool-catalog.service';
import type { AgentEmbeddedSceneDto } from '../dto/agent-run.dto';
import type { DashboardDesign, DashboardDesignContinuation, DesignQuestion } from '../dashboard/design/types';
import type { DashboardDraftEnvelope, DashboardDraftTarget } from '../dashboard/dashboard-layout-compiler';
import { getSceneBlueprint, sceneBlueprintCatalog, sceneBlueprints } from './catalog';

export const SCENE_DESIGN_INTENT = /(?:生成|创建|搭建|添加|补充|配置|设置|调整|替换|迁移|修改)(?:(?!保留|保持|沿用|无需|不用|不需要)[^，。；,;\n])*(?:三维场景|场景功能|场景|巡游|漫游|摄像头点位|告警点位|电解槽|车辆定位)/;
export function isOpenExistingSceneRequest(input: string): boolean {
  const [request, ...modifiers] = input.trim().split(/[，。；！？,.!?;\n]+/).map(part => part.trim()).filter(Boolean);
  return /^(?:请|帮我)?(?:只)?(?:打开|进入)(?:当前(?:页面|页)(?:中)?(?:的)?(?:唯一的?)?)?(?:已有的?|现有的?)?(?:三维|3d)编辑器(?:组件)?$/i.test(request || '')
    && modifiers.every(part => /^(?:只打开编辑器|(?:不要|无需|不用|不需要|不)(?:修改|更新|写入|保存)[^，。；,.!;]*?)$/.test(part));
}
function resolveBlueprintName(text: string) {
  const matches = sceneBlueprints.filter(item => text.includes(item.name));
  return matches.length === 1 ? matches[0].key : undefined;
}
const FEATURES: Array<[RegExp, string]> = [[/标签|区域名称/, 'labels'], [/巡游|巡检|巡航|视角/, 'camera-tour'], [/摄像头|监控点|视频点/, 'camera-points'], [/告警点|报警点/, 'alarm-points'], [/车辆|定位|轨迹/, 'vehicle-tracking'], [/电解槽/, 'electrolysis'], [/漫游|第一人称|行走/, 'first-person']];
export const OVERVIEW_PAGE_CREATION_INTENT = /(?:创建|新建|生成|制作|做一个|做个|设计一个|搭建)[^，。；\n]{0,48}(?:经营|业务|运营|生产|能耗|设备)(?:数据)?总览(?:页)?(?=[，。；\n\s]|$)/;
export const PAGE_CREATION_INTENT = new RegExp([
  /(?:生成|创建|新建|搭建|重建)[\s\S]*(?:页面|工作台|驾驶舱|大屏|看板|(?:数字孪生|孪生)[^，。；\n]{0,16}(?:项目|工程))/.source,
  OVERVIEW_PAGE_CREATION_INTENT.source,
].join('|'));
export function buildPageSceneRecipe(text: string, pageUid: string, embeddedScenes: AgentEmbeddedSceneDto[] = [], preferredBlueprint?: string, preset: SceneRecipeSpec['preset'] = 'overview'): SceneRecipeSpec | undefined {
  if (!sceneBlueprints.length) return;
  const blueprintRef = resolveBlueprintName(text) || preferredBlueprint || (embeddedScenes.length === 1 ? embeddedScenes[0].blueprintRef : undefined);
  if (!blueprintRef) return;
  const blueprint = getSceneBlueprint(blueprintRef);
  const supported = availableSceneFeatures(blueprint).map(feature => feature.key);
  const requested = FEATURES.filter(([pattern]) => pattern.test(text)).map(([, key]) => key);
  if (requested.some(key => !supported.includes(key))) throw new BadRequestException('所选场景不支持全部功能，请指定其它场景蓝图或调整功能要求');
  return { blueprintRef, sourceHash: blueprint.source.contentHash, namespace: `page:${pageUid}:${blueprintRef}`, features: requested.length ? requested as SceneRecipeSpec['features'] : supported as SceneRecipeSpec['features'], preset };
}
interface ScenePlanningInput {
  projectId?: string; pageUid?: string; baseRevision?: number; userInput: string;
  contentFingerprint?: string; canvas?: { width?: number; height?: number };
  existingComponentCount: number; embeddedScenes?: AgentEmbeddedSceneDto[]; selectedComponentIds?: string[];
}
export function isSceneDesign(previous?: DashboardDesign) { return previous?.brief.intent === 'scene'; }

export function createSceneDesignPlan(input: ScenePlanningInput, toolCatalog: AgentToolCatalogService, continuation?: DashboardDesignContinuation, previous?: DashboardDesign): AgentPlanDefinition {
  if (!input.projectId || !input.pageUid) throw new BadRequestException('请在项目页面中生成场景功能');
  if (!sceneBlueprints.length) throw new BadRequestException('尚未配置场景蓝图，请使用三维编辑器导入自己的模型');
  const original = previous?.brief.originalInput || input.userInput;
  const answers = { ...previous?.brief.answers, ...continuation?.answers };
  const countMatch = input.userInput.match(/(2|两|二|3|三)\s*套/);
  const candidateCount = continuation?.candidateCount || (countMatch ? (['2', '两', '二'].includes(countMatch[1]) ? 2 : 3) : previous?.brief.candidateCount || 3);
  const context = input.embeddedScenes || [];
  const sceneId = answers.sceneTarget || previous?.candidates[0]?.envelope.draft.scene.targetComponentId;
  const targets = sceneId ? context.filter(scene => scene.componentId === sceneId) : context.filter(scene => input.selectedComponentIds?.includes(scene.componentId));
  const scene = targets.length === 1 ? targets[0] : context.length === 1 ? context[0] : undefined;
  const detected = resolveBlueprintName(`${original}\n${input.userInput}`);
  const blueprintRef = answers.blueprint || detected || previous?.brief.sceneBlueprintRef || scene?.blueprintRef;
  const target: DashboardDraftTarget = {
    projectId: input.projectId, pageUid: input.pageUid, baseProjectRevision: input.baseRevision || null,
    pageEmpty: !input.existingComponentCount, baseContentHash: input.contentFingerprint || '',
    canvas: { width: input.canvas?.width || 2560, height: input.canvas?.height || 1440 },
    baseCanvas: { width: input.canvas?.width || 2560, height: input.canvas?.height || 1440 },
  };
  const questions: DesignQuestion[] = [];
  if (context.length > 1 && !scene) questions.push({ key: 'sceneTarget', title: '要编辑哪个三维场景？', type: 'single', required: true, defaultValue: '', options: context.map(item => ({ value: item.componentId, label: item.name })) });
  if (!blueprintRef) questions.push({ key: 'blueprint', title: '选择场景模型与功能蓝图', type: 'single', required: true, defaultValue: '', options: sceneBlueprintCatalog().map(item => ({ value: item.key, label: item.name })) });
  const blueprint = blueprintRef ? getSceneBlueprint(blueprintRef) : null;
  const supported = blueprint ? availableSceneFeatures(blueprint).map(feature => feature.key) : [];
  const featureInput = answers.features || `${original}\n${input.userInput}`;
  const requested = FEATURES.filter(([pattern]) => pattern.test(featureInput)).map(([, key]) => key);
  const features = [...new Set([...(scene && scene.blueprintRef === blueprintRef ? scene.features : []), ...requested])];
  if (!features.length) features.push(...supported);
  if (blueprint && features.some(key => !supported.includes(key))) questions.push({ key: 'features', title: '当前模型缺少所需功能资源，请选择受支持的功能组合或更换蓝图。', type: 'text', required: true, defaultValue: '', options: [] });
  if (!previous) questions.push({ key: 'generation', title: scene ? '如何应用场景功能？' : '如何创建场景？', type: 'single', required: true, defaultValue: 'merge', options: [{ value: 'merge', label: scene ? '增量添加，保留人工编辑' : '加入当前页面，保留指标布局' }, { value: 'replace', label: '替换三维场景，保留二维页面' }] });
  if (previous) for (const question of previous.questions)
    if (question.required && !answers[question.key] && !questions.some(item => item.key === question.key)) questions.push(question);
  const design: DashboardDesign = {
    phase: 'questions', target, generatedAt: new Date().toISOString(), parentRunId: continuation?.runId,
    brief: { originalInput: original, effectiveInput: original, answers, summary: blueprint ? `${blueprint.name} · ${features.map(key => sceneFeatureDefinitions.find(feature => feature.key === key)?.name || key).join('、')}` : '选择已有场景蓝图，核对生成方式后比较方案', intent: 'scene', sceneBlueprintRef: blueprintRef,
      dataMode: continuation?.dataMode || previous?.brief.dataMode || 'pending', candidateCount, layout: 'digital-twin' },
    questions: questions.slice(0, 3), candidates: [],
  };
  const changed = previous && (previous.target.baseContentHash !== target.baseContentHash || previous.target.pageUid !== target.pageUid);
  if (changed) design.questions = [{ key: 'currentPage', title: '当前页面已变化，请核对场景后重新生成。', type: 'single' as const, required: true, defaultValue: 'refresh', options: [{ value: 'refresh', label: '按当前页面生成' }] }, ...design.questions].slice(0, 3);
  if (previous && blueprint && !design.questions.length && !changed) {
    design.phase = 'proposals';
    const variants = blueprint.key.startsWith('workshop')
      ? [{ preset: 'overview', name: '轨道检查', reason: '保留原车间视角，用轨道控制查看设备，漫游功能可手动开启。' }, { preset: 'focus', name: '车间漫游', reason: '默认启用带碰撞的第一人称移动，保留原车间步行速度。' }, { preset: 'inspection', name: '设备近检', reason: '采用较慢的第一人称移动和更清晰的标签，便于查看设备细节。' }] as const
      : [{ preset: 'overview', name: '厂区总览', reason: '保留原始总览视角，区域标签与点位平衡显示。' }, { preset: 'focus', name: '业务聚焦', reason: '采用原项目已记录的业务视角，便于聚焦生产分区。' }, { preset: 'inspection', name: '巡检路线', reason: '反向组织已记录的巡游视角并延长停留时间，便于值班巡检。' }] as const;
    design.candidates = variants.slice(0, design.brief.candidateCount).map((variant, index) => {
      const recipe: SceneRecipeSpec = { blueprintRef: blueprint.key, sourceHash: blueprint.source.contentHash, namespace: scene?.namespace || `page:${input.pageUid}:${blueprint.key}`, features: features as SceneRecipeSpec['features'], preset: variant.preset };
      const generated = compileSceneRecipe(blueprint, { ...recipe, dataMode: design.brief.dataMode });
      const missing = generated.components.filter(component => ['CameraPointManager', 'PointTypeMarkerManager', 'RealtimeEntityTracker'].includes(component.type) && !(component.config.points?.length || component.config.source?.initialData?.length)).map(component => `${component.name}已创建，数据待接入`);
      const envelope: DashboardDraftEnvelope = {
        schemaVersion: 'glrich.chart-dashboard-draft/v1', applyMode: 'review_only', target,
        draft: { source: 'fallback', replaceCurrent: false, defaultDataMode: design.brief.dataMode, layout: 'digital-twin',
          scene: { source: 'generated', operation: scene ? 'update' : 'create', targetComponentId: scene?.componentId, recipe, mergeMode: answers.generation === 'replace' ? 'replace' : 'merge' },
          design: { archetype: 'scene-recipe', visualPreset: 'industrial-blue', density: 'balanced' }, summary: `${variant.name} · ${blueprint.name}`,
          warnings: [...missing, '场景位置与视角取自原项目；监控视频和车辆实时数据需配置数据源。'], period: { label: '场景功能', start: '', end: '', dayCount: 0 }, canvas: target.canvas,
          modules: [], components: [{ key: 'scene-stage', componentType: 'W3DEditor', name: blueprint.name, attr: { x: 0, y: 0, w: target.canvas.width, h: target.canvas.height, zIndex: 0 }, option: { editMode: false, showToolbar: false } }]
        },
      };
      return { key: ['A', 'B', 'C'][index] as 'A' | 'B' | 'C', name: variant.name, reason: variant.reason, variant: (['overview', 'analysis', 'operations'] as const)[index], envelope };
    });
  }
  const tool = toolCatalog.resolve(AgentRunScope.CHART, 'design_dashboard');
  const artifact = { schemaVersion: 'glrich.dashboard-design/v1', applyMode: 'review_only', design };
  toolCatalog.validateInput(tool, artifact);
  return { version: 1, summary: design.phase === 'questions' ? `先核对场景需求：${design.brief.summary}` : `已生成 ${design.candidates.length} 套场景功能方案，可切换预览后应用。`, steps: [{ key: 'step-1', title: '场景功能设计', toolName: 'chart.design_dashboard', riskLevel: AgentRiskLevel.DRAFT, dependsOn: [], requiresConfirmation: false, executionTarget: 'client', input: artifact }] };
}
