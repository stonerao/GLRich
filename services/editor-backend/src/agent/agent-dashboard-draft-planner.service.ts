import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { AIService } from '../ai/ai.service';
import {
  AgentPlanDefinition,
  AgentRiskLevel,
  AgentRunScope,
} from './agent.types';
import { AgentProviderGatewayService } from './agent-provider-gateway.service';
import { AgentToolCatalogService } from './agent-tool-catalog.service';
import {
  requestsDashboardPage,
  DASHBOARD_CAPABILITIES,
  isExplicitThreeDimensionalIntent,
} from './dashboard/dashboard-capabilities';
import {
  buildSemanticPlanningPrompt,
  extractEntityLabel,
  finalizeSemanticPlan,
  normalizeSemanticPlan,
  resolveVisualPreset,
  resolveDensity,
} from './dashboard/dashboard-semantic-plan';
import {
  DASHBOARD_RECIPES,
  requestsTwoDimensionalLayout,
  type DashboardArchetype,
} from './dashboard/dashboard-recipes';
import { resolveDashboardTheme } from './dashboard/dashboard-theme';
import { resolveReportingPeriod, resolveReportingTimeZone } from './dashboard/dashboard-period';
import { resolveChannel } from './dashboard/dashboard-data';
import {
  compileDashboardDraft,
  type DashboardDraftEnvelope,
  type DashboardDraftTarget,
} from './dashboard/dashboard-layout-compiler';
import {
  layoutPrompt,
  resolveLayoutRequest,
  retrieveLayouts,
  toLayoutReference,
} from './dashboard/layout-library';
import { prepareDesignBrief } from './dashboard/design/brief';
import {
  DESIGN_VARIANTS,
  designSignature,
  varyPresentation,
} from './dashboard/design/proposals';
import {
  DASHBOARD_DESIGN_VERSION,
  type DashboardDesign,
  type DashboardDesignContinuation,
  type DashboardDesignEnvelope,
  type DesignCandidate,
  type DesignQuestion,
} from './dashboard/design/types';
import type { AgentEmbeddedSceneDto } from './dto/agent-run.dto';
import { buildPageSceneRecipe } from './scene/design';
import { projectKnowledgePrompt } from './dashboard/project-knowledge';

const MAX_COMPONENTS = 128;

function designCanvasQuestion(
  canvas: { width: number; height: number },
  invalid = false,
): DesignQuestion {
  return {
    key: 'canvas',
    title: invalid
      ? '指定画布超出支持范围，请选择有效尺寸。'
      : '当前画布无法容纳两套完整方案，请选择更大的画布。',
    type: 'single',
    required: true,
    defaultValue:
      invalid || canvas.width < 1920 || canvas.height < 1080
        ? '1920x1080'
        : canvas.width < 2560 || canvas.height < 1440
          ? '2560x1440'
          : '3840x2160',
    options: [
      { value: '1920x1080', label: '标准大屏 1920 × 1080' },
      { value: '2560x1440', label: '大画布 2560 × 1440' },
      { value: '3840x2160', label: '4K 大屏 3840 × 2160' },
    ],
  };
}

/** 配方标识 -> 可读名（用于告警文案） */
function archetypeLabel(archetype: DashboardArchetype): string {
  return `${DASHBOARD_RECIPES[archetype]?.label || '通用'}(${archetype})`;
}

export interface DashboardPlanningInput {
  userId?: string;
  scope: AgentRunScope;
  userInput: string;
  projectId?: string;
  pageUid?: string;
  baseRevision?: number;
  canvas?: { width?: number; height?: number };
  /** 规划时页面内容指纹（客户端计算，应用前再校验） */
  contentFingerprint?: string;
  existingComponentCount: number;
  /** 页面是否已有 W3D 场景组件（数字孪生布局下决定场景来源） */
  hasExistingScene?: boolean;
  embeddedScenes?: AgentEmbeddedSceneDto[];
  modelId?: string;
  visionDataUrls: string[];
  referenceImage?: boolean;
}

/**
 * 当前页驾驶舱草稿规划器。
 *
 * 模型只产出语义计划（模块/标题/指标引用）；组件 ID、坐标、尺寸、数据数值
 * 全部由 dashboard-layout-compiler 确定性生成。没有接入真实数据源时，
 * 数据槽位保持「待接入」，示例数据仅在用户于预览中明确选择后使用。
 */
@Injectable()
export class AgentDashboardDraftPlannerService {
  private readonly logger = new Logger(AgentDashboardDraftPlannerService.name);

  constructor(
    private readonly aiService: AIService,
    private readonly providerGateway: AgentProviderGatewayService,
    private readonly toolCatalog: AgentToolCatalogService,
  ) {}

  matches(scope: AgentRunScope, userInput: string): boolean {
    return scope === AgentRunScope.CHART && requestsDashboardPage(userInput);
  }

  async createPlan(
    input: DashboardPlanningInput,
  ): Promise<AgentPlanDefinition> {
    if (!input.projectId || !input.pageUid) {
      throw new BadRequestException('驾驶舱生成需要指定项目与页面');
    }

    const requestedLayout = input.referenceImage ? undefined : resolveLayoutRequest(input.userInput);
    if (
      requestedLayout?.mode === 'compose' &&
      !requestedLayout.page.canCompose
    ) {
      throw new BadRequestException(
        `「${requestedLayout.page.name}」尚未开放独立区块组合，可使用原版模板生成。`,
      );
    }
    const canvas =
      requestedLayout?.mode === 'template' ||
      (requestedLayout && /超宽|原尺寸/.test(input.userInput))
        ? requestedLayout.page.canvas
        : this.sanitizeCanvas(input.canvas);
    const pageEmpty = input.existingComponentCount === 0;
    const target: DashboardDraftTarget = {
      projectId: input.projectId,
      pageUid: input.pageUid,
      baseProjectRevision: input.baseRevision ?? null,
      pageEmpty,
      // 客户端在规划时计算的页面内容指纹；应用前由客户端再次比对
      baseContentHash: input.contentFingerprint ?? '',
      canvas,
    };

    const warnings: string[] = [];
    if (requestedLayout?.mode === 'template') {
      const reference = toLayoutReference(requestedLayout.page);
      const now = new Date().toISOString();
      const envelope: DashboardDraftEnvelope = {
        schemaVersion: 'glrich.chart-dashboard-draft/v1',
        applyMode: 'review_only',
        target,
        draft: {
          source: 'fallback',
          replaceCurrent: !pageEmpty,
          defaultDataMode: 'pending',
          layout: 'standard',
          scene: { source: 'empty' },
          generationMode: 'template',
          templateReference: reference,
          layoutReference: reference,
          background: requestedLayout.page.background,
          design: {
            archetype: requestedLayout.page.category,
            visualPreset:
              reference.family === 'central'
                ? 'central-center'
                : `${reference.family}-industrial`,
            density: 'balanced',
          },
          summary: `已生成「${requestedLayout.page.familyName}/${reference.name}」原版单页草稿（${reference.componentCount} 个分层组件）。`,
          warnings: [
            '默认待接入数据；选择示例数据时使用模板内置样例。',
            '本页依赖原版运行时与素材；仅复制当前页，原工程跨页导航不随单页复制。',
          ],
          period: { label: '模板原版', start: now, end: now, dayCount: 1 },
          canvas,
          modules: [],
          components: [
            {
              key: 'template-reference',
              componentType: `${reference.family[0].toUpperCase()}${reference.family.slice(1)}Screen`,
              name: reference.name,
              attr: {
                x: 0,
                y: 0,
                w: canvas.width,
                h: canvas.height,
                zIndex: 0,
              },
              option: {},
            },
          ],
        },
      };
      return this.envelopePlan(envelope);
    }
    // 模型语义规划：只提供模块组合与措辞。布局/主题/密度/数据口径在
    // finalizeSemanticPlan 里定稿（配方 + 用户原话说了算），模型选的配方
    // 只有"布局与代码判定一致"时才被采纳 —— 「车间设备监控」不会被
    // 模型改成三维铺底。
    const aiSemantic = await this.trySemanticPlan(input, warnings);
    const imageStyle = input.referenceImage ? aiSemantic : null;
    const explicitLayout = isExplicitThreeDimensionalIntent(input.userInput) || requestsTwoDimensionalLayout(input.userInput);
    const userInput = imageStyle
      ? [
          explicitLayout ? '' : imageStyle.layout === 'digital-twin' ? '采用三维场景底座' : '采用二维布局',
          imageStyle.density === 'dense' ? '紧凑' : imageStyle.density === 'comfortable' ? '宽松' : '',
          input.userInput,
        ].filter(Boolean).join('\n')
      : input.userInput;
    const visualPresetOverride = imageStyle ? resolveVisualPreset(input.userInput, imageStyle.visualPreset) : undefined;
    const semantic = finalizeSemanticPlan(
      userInput,
      aiSemantic,
      canvas,
      requestedLayout?.page,
      undefined,
      visualPresetOverride,
    );
    const source: 'ai' | 'fallback' = aiSemantic ? 'ai' : 'fallback';
    const recipe = DASHBOARD_RECIPES[semantic.archetype];
    const theme = resolveDashboardTheme(semantic.visualPreset);
    if (!aiSemantic) {
      warnings.push(
        `AI 语义规划不可用，已按业务配方「${recipe.label}」生成驾驶舱骨架（模块组合与主题一致，仅措辞不同）。`,
      );
    } else if (!imageStyle && aiSemantic.archetype !== semantic.archetype) {
      warnings.push(
        `模型选择的配方「${archetypeLabel(aiSemantic.archetype)}」与布局判定冲突，已改用「${recipe.label}」。`,
      );
    }

    // 三维场景来源：配方声明要复用场景且页面确有场景时才复用，
    // 否则留空底座（绝不编造模型资源）
    const wantsScene =
      semantic.layout === 'digital-twin' &&
      semantic.scenePolicy === 'reuse-existing';
    const sceneSource: 'reuse' | 'empty' =
      wantsScene && input.hasExistingScene ? 'reuse' : 'empty';
    if (semantic.layout === 'digital-twin') {
      warnings.push(
        sceneSource === 'reuse'
          ? '检测到页面已有三维场景，应用时将复用其场景数据铺底。'
          : '未检测到现有三维场景，将放置空三维底座，场景内容可在三维编辑器中后续搭建。',
      );
    }
    if (!pageEmpty) {
      warnings.push('当前页面已有内容：应用将替换现有组件，请先确认已备份。');
    }
    warnings.push(
      `设计方案：${recipe.label} · ${theme.label} · ${
        semantic.density === 'dense'
          ? '紧凑'
          : semantic.density === 'comfortable'
            ? '宽松'
            : '均衡'
      }，共 ${semantic.modules.length} 个模块。`,
    );
    warnings.push(
      '尚未接入真实数据源：默认以待接入模式应用，可在预览中切换示例数据（画面会标注）。',
    );

    const envelope = compileDashboardDraft({
      semantic,
      target,
      source,
      warnings,
      userInput,
      visualPresetOverride,
      sceneSource,
      learnedLayout: requestedLayout?.page,
    });
    if (requestedLayout) {
      envelope.draft.generationMode = 'compose';
      envelope.draft.layoutReference = toLayoutReference(requestedLayout.page);
      envelope.draft.background = requestedLayout.page.background;
      envelope.draft.warnings.push(
        `布局参考：${requestedLayout.page.familyName}/${requestedLayout.page.name} v${requestedLayout.page.version}；使用独立原生区块。`,
      );
    }
    this.attachPageScene(envelope, input, requestedLayout?.page.scene?.blueprint);
    return this.envelopePlan(envelope);
  }

  async createDesignPlan(
    input: DashboardPlanningInput,
    continuation?: DashboardDesignContinuation,
    previous?: DashboardDesign,
  ): Promise<AgentPlanDefinition> {
    if (!input.projectId || !input.pageUid)
      throw new BadRequestException('页面设计需要指定项目与页面');
    const prepared = prepareDesignBrief(
      input.userInput,
      previous,
      continuation,
    );
    const { brief, source } = prepared;
    const requestedSize = (brief.answers.canvas || brief.originalInput).match(
      /(\d{2,6})\s*[xX×*]\s*(\d{2,6})/,
    );
    const canvas = this.sanitizeCanvas(
      requestedSize
        ? { width: Number(requestedSize[1]), height: Number(requestedSize[2]) }
        : input.canvas,
    );
    const target: DashboardDraftTarget = {
      projectId: input.projectId,
      pageUid: input.pageUid,
      baseProjectRevision: input.baseRevision ?? null,
      pageEmpty: input.existingComponentCount === 0,
      baseContentHash: input.contentFingerprint || '',
      canvas,
      baseCanvas: {
        width: input.canvas?.width ?? 1920,
        height: input.canvas?.height ?? 1080,
      },
    };
    const design: DashboardDesign = {
      phase: 'questions',
      target,
      brief,
      questions: prepared.questions,
      candidates: [],
      generatedAt: previous?.generatedAt || new Date().toISOString(),
      ...(continuation ? { parentRunId: continuation.runId } : {}),
    };
    if (
      requestedSize &&
      (Number(requestedSize[1]) < 800 ||
        Number(requestedSize[1]) > 7680 ||
        Number(requestedSize[2]) < 600 ||
        Number(requestedSize[2]) > 4320)
    ) {
      design.questions = [
        designCanvasQuestion(canvas, true),
        ...prepared.questions,
      ].slice(0, 3);
      design.brief.summary = design.questions[0].title;
      return this.designPlan(design);
    }
    if (
      previous &&
      (previous.target.pageEmpty !== target.pageEmpty ||
        previous.target.baseContentHash !== target.baseContentHash ||
        (previous.target.baseCanvas || previous.target.canvas).width !==
          target.baseCanvas!.width ||
        (previous.target.baseCanvas || previous.target.canvas).height !==
          target.baseCanvas!.height)
    ) {
      design.questions = [
        {
          key: 'currentPage',
          title: '当前页面或画布已变化，是否按当前上下文重新生成？',
          type: 'single' as const,
          required: true,
          defaultValue: 'continue',
          options: [
            {
              value: 'continue',
              label: '按当前页面重新生成，应用时再确认替换',
            },
          ],
        },
        ...prepared.questions,
      ].slice(0, 3);
      design.brief.summary = `页面上下文已更新，请重新核对需求。${brief.summary}`;
      return this.designPlan(design);
    }
    if (
      !previous ||
      prepared.blocked ||
      prepared.questions.some(
        (question) => question.required && !brief.answers[question.key],
      )
    ) {
      return this.designPlan(design);
    }
    const warnings: string[] = [];
    const effectiveInput = `${brief.effectiveInput}\n${brief.layout === 'digital-twin' ? '以三维场景数字孪生为主' : '二维图表页面'}`;
    const preserveLayout =
      previous.phase === 'proposals' &&
      /保留.*(?:布局|版式)|布局不变|版式不变/.test(input.userInput);
    const selectedKey =
      input.userInput
        .match(/(?:保留|沿用)\s*([ABC])\s*(?:方案的?)?(?:布局|版式)/i)?.[1]
        ?.toUpperCase() || continuation?.candidateKey;
    const selected = previous.candidates.find(
      (candidate) => candidate.key === selectedKey,
    );
    if (preserveLayout && !selected)
      throw new BadRequestException('请先选择要保留版式的方案');
    const changesBusiness =
      previous.questions.some((question) => question.key === 'retrySemantic') ||
      /(?:增加|添加|删|去掉|换成|改成|改为).{0,24}(?:指标|模块|趋势|明细|产量|成本|能耗)|(?:指标|标题).{0,16}(?:修改|改成|改为)/.test(
        input.userInput,
      );
    const aiSemantic =
      previous.semantic && !changesBusiness
        ? previous.semantic
        : await this.trySemanticPlan(
            { ...input, userInput: effectiveInput },
            warnings,
            previous.semantic,
          );
    if (changesBusiness && !aiSemantic && previous.semantic) {
      design.semantic = previous.semantic;
      design.semanticSource = previous.semanticSource;
      design.questions = [
        {
          key: 'retrySemantic',
          title: '本轮业务指标变更未能完成，是否重试？',
          type: 'single',
          required: true,
          defaultValue: 'retry',
          options: [{ value: 'retry', label: '按本轮业务要求重新生成' }],
        },
      ];
      design.brief.summary = design.questions[0].title;
      return this.designPlan(design);
    }
    const semantic = finalizeSemanticPlan(
      effectiveInput,
      aiSemantic || null,
      canvas,
      source,
    );
    if (previous.phase === 'proposals') {
      semantic.visualPreset = resolveVisualPreset(
        input.userInput,
        previous.semantic?.visualPreset || semantic.visualPreset,
      );
      semantic.density = resolveDensity(input.userInput, previous.semantic?.density || semantic.density);
      const reporting = resolveReportingPeriod(input.userInput, previous.semantic?.period || semantic.period, previous.semantic?.periodExplicit || semantic.periodExplicit);
      semantic.period = reporting.reference;
      semantic.periodExplicit = reporting.explicit;
      semantic.timeZone = resolveReportingTimeZone(input.userInput, previous.semantic?.timeZone || semantic.timeZone);
    }
    // 配色沿用原业务标题；明确修改标题时采纳新文案，数据对象仍由上一轮继承。
    if (previous.semantic) {
      semantic.entityRef = previous.semantic.entityRef;
      if (!changesBusiness) semantic.theme = previous.semantic.theme;
    }
    const units = DASHBOARD_RECIPES[semantic.archetype].dataset.units;
    semantic.modules.forEach((module) =>
      module.metrics.forEach((metric) => {
        if (
          /台|个|点|条/.test(metric.unit || '') &&
          /设备|对象|点位|告警/.test(metric.name)
        )
          return;
        const channel =
          metric.channel || resolveChannel(metric.name, metric.unit);
        metric.unit = units[channel === 'online' ? 'rate' : channel];
      }),
    );
    const { learnedLayout: _learnedLayout, ...storedSemantic } = semantic;
    design.semantic = storedSemantic;
    design.semanticSource =
      previous.semantic && !changesBusiness
        ? previous.semanticSource ||
          previous.candidates[0]?.envelope.draft.source ||
          'fallback'
        : aiSemantic
          ? 'ai'
          : 'fallback';
    const themeKey = input.userInput
      .match(
        /(?:使用?|换成|采用|用)\s*([ABC])\s*(?:方案的?)?(?:配色|主题)/i,
      )?.[1]
      ?.toUpperCase();
    const themeCandidate = previous.candidates.find(
      (candidate) => candidate.key === themeKey,
    );
    const candidates: DesignCandidate[] = [];
    const signatures = new Set<string>();
    for (const [index, variant] of DESIGN_VARIANTS.entries()) {
      const layoutVariant =
        preserveLayout && selected
          ? selected.layoutVariant || selected.variant
          : variant.variant;
      let envelope =
        preserveLayout && selected
          ? varyPresentation(selected.envelope, variant.variant)
          : compileDashboardDraft({
              semantic,
              target,
              source: design.semanticSource,
              warnings,
              userInput: effectiveInput,
              learnedLayout: source,
              designVariant: variant.variant,
              now: new Date(design.generatedAt),
              sceneSource: input.hasExistingScene ? 'reuse' : 'empty',
            });
      envelope.target = target;
      envelope.draft.defaultDataMode = brief.dataMode;
      const requestedPreset =
        themeCandidate?.envelope.draft.design.visualPreset ||
        semantic.visualPreset;
      if (themeCandidate || preserveLayout) {
        // 复用确定性编译器的主题补丁，同时保持选定方案的几何。
        const themed = compileDashboardDraft({
          semantic: { ...semantic, visualPreset: requestedPreset },
          target,
          source: envelope.draft.source,
          designVariant: layoutVariant,
          visualPresetOverride: requestedPreset,
          learnedLayout: source,
          now: new Date(design.generatedAt),
          sceneSource: envelope.draft.scene.source === 'generated' ? 'empty' : envelope.draft.scene.source,
        });
        const byKey = new Map<
          string,
          (typeof themed.draft.components)[number]
        >();
        const collect = (items: typeof themed.draft.components) =>
          items.forEach((item) => {
            byKey.set(item.key, item);
            collect(item.children || []);
          });
        collect(themed.draft.components);
        const count = (items: typeof envelope.draft.components): number =>
          items.reduce((sum, item) => sum + 1 + count(item.children || []), 0);
        const compatible = (items: typeof envelope.draft.components): boolean =>
          items.every(
            (item) =>
              byKey.get(item.key)?.componentType === item.componentType &&
              compatible(item.children || []),
          );
        if (
          preserveLayout &&
          (count(envelope.draft.components) !==
            count(themed.draft.components) ||
            !compatible(envelope.draft.components))
        ) {
          design.questions = [
            {
              key: 'layoutFreedom',
              title: '新指标或模块需要改变区块结构，是否允许重新排版？',
              type: 'single',
              required: true,
              defaultValue: 'vary',
              options: [
                { value: 'vary', label: '允许重新排版，保留新的业务要求' },
              ],
            },
          ];
          design.brief.summary = design.questions[0].title;
          return this.designPlan(design);
        }
        const recolor = (items: typeof envelope.draft.components) =>
          items.forEach((item) => {
            const patch = byKey.get(item.key);
            if (patch) {
              item.name = patch.name;
              item.option = patch.option;
              item.sampleOption = patch.sampleOption;
              if (previous.semantic?.density !== semantic.density) item.attr = patch.attr;
            }
            recolor(item.children || []);
          });
        recolor(envelope.draft.components);
        envelope.draft.design.visualPreset = themed.draft.design.visualPreset;
        envelope.draft.design.density = themed.draft.design.density;
        envelope.draft.background = themed.draft.background;
        envelope.draft.period = themed.draft.period;
        envelope.draft.summary = themed.draft.summary;
        envelope.draft.warnings = themed.draft.warnings;
        envelope.draft.modules = themed.draft.modules;
        if (preserveLayout)
          envelope = varyPresentation(envelope, variant.variant);
      }
      if (source) {
        envelope.draft.layoutReference = toLayoutReference(source);
        envelope.draft.generationMode = 'compose';
        envelope.draft.background = source.background;
      }
      this.attachPageScene(envelope, { ...input, userInput: effectiveInput }, source?.scene?.blueprint, (['overview', 'focus', 'inspection'] as const)[index]);
      const name = preserveLayout
        ? ['清晰趋势', '面积分析', '阶梯监控'][index]
        : variant.name;
      envelope.draft.summary = `${name} · ${brief.summary}`;
      const signature = designSignature(envelope);
      if (signatures.has(signature)) continue;
      // 不以缺少必需模块的方案凑数，放不下时继续问询画布要求。
      if (
        envelope.draft.warnings.some((warning) =>
          /空间不足|宽度不足|已略过|无法放置|净空.*移除/.test(warning),
        )
      )
        continue;
      this.fitEnvelope(envelope);
      signatures.add(signature);
      candidates.push({
        key: ['A', 'B', 'C'][index] as DesignCandidate['key'],
        ...variant,
        layoutVariant,
        name,
        reason: preserveLayout
          ? `保留 ${selected!.key} 的版式，改变图表形态；业务数据与指标保持一致。`
          : variant.reason,
        envelope,
      });
    }
    if (candidates.length < 2) {
      design.questions = [
        preserveLayout
          ? {
              key: 'layoutFreedom',
              title: '固定版式下无法产生两套有效图表方案，是否允许重新排版？',
              type: 'single',
              required: true,
              defaultValue: 'vary',
              options: [{ value: 'vary', label: '允许按业务模块重新排版' }],
            }
          : designCanvasQuestion(canvas),
      ];
      design.brief.summary = design.questions[0].title;
      return this.designPlan(design);
    }
    design.phase = 'proposals';
    design.questions = [];
    design.candidates = candidates.slice(0, brief.candidateCount);
    design.brief.effectiveInput = effectiveInput;
    return this.designPlan(design);
  }

  private designPlan(design: DashboardDesign): AgentPlanDefinition {
    const envelope: DashboardDesignEnvelope = {
      schemaVersion: DASHBOARD_DESIGN_VERSION,
      applyMode: 'review_only',
      design,
    };
    const tool = this.toolCatalog.resolve(
      AgentRunScope.CHART,
      'design_dashboard',
    );
    const input = envelope as unknown as Record<string, unknown>;
    this.toolCatalog.validateInput(tool, input);
    return {
      version: 1,
      summary:
        design.phase === 'questions'
          ? `先核对页面需求：${design.brief.summary}`
          : `已生成 ${design.candidates.length} 套方案，请切换真实预览后选择应用。`,
      steps: [
        {
          key: 'step-1',
          title:
            design.phase === 'questions'
              ? '页面设计需求问询'
              : '页面设计多方案',
          toolName: this.toolCatalog.toolName(AgentRunScope.CHART, tool),
          riskLevel: AgentRiskLevel.DRAFT,
          dependsOn: [],
          requiresConfirmation: false,
          executionTarget: 'client',
          input,
        },
      ],
    };
  }

  private attachPageScene(envelope: DashboardDraftEnvelope, input: DashboardPlanningInput, preferredBlueprint?: string, preset: 'overview' | 'focus' | 'inspection' = 'overview') {
    if (envelope.draft.layout !== 'digital-twin') return;
    const recipe = buildPageSceneRecipe(input.userInput, input.pageUid!, input.embeddedScenes, preferredBlueprint, preset);
    if (!recipe) return;
    envelope.draft.scene = { source: 'generated', recipe, mergeMode: 'replace' };
    envelope.draft.warnings = envelope.draft.warnings.filter(warning => !/三维.*(?:复用|留空|待配置)/.test(warning));
    envelope.draft.warnings.push('三维功能由原场景蓝图编译；模型、位置和视角复用已验证资源，实时数据待接入。');
  }

  private envelopePlan(envelope: DashboardDraftEnvelope): AgentPlanDefinition {
    const toolInput = this.fitEnvelope(envelope);

    const tool = this.toolCatalog.resolve(
      AgentRunScope.CHART,
      'fill_dashboard_draft',
    );
    this.toolCatalog.validateInput(tool, toolInput);

    return {
      version: 1,
      summary: envelope.draft.summary,
      steps: [
        {
          key: 'step-1',
          title: '生成当前页驾驶舱草稿',
          toolName: this.toolCatalog.toolName(AgentRunScope.CHART, tool),
          riskLevel: AgentRiskLevel.DRAFT,
          dependsOn: [],
          requiresConfirmation: false,
          executionTarget: 'client',
          input: toolInput,
        },
      ],
    };
  }

  /** 模型语义规划；失败/不合法时返回 null（由本地兜底），不阻断草稿生成 */
  private async trySemanticPlan(
    input: DashboardPlanningInput,
    warnings: string[],
    previous?: DashboardDesign['semantic'],
  ) {
    if (!input.referenceImage && !input.modelId && !this.aiService.isConfigured()) {
      return null;
    }
    const prompt =
      buildSemanticPlanningPrompt({
        userInput: input.userInput,
        canvas: this.sanitizeCanvas(input.canvas),
        existingComponentCount: input.existingComponentCount,
        referenceImage: input.referenceImage,
      }) +
      (input.referenceImage ? '' : '\n' + layoutPrompt(retrieveLayouts(input.userInput), input.userId) + '\n' + projectKnowledgePrompt(input.userInput)) +
      (previous
        ? `\n上一轮业务要求（保持未被明确修改的模块和指标）：${JSON.stringify({ title: previous.theme, archetype: previous.archetype, modules: previous.modules.map((module) => ({ kind: module.kind, title: module.title, metrics: module.metrics.map((metric) => ({ name: metric.name, unit: metric.unit })) })) })}`
        : '');
    try {
      const raw = await this.providerGateway.executeWithPolicy(() =>
        this.aiService.agentChatText(
          prompt,
          this.buildDashboardSystemPrompt(),
          input.visionDataUrls,
          input.modelId,
        ),
      );
      const semantic = normalizeSemanticPlan(this.extractJson(raw), input.referenceImage);
      if (!semantic) {
        if (input.referenceImage) {
          throw new Error('AI_REPAIR_NEEDS_INPUT：未能从图片中识别出页面布局和模块，请粘贴完整清晰的设计图后重试。');
        }
        warnings.push('模型语义计划不完整，已改用业务配方的默认模块组合。');
        return null;
      }
      if (!semantic.entityRef && !input.referenceImage) {
        semantic.entityRef = extractEntityLabel(input.userInput);
      }
      return semantic;
    } catch (error) {
      if (input.referenceImage) throw error;
      this.logger.warn(
        `驾驶舱语义规划失败，使用本地兜底：${error instanceof Error ? error.message : error}`,
      );
      return null;
    }
  }

  /** 驾驶舱系统提示词：与通用页面生成协议隔离，只允许语义计划 JSON */
  private buildDashboardSystemPrompt(): string {
    const kinds = DASHBOARD_CAPABILITIES.map((item) => item.kind).join(' | ');
    return [
      '你是大屏驾驶舱语义规划器。禁止输出组件 ID、坐标、尺寸和任何业务数值。',
      '本地样例只供参考；没有同业务样例时，使用你的领域知识设计当前需求的模块与指标，不要照搬无关行业或声称已有对应模型资产。',
      `modules[].kind 只能取: ${kinds}。`,
      '顶层必须包含 modules 数组，只返回一份业务语义计划；用户要求的多套版式由本地编译器生成，不要返回 plans 或 candidates。',
      '顶层 title 是业务页面标题，跟随用户语言；不要把颜色、布局或视觉预设代码写成标题，未指定具体业务对象时 entityRef 留空。',
      '只输出一个 JSON 对象，不要 markdown、不要解释。',
    ].join('\n');
  }

  /** 从模型回复中提取 JSON（容忍 ```json 包裹与前后杂文本） */
  private extractJson(raw: string): unknown {
    if (!raw) return null;
    const text = raw.trim();
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenced ? fenced[1] : text;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      return null;
    }
  }

  private sanitizeCanvas(canvas?: { width?: unknown; height?: unknown }): {
    width: number;
    height: number;
  } {
    const width = Number(canvas?.width);
    const height = Number(canvas?.height);
    return {
      width:
        Number.isFinite(width) && width >= 800 && width <= 7680
          ? Math.round(width)
          : 1920,
      height:
        Number.isFinite(height) && height >= 600 && height <= 4320
          ? Math.round(height)
          : 1080,
    };
  }

  /** 控制草稿体量：组件数、字段长度收敛，保证工具输入校验可通过 */
  private fitEnvelope(
    envelope: DashboardDraftEnvelope,
  ): Record<string, unknown> {
    const draft = envelope.draft;
    const count = (items: typeof draft.components): number =>
      items.reduce((total, item) => total + 1 + count(item.children || []), 0);
    if (count(draft.components) > MAX_COMPONENTS)
      throw new BadRequestException('草稿组件超过上限，请减少模块后重新生成');
    const components = draft.components.map((component) => ({
      key: String(component.key).slice(0, 64),
      componentType: String(component.componentType).slice(0, 64),
      name: String(component.name).slice(0, 120),
      attr: component.attr,
      option: component.option,
      ...(component.children ? { children: component.children } : {}),
      ...(component.sampleOption
        ? { sampleOption: component.sampleOption }
        : {}),
    }));
    return {
      schemaVersion: envelope.schemaVersion,
      applyMode: envelope.applyMode,
      target: envelope.target,
      draft: { ...draft, components },
    };
  }
}
