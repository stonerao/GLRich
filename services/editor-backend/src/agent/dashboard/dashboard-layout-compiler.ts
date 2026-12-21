import {
  W3D_EDITOR_COMPONENT_TYPE,
  DASHBOARD_CAPABILITIES,
  digitalTwinRegions,
  findCapability,
  isExplicitThreeDimensionalIntent,
  type DashboardLayoutMode,
  type DashboardModuleKind,
  type DigitalTwinRegions,
} from './dashboard-capabilities';
import {
  DASHBOARD_RECIPES,
  type DashboardModulePriority,
} from './dashboard-recipes';
import { analysisVariantMinimum } from './modules/analysis';
import {
  DEFAULT_VISUAL_PRESET,
  minPanelHeight,
  resolveDashboardTheme,
  resolveSpacing,
  type DashboardSpacing,
  type DashboardTheme,
  type DashboardVisualPreset,
  dashboardChrome,
} from './dashboard-theme';
import {
  buildDashboardDataset,
  checkDatasetConsistency,
  type DashboardDataset,
} from './dashboard-data';
import {
  buildSectionPanel,
  emitModuleContent,
  type DashboardDataMode,
  type ModuleEmission,
  type Rect,
} from './dashboard-patches';
import {
  finalizeSemanticPlan,
  type SemanticModule,
  type SemanticPlan,
} from './dashboard-semantic-plan';
import type { LayoutReference, LearnedLayout } from './layout-library';
import { computeReportingPeriod, reportingDayLabels, type ReportingPeriod } from './dashboard-period';

/**
 * 确定性布局编译器：语义计划 -> 可执行的驾驶舱草稿。
 *
 * 铁律（与 AGENTS.md §2 一致）：
 * - 组件 ID、坐标、尺寸、数据数值全部由这里的代码生成；
 * - 模型只提供语义引用（模块类型/标题/指标名/单位），数值一律不采信；
 * - 示例数据由确定性数据集生成并在画面上标注 SAMPLE；
 * - 没有真实数据源时数据槽位保持「待接入」（`--` / 空数据集 / null），
 *   绝不伪装成真实值 —— 仪表盘给 `null` 让组件渲染"暂无数据"，
 *   给 0 会被读成真实测量值。
 *
 * 本文件只负责**版式**：面板矩形、权重分高、跨列、三维分区、
 * 中央净空校验。"面板正文里画什么"在 dashboard-patches.ts。
 */

export type { DashboardDataMode };

export interface DashboardDraftComponent {
  /** 草稿内唯一键 */
  key: string;
  /** 组件目录 key（前端 createComponent 据此构造真实实例） */
  componentType: string;
  name: string;
  attr: { x: number; y: number; w: number; h: number; zIndex: number };
  /** 待接入模式的 option 补丁（叠加到组件默认 option 上） */
  option: Record<string, unknown>;
  /** 示例模式的 option 补丁；无数据槽位的组件可缺省 */
  sampleOption?: Record<string, unknown>;
  children?: DashboardDraftComponent[];
  containerSlot?: string;
}

export type DashboardPeriod = ReportingPeriod;

/** 设计方案摘要：供预览卡片展示，也让质量报告能引用"哪套配方/主题" */
export interface DashboardDesign {
  archetype: string;
  visualPreset: DashboardVisualPreset;
  density: string;
}

export interface DashboardDraft {
  templateReference?: LayoutReference;
  layoutReference?: LayoutReference;
  generationMode?: 'template' | 'compose';
  background?: string;
  source: 'ai' | 'fallback';
  replaceCurrent: boolean;
  defaultDataMode: DashboardDataMode;
  /** 布局模式：standard=二维网格；digital-twin=三维铺底 + 四周浮层 */
  layout: DashboardLayoutMode;
  /** digital-twin 下的三维场景来源：reuse=复用页面现有 W3D 场景；empty=空底座 */
  scene: { source: 'reuse' | 'empty' | 'generated'; operation?: 'update' | 'create'; targetComponentId?: string; recipe?: import('@w3d/contracts/schemas').SceneRecipeSpec; mergeMode?: 'merge' | 'replace' };
  /** 使用的设计方案（配方 + 主题 + 密度） */
  design: DashboardDesign;
  summary: string;
  warnings: string[];
  period: DashboardPeriod;
  canvas: { width: number; height: number };
  modules: Array<{
    id: string;
    kind: DashboardModuleKind;
    title: string;
    role: string;
    priority: DashboardModulePriority;
  }>;
  components: DashboardDraftComponent[];
}

export interface DashboardDraftTarget {
  projectId: string;
  pageUid: string;
  baseProjectRevision: number | null;
  pageEmpty: boolean;
  /** 应用时用于一致性校验的当前内容指纹（空页为空串） */
  baseContentHash: string;
  canvas: { width: number; height: number };
  /** 新方案分别保留生成前画布与预期输出尺寸，应用时检测后续改动。 */
  baseCanvas?: { width: number; height: number };
}

export interface DashboardDraftEnvelope {
  schemaVersion: 'glrich.chart-dashboard-draft/v1';
  applyMode: 'review_only';
  target: DashboardDraftTarget;
  draft: DashboardDraft;
}

// ---------------------------------------------------------------------------
// 时间周期
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 高度分配（水位法）
// ---------------------------------------------------------------------------

interface HeightItem {
  weight: number;
  /** 该项的最小面板高度（正文最小高度 + 表头 + 内缩） */
  minH: number;
}

/**
 * 按权重分配可用高度，带最小高度保护。
 *
 * 用**水位法**而不是"先按权重分、再逐个抬到最小值"：后者在抬升一项之后
 * 不会回头压缩其它项，于是总和超出可用空间、判成"放不下"，白白丢掉一个
 * 模块。水位法会把被抬升项超出的部分从其余项按权重扣回来。
 *
 * `fits=false` 表示最小高度之和已超出可用空间，调用方需要裁掉优先级最低的
 * 模块后重试 —— 判据必须是**正文**高度（`minPanelHeight`），
 * 直接拿面板高度比会低估需求，图表被压扁却仍然"通过"。
 */
function planHeights(
  total: number,
  gap: number,
  items: HeightItem[],
): { heights: number[]; fits: boolean } {
  const count = items.length;
  if (!count) return { heights: [], fits: true };
  const available = total - gap * (count - 1);
  const minSum = items.reduce((acc, item) => acc + item.minH, 0);
  if (minSum > available) {
    return { heights: items.map((item) => item.minH), fits: false };
  }

  const frozen = items.map(() => false);
  const heights = items.map((item) => item.minH);
  for (let pass = 0; pass <= count; pass += 1) {
    const frozenTotal = items.reduce(
      (acc, item, index) => (frozen[index] ? acc + heights[index] : acc),
      0,
    );
    const freeIndexes = items
      .map((_, index) => index)
      .filter((index) => !frozen[index]);
    const freeTotal = available - frozenTotal;
    const weightSum = freeIndexes.reduce(
      (acc, index) => acc + Math.max(items[index].weight, 0.05),
      0,
    );
    let changed = false;
    freeIndexes.forEach((index) => {
      const weight = Math.max(items[index].weight, 0.05);
      const value = (freeTotal * weight) / weightSum;
      if (value < items[index].minH) {
        frozen[index] = true;
        heights[index] = items[index].minH;
        changed = true;
      } else {
        heights[index] = value;
      }
    });
    if (!changed) break;
  }

  const rounded = heights.map((value) => Math.floor(value));
  const drift = available - rounded.reduce((acc, item) => acc + item, 0);
  if (drift !== 0) {
    let maxIndex = 0;
    rounded.forEach((value, index) => {
      if (value > rounded[maxIndex]) maxIndex = index;
    });
    rounded[maxIndex] = Math.max(
      items[maxIndex].minH,
      rounded[maxIndex] + drift,
    );
  }
  return { heights: rounded, fits: true };
}

const PRIORITY_RANK: Record<DashboardModulePriority, number> = {
  supporting: 0,
  secondary: 1,
  primary: 2,
};

/**
 * 挑出该裁掉的模块：优先级最低者；同级取最后一个。
 *
 * 之前的实现固定 `pop()` 最后一项，于是"明细表"这种放在末尾的关键模块
 * 反而最先被丢掉。优先级由配方声明，不是按位置猜的。
 */
function pickDroppableIndex(modules: SemanticModule[]): number {
  let target = 0;
  modules.forEach((module, index) => {
    const rank = PRIORITY_RANK[module.priority] ?? 1;
    const targetRank = PRIORITY_RANK[modules[target].priority] ?? 1;
    if (rank <= targetRank) target = index;
  });
  return target;
}

function minPanelOf(module: SemanticModule, spacing: DashboardSpacing): number {
  const capability = findCapability(capabilityOf(module.kind));
  return minPanelHeight(analysisVariantMinimum[module.variant]?.h ?? (module.variant === 'filterStack' ? 136 : capability?.minBody.h ?? 200), spacing);
}

function minBodyWidthOf(module: SemanticModule): number {
  return analysisVariantMinimum[module.variant]?.w ?? findCapability(capabilityOf(module.kind))?.minBody.w ?? 240;
}

function clampSpan(span: number | undefined, cols: number): number {
  return Math.min(Math.max(Math.round(span || 1), 1), cols);
}

/**
 * 按跨列数把模块排进行，行内做**首次适配**（跳过放不下的、继续看后面）。
 *
 * 不做前瞻就会在"表(2列)后面跟着对比(3列)"时留下整列空洞。
 */
function packRows(modules: SemanticModule[], cols: number): SemanticModule[][] {
  const rows: SemanticModule[][] = [];
  const queue = [...modules];
  let guard = queue.length + 1;
  while (queue.length && guard > 0) {
    guard -= 1;
    const row: SemanticModule[] = [];
    let used = 0;
    let cursor = 0;
    while (cursor < queue.length) {
      const span = clampSpan(queue[cursor].span, cols);
      if (used + span <= cols) {
        row.push(queue[cursor]);
        used += span;
        queue.splice(cursor, 1);
      } else {
        cursor += 1;
      }
    }
    if (!row.length) queue.shift();
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// 共享构件
// ---------------------------------------------------------------------------

/** 内容型模块（面板内画图表/表格/指标组） */
function isContentModule(module: SemanticModule): boolean {
  return module.kind !== 'title' && module.kind !== 'infoBar';
}

function toModuleMeta(module: SemanticModule) {
  return {
    id: module.id,
    kind: module.kind,
    title: module.title,
    role: module.role,
    priority: module.priority,
  };
}

/**
 * 面板 + 内容：把一次模块产出展开成草稿组件。
 * 面板与内容必须用同一个正文换算，否则正文会被表头压掉。
 */
function placeModule(
  components: DashboardDraftComponent[],
  module: SemanticModule,
  rect: Rect,
  context: {
    data: DashboardDataset;
    period: DashboardPeriod;
    theme: DashboardTheme;
    spacing: DashboardSpacing;
    layout: DashboardLayoutMode;
    mode: DashboardDataMode;
    hierarchical?: boolean;
  },
  warnings: string[],
  meta = '',
): void {
  const panel: DashboardDraftComponent = buildSectionPanel(
    `${module.id}:panel`,
    module.title,
    rect,
    context.theme,
    context.spacing,
    0,
    meta,
  );
  if (context.hierarchical) panel.children = [];
  components.push(panel);
  const body: Rect = {
    x: rect.x + context.spacing.inset,
    y: rect.y + context.spacing.headerH + 4,
    w: Math.max(rect.w - context.spacing.inset * 2, 40),
    h: Math.max(rect.h - context.spacing.headerH - 8, 40),
  };
  const minWidth = minBodyWidthOf(module);
  if (body.w < minWidth) {
    warnings.push(
      `模块「${module.title}」可用正文宽度 ${body.w}px 小于建议值 ${minWidth}px，可能显示拥挤`,
    );
  }
  const emissions: ModuleEmission[] = emitModuleContent({
    module: {
      id: module.id,
      kind: module.kind,
      title: module.title,
      role: module.role,
      metrics: module.metrics,
      dimension: module.dimension,
      variant: module.variant,
      presentation: module.presentation,
    },
    data: context.data,
    period: context.period,
    theme: context.theme,
    spacing: context.spacing,
    mode: context.mode,
    body,
    layout: context.layout,
  });
  const toComponent = (emission: ModuleEmission, prefix: string, origin = { x: 0, y: 0 }): DashboardDraftComponent => ({
      key: `${prefix}:${emission.keySuffix}`,
      componentType: emission.componentType,
      name: emission.name,
      ...(emission.containerSlot ? { containerSlot: emission.containerSlot } : {}),
      attr: {
        ...emission.rect,
        x: emission.rect.x - origin.x,
        y: emission.rect.y - origin.y,
        zIndex: 4,
      },
      option: emission.pending,
      ...(emission.sample ? { sampleOption: emission.sample } : {}),
      ...(emission.children ? { children: emission.children.map(child => toComponent(child, `${prefix}:${emission.keySuffix}`)) } : {}),
  });
  emissions.forEach(emission => (panel.children || components).push(toComponent(emission, module.id, context.hierarchical ? rect : { x: 0, y: 0 })));
}

function buildTitleComponent(
  componentType: string,
  semantic: SemanticPlan,
  period: DashboardPeriod,
  rect: Rect,
  subTitlePrefix: string,
): DashboardDraftComponent {
  return {
    key: `${semantic.modules.find((module) => module.kind === 'title')?.id || 'title'}:main`,
    componentType,
    name: semantic.theme,
    attr: { ...rect, zIndex: 5 },
    option: {
      title: semantic.theme,
      subTitle: `${subTitlePrefix} · ${period.label}`,
    },
  };
}

function infoBarComponent(
  key: string,
  rect: Rect,
  labels: { leftLabel: string; rightLabel: string },
  centerReserveWidth?: number,
): DashboardDraftComponent {
  const compact = centerReserveWidth !== undefined && rect.w < 1400;
  const header = {
    ...(centerReserveWidth !== undefined ? {centerReserveWidth} : {}),
    ...(compact ? {paddingX:16,dateFormat:'MM-DD',timeFormat:'HH:mm',leftTagText:'',rightTagText:'',leftLabel:'时间',rightSubValue:''} : {}),
  };
  return {
    key,
    componentType: 'ScreenTopInfoBar',
    name: '信息栏',
    attr: { ...rect, zIndex: 2 },
    option: {
      leftLabel: labels.leftLabel,
      rightLabel: labels.rightLabel,
      rightValue: '待接入数据',
      rightSubValue: 'PENDING',
      leftTagText: 'REALTIME',
      ...header,
    },
    sampleOption: {
      leftLabel: labels.leftLabel,
      rightLabel: labels.rightLabel,
      rightValue: '示例数据',
      rightSubValue: 'SAMPLE',
      leftTagText: 'REALTIME',
      ...header,
    },
  };
}

function applyThemeChrome(envelope: DashboardDraftEnvelope, theme: DashboardTheme) {
  const chrome = dashboardChrome(theme);
  envelope.draft.background = theme.background;
  const visit = (items: DashboardDraftComponent[]) => items.forEach(item => {
    const patch = item.componentType === 'ScreenMainTitle' ? chrome.title : item.componentType === 'ScreenTopInfoBar' ? chrome.infoBar : null;
    if (patch) { Object.assign(item.option, patch); if (item.sampleOption) Object.assign(item.sampleOption, patch); }
    visit(item.children || []);
  });
  visit(envelope.draft.components);
  return envelope;
}

// ---------------------------------------------------------------------------
// digital-twin：三维铺底 + 四周浮层 + 中央净空
// ---------------------------------------------------------------------------

/**
 * 数字孪生布局编译。
 *
 * 铁律（与平台三维驾驶舱惯例一致）：
 * - 渲染层级按组件数组顺序而非 zIndex，W3DEditor 必须是组件数组第一项；
 * - 三维底座全画布铺底且唯一；二维面板只出现在顶部/底部/左右两列；
 * - 中央保留区（digitalTwinRegions().center）不允许任何二维面板侵入，
 *   编译末尾做净空校验，违规组件移除并告警（正常构造不会触发，纯防御）。
 */
function compileDigitalTwinDraft(input: {
  semantic: SemanticPlan;
  target: DashboardDraftTarget;
  source: 'ai' | 'fallback';
  warnings: string[];
  period: DashboardPeriod;
  sceneSource: 'reuse' | 'empty';
  data: DashboardDataset;
  theme: DashboardTheme;
  spacing: DashboardSpacing;
}): DashboardDraftEnvelope {
  const {
    semantic,
    target,
    source,
    warnings,
    period,
    sceneSource,
    data,
    theme,
    spacing,
  } = input;
  const canvas = target.canvas;
  const recipe = DASHBOARD_RECIPES[semantic.archetype];
  const regions = dashboardTwinRegions(semantic, canvas);
  const components: DashboardDraftComponent[] = [];
  const moduleMeta: DashboardDraft['modules'] = [];

  // 1) 三维底座：必须是第一个组件（渲染层级 = 数组顺序）；场景数据由前端
  //    应用时复用页面现有 W3D 场景或留空，模型/后端都不产出场景内容
  components.push({
    key: 'w3d:stage',
    componentType: W3D_EDITOR_COMPONENT_TYPE,
    name: '三维场景底座',
    attr: { x: 0, y: 0, w: canvas.width, h: canvas.height, zIndex: -1 },
    option: {
      projectData: null,
      editMode: false,
      showToolbar: false,
      showLeftPanel: false,
      showRightPanel: false,
      readonly: true,
      headerTitle: '三维场景',
    },
  });

  const title = semantic.modules.find((module) => module.kind === 'title');
  const infoBar = semantic.modules.find((module) => module.kind === 'infoBar');

  // 2) 主标题：顶部条内居中悬浮
  if (title) {
    const titleW = Math.min(
      Math.max(Math.round(canvas.width * 0.52), 560),
      1040,
    );
    components.push(
      buildTitleComponent(
        'ScreenMainTitle',
        semantic,
        period,
        {
          x: Math.max(0, Math.round((canvas.width - titleW) / 2)),
          y: 0,
          w: titleW,
          h: regions.top.h,
        },
        'DIGITAL TWIN',
      ),
    );
    moduleMeta.push(toModuleMeta(title));
  }

  // 3) 信息栏：底部通栏状态条
  if (infoBar) {
    components.push(
      infoBarComponent(
        `${infoBar.id}:bar`,
        {
          x: 0,
          y: canvas.height - regions.bottom.h,
          w: canvas.width,
          h: regions.bottom.h,
        },
        { leftLabel: '当前时间', rightLabel: '数据说明' },
      ),
    );
    moduleMeta.push(toModuleMeta(infoBar));
  }

  // 4) 其余模块：左右两列悬浮，按语义顺序交替分配（偶数位左、奇数位右）
  const columns: Array<{ x: number; w: number }> = [
    { x: regions.left.x, w: regions.left.w },
    { x: regions.right.x, w: regions.right.w },
  ];
  const sides = semantic.modules.filter(isContentModule);
  const columnModules = [
    sides.filter((_, index) => index % 2 === 0),
    sides.filter((_, index) => index % 2 === 1),
  ];

  columnModules.forEach((items, columnIndex) => {
    if (!items.length) return;
    const column = columns[columnIndex];
    const placeable = [...items];
    let heights: number[] = [];
    let fits = false;
    while (placeable.length > 1) {
      const plan = planHeights(
        regions.center.h,
        spacing.gap,
        placeable.map((module) => ({
          weight: module.weight,
          minH: minPanelOf(module, spacing),
        })),
      );
      if (plan.fits) {
        heights = plan.heights;
        fits = true;
        break;
      }
      const dropIndex = pickDroppableIndex(placeable);
      warnings.push(
        `侧栏高度不足，已略过优先级较低的模块「${placeable[dropIndex].title}」`,
      );
      placeable.splice(dropIndex, 1);
    }
    if (!fits) {
      const plan = planHeights(
        regions.center.h,
        spacing.gap,
        placeable.map((module) => ({
          weight: module.weight,
          minH: minPanelOf(module, spacing),
        })),
      );
      if (!plan.fits) {
        warnings.push(`侧栏高度不足，已略过模块「${placeable[0].title}」`);
        return;
      }
      heights = plan.heights;
    }

    let cursorY = regions.center.y;
    placeable.forEach((module, index) => {
      const rect: Rect = {
        x: column.x,
        y: cursorY,
        w: column.w,
        h: heights[index] ?? Math.floor(regions.center.h / placeable.length),
      };
      cursorY += rect.h + spacing.gap;
      placeModule(
        components,
        module,
        rect,
        {
          data,
          theme,
          spacing,
          layout: 'digital-twin',
          period,
          mode: 'pending',
          hierarchical: !!semantic.learnedLayout || !!semantic.designVariant,
        },
        warnings,
      );
      moduleMeta.push(toModuleMeta(module));
    });
  });

  // 5) 中央净空校验（防御性）：任何二维组件不得与三维保留区相交
  const keptComponents = components.filter((component, index) => {
    if (index === 0) return true;
    if (!rectsIntersect(component.attr, regions.center)) return true;
    warnings.push(`组件「${component.name}」侵入三维保留区，已移除`);
    return false;
  });
  const keptMeta = moduleMeta.filter((meta) =>
    keptComponents.some((item) => item.key.startsWith(`${meta.id}:`)),
  );

  if (keptComponents.length <= 1) {
    throw new Error('DASHBOARD_COMPILE_EMPTY: 语义计划没有产出任何组件');
  }

  return {
    schemaVersion: 'glrich.chart-dashboard-draft/v1',
    applyMode: 'review_only',
    target,
    draft: {
      source,
      replaceCurrent: !target.pageEmpty,
      defaultDataMode: 'pending',
      layout: 'digital-twin',
      scene: { source: sceneSource },
      design: {
        archetype: semantic.archetype,
        visualPreset: theme.id,
        density: semantic.density,
      },
      summary:
        source === 'ai'
          ? `已生成数字孪生驾驶舱草稿（${recipe?.label || '三维'} · ${theme.label}）：三维场景铺底 + ${keptComponents.length - 1} 个悬浮组件（统计周期 ${period.label}），请预览确认。`
          : `AI 暂不可用，已按业务配方「${recipe?.label || '三维'}」生成数字孪生驾驶舱草稿（三维铺底 + ${keptComponents.length - 1} 个悬浮组件）。`,
      warnings: composeWarnings(warnings, target.pageEmpty),
      period,
      canvas,
      modules: keptMeta,
      components: keptComponents,
    },
  };
}

function composeWarnings(warnings: string[], pageEmpty: boolean): string[] {
  if (warnings.length) return warnings;
  return pageEmpty
    ? []
    : ['当前页面已有内容，应用将替换现有组件（可先取消备份）。'];
}

function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

// ---------------------------------------------------------------------------
// standard：通栏信息/标题/指标 + 跨列网格
// ---------------------------------------------------------------------------

/**
 * 二维网格布局编译。
 *
 * 相比旧的等高网格，这里有三处刻意的改动：
 * 1. **标题叠在信息栏里**（而不是自己占 112px 整条）——顶部两条合并后
 *    多出的近 60px 全部还给内容区，明细表才能放得下更多行；
 * 2. **行高按权重分配**（水位法）：主趋势行更高，次要行更矮，而不是
 *    "所有行一样高、每一行都不够用"；
 * 3. **跨列**：趋势/明细可以占两列，指标组与占比挤在一列，避免
 *    每个模块都被压成同样大小的方块。
 */
function compileStandardDraft(input: {
  semantic: SemanticPlan;
  target: DashboardDraftTarget;
  source: 'ai' | 'fallback';
  warnings: string[];
  period: DashboardPeriod;
  data: DashboardDataset;
  theme: DashboardTheme;
  spacing: DashboardSpacing;
}): DashboardDraftEnvelope {
  const { semantic, target, source, warnings, period, data, theme, spacing } =
    input;
  const recipe = DASHBOARD_RECIPES[semantic.archetype];
  const canvas = target.canvas;
  const components: DashboardDraftComponent[] = [];
  const moduleMeta: DashboardDraft['modules'] = [];

  const title = semantic.modules.find((module) => module.kind === 'title');
  const infoBar = semantic.modules.find((module) => module.kind === 'infoBar');
  const metricRow = semantic.modules.find(
    (module) => module.kind === 'metricRow',
  );

  const infoBarH = Math.max(spacing.headerH + 24, 56);
  const titleWidth = Math.min(Math.max(Math.round(canvas.width * 0.52), 560),1040);
  let cursorY = spacing.canvasMargin;

  if (infoBar) {
    components.push(
      infoBarComponent(
        `${infoBar.id}:bar`,
        { x: 0, y: 0, w: canvas.width, h: infoBarH },
        { leftLabel: '当前时间', rightLabel: '数据说明' },
        title ? titleWidth + 16 : 0,
      ),
    );
    moduleMeta.push(toModuleMeta(infoBar));
    cursorY = infoBarH + spacing.gap;
  }

  if (title) {
    if (infoBar) {
      // 叠在信息栏里：透明标题组件，居中显示，不额外占高度
      const titleW = titleWidth;
      components.push(
        buildTitleComponent(
          'ScreenMainTitle',
          semantic,
          period,
          {
            x: Math.round((canvas.width - titleW) / 2),
            y: 0,
            w: titleW,
            h: infoBarH,
          },
          'OVERVIEW',
        ),
      );
    } else {
      const titleH = Math.max(96, spacing.headerH * 2);
      components.push(
        buildTitleComponent(
          'ScreenMainTitle',
          semantic,
          period,
          { x: 0, y: 0, w: canvas.width, h: titleH },
          'OVERVIEW',
        ),
      );
      cursorY = Math.max(cursorY, titleH + spacing.gap);
    }
    moduleMeta.push(toModuleMeta(title));
  }

  for (const header of [semantic.modules.find(module => module.kind === 'filterBar'), metricRow]) {
    if (!header) continue;
    const rect: Rect = {
      x: spacing.canvasMargin,
      y: cursorY,
      w: canvas.width - spacing.canvasMargin * 2,
      h: minPanelOf(header, spacing),
    };
    placeModule(
      components,
      header,
      rect,
      {
        data,
        theme,
        spacing,
        layout: 'standard',
        period,
        mode: 'pending',
        hierarchical: !!semantic.learnedLayout || !!semantic.designVariant,
      },
      warnings,
      `统计周期 ${period.label}`,
    );
    moduleMeta.push(toModuleMeta(header));
    cursorY = rect.y + rect.h + spacing.gap;
  }

  const contentModules = semantic.modules.filter(
    (module) => isContentModule(module) && !['metricRow', 'filterBar'].includes(module.kind),
  );
  if (contentModules.length) {
    const cols = canvas.width >= 1400 ? 3 : 2;
    const usableW = canvas.width - spacing.canvasMargin * 2;
    const availH = canvas.height - cursorY - spacing.canvasMargin;
    const colW = Math.floor((usableW - spacing.gap * (cols - 1)) / cols);

    const placeable = contentModules.map(module => ({
      ...module,
      span: Math.max(['bi-analysis', 'geofence-monitoring', 'process-monitoring'].includes(semantic.archetype) && cols === 2 ? 1 : module.span, Math.min(cols, Math.ceil((minBodyWidthOf(module) + spacing.inset * 2 + spacing.gap) / (colW + spacing.gap)))),
    }));
    if (semantic.archetype === 'bi-analysis' && cols === 2) {
      // 窄版先放通栏透视，其余按正文高度配对，避免低矮状态卡占用高图表一整行。
      placeable.sort((left, right) => right.span - left.span || minPanelOf(right, spacing) - minPanelOf(left, spacing));
    }
    let rows: SemanticModule[][] = [];
    let rowHeights: number[] = [];
    let fits = false;
    while (placeable.length) {
      rows = packRows(placeable, cols);
      const plan = planHeights(
        availH,
        spacing.gap,
        rows.map((row) => ({
          weight: Math.max(...row.map((module) => module.weight)),
          minH: Math.max(...row.map((module) => minPanelOf(module, spacing))),
        })),
      );
      if (plan.fits) {
        rowHeights = plan.heights;
        fits = plan.fits;
        break;
      }
      const dropIndex = pickDroppableIndex(placeable);
      warnings.push(
        `画布空间不足，已略过优先级较低的模块「${placeable[dropIndex].title}」`,
      );
      placeable.splice(dropIndex, 1);
    }
    if (!fits) rows = [];

    let rowY = cursorY;
    rows.forEach((row, rowIndex) => {
      const rowH = rowHeights[rowIndex] ?? Math.floor(availH / rows.length);
      let columnX = spacing.canvasMargin;
      row.forEach((module) => {
        const span = clampSpan(module.span, cols);
        const rect: Rect = {
          x: columnX,
          y: rowY,
          w: colW * span + spacing.gap * (span - 1),
          h: rowH,
        };
        columnX += rect.w + spacing.gap;
        placeModule(
          components,
          module,
          rect,
          {
            data,
            theme,
            spacing,
            layout: 'standard',
            period,
            mode: 'pending',
            hierarchical: !!semantic.learnedLayout || !!semantic.designVariant,
          },
          warnings,
        );
        moduleMeta.push(toModuleMeta(module));
      });
      rowY += rowH + spacing.gap;
    });
  }

  if (!components.length) {
    throw new Error('DASHBOARD_COMPILE_EMPTY: 语义计划没有产出任何组件');
  }
  const count = (items: DashboardDraftComponent[]): number =>
    items.reduce((total, item) => total + 1 + count(item.children || []), 0);
  const componentCount = count(components);

  return {
    schemaVersion: 'glrich.chart-dashboard-draft/v1',
    applyMode: 'review_only',
    target,
    draft: {
      source,
      replaceCurrent: !target.pageEmpty,
      defaultDataMode: 'pending',
      layout: 'standard',
      scene: { source: 'empty' },
      design: {
        archetype: semantic.archetype,
        visualPreset: theme.id,
        density: semantic.density,
      },
      summary:
        source === 'ai'
          ? `已生成驾驶舱草稿（${recipe?.label || '通用'} · ${theme.label}）：${componentCount} 个组件（统计周期 ${period.label}），请预览确认。`
          : `AI 暂不可用，已按业务配方「${recipe?.label || '通用'}」生成 ${componentCount} 个组件的驾驶舱草稿。`,
      warnings: composeWarnings(warnings, target.pageEmpty),
      period,
      canvas,
      modules: moduleMeta,
      components,
    },
  };
}

// ---------------------------------------------------------------------------
// 主编译入口
// ---------------------------------------------------------------------------

/**
 * 某个语义计划在给定画布上的三维分区。
 *
 * 侧栏宽度由**配方**声明（放明细表的配方需要更宽），间距由密度决定。
 * 导出它是为了让预览与测试用**同一份**分区：测试若自己按默认比例算，
 * 就会与编译结果不一致，把正确的布局判成越界。
 */
export function dashboardTwinRegions(
  semantic: SemanticPlan,
  canvas: { width: number; height: number },
): DigitalTwinRegions {
  const recipe = DASHBOARD_RECIPES[semantic.archetype];
  const spacing = resolveSpacing(semantic.density);
  return digitalTwinRegions(canvas, {
    sideRatio:
      semantic.learnedLayout?.category === 'digital-twin'
        ? (semantic.learnedLayout.regions.find(
            (region) =>
              region.rect.x === 0 &&
              region.rect.h > semantic.learnedLayout!.canvas.height * 0.5,
          )?.rect.w || 0) / semantic.learnedLayout.canvas.width ||
          recipe?.sideRatio
        : recipe?.sideRatio,
    gap: spacing.gap,
    margin: spacing.canvasMargin,
    ...(semantic.archetype === 'equipment-twin' ? {
      minSideWidth: Math.max(...semantic.modules.filter(isContentModule).map(module => minBodyWidthOf(module))) + spacing.inset * 2,
    } : {}),
  });
}

/**
 * 编译入口。
 *
 * 语义计划在这里**再定稿一次**（`finalizeSemanticPlan`）：布局与主题由配方
 * 与用户原话决定，模型输出只提供模块组合与措辞。调用方直接传模型产出的
 * 计划即可，不需要自己保证一致性 —— 这是"代码说了算"的唯一落点。
 */
export function compileDashboardDraft(input: {
  semantic: SemanticPlan;
  target: DashboardDraftTarget;
  source: 'ai' | 'fallback';
  warnings?: string[];
  now?: Date;
  /** 用户原话（用于主题/密度关键词判定）；缺省时用语义计划自带的取值 */
  userInput?: string;
  /** digital-twin 布局下的三维场景来源；standard 布局忽略该值 */
  sceneSource?: 'reuse' | 'empty';
  learnedLayout?: LearnedLayout;
  designVariant?: import('./design/types').DesignVariant;
  visualPresetOverride?: DashboardVisualPreset;
}): DashboardDraftEnvelope {
  const { target, source } = input;
  const semantic = finalizeSemanticPlan(
    input.userInput || '',
    input.semantic,
    target.canvas,
    input.learnedLayout,
    input.designVariant,
    input.visualPresetOverride,
  );
  const warnings = [...(input.warnings || [])];
  const theme = resolveDashboardTheme(
    semantic.visualPreset || DEFAULT_VISUAL_PRESET,
  );
  const spacing = resolveSpacing(semantic.density);
  const period = computeReportingPeriod(semantic.period, input.now, semantic.timeZone, semantic.periodExplicit);
  const recipe = DASHBOARD_RECIPES[semantic.archetype];

  // 一份数据驱动整页：口径不成立时报警而不是发出一页自相矛盾的数据
  const data = buildDashboardDataset({
    // 标题和配色不是数据身份，业务改名不能重新抽取示例数值。
    seed: `${semantic.entityRef || semantic.archetype}:${period.label}`,
    entity: semantic.entityRef,
    regionNames: recipe?.dataset.regionNames || [],
    devicePrefix: recipe?.dataset.devicePrefix || '设备',
    deviceMix: recipe?.dataset.deviceMix,
    dayCount: period.dayCount,
    dayLabels: reportingDayLabels(period),
    units: recipe?.dataset.units || {
      volume: '吨',
      output: '吨',
      intensity: 'kWh/t',
      rate: '%',
      device: '台',
    },
    volumeRange: recipe?.dataset.volumeRange,
    outputPerDay: recipe?.dataset.outputPerDay,
    intensityScale: recipe?.dataset.intensityScale,
    rateRange: recipe?.dataset.rateRange,
  });
  checkDatasetConsistency(data).forEach((issue) => {
    warnings.push(`示例数据口径异常（已按防御逻辑继续）：${issue}`);
  });
  // 显式三维诉求 + 二维配方（设备监控）是**允许**的组合，但用户可能没料到，
  // 所以显式记一条，避免事后翻代码猜"为什么这次没有三维底座"
  if (
    isExplicitThreeDimensionalIntent(input.userInput || '') &&
    semantic.layout !== 'digital-twin'
  ) {
    warnings.push(
      `需求里提到了三维/孪生，但按业务配方「${recipe?.label || '通用'}」生成了二维布局；如需三维铺底请说明以三维场景为主。`,
    );
  }

  const sceneSource = input.sceneSource === 'reuse' ? 'reuse' : 'empty';
  if (input.learnedLayout && semantic.layout === 'standard' && (!input.designVariant || input.designVariant === 'overview')) {
    const learned = compileLearnedRegions({
      semantic,
      target,
      source,
      warnings,
      period,
      data,
      theme,
      spacing,
    });
    if (learned) return applyThemeChrome(learned, theme);
    warnings.push(
      '参考布局的区域无法容纳当前业务模块，已保留来源风格并按模块最小阅读尺寸重新排版。',
    );
  }
  if (semantic.layout === 'digital-twin') {
    return applyThemeChrome(compileDigitalTwinDraft({
      semantic,
      target,
      source,
      warnings,
      period,
      sceneSource,
      data,
      theme,
      spacing,
    }), theme);
  }
  return applyThemeChrome(compileStandardDraft({
    semantic,
    target,
    source,
    warnings,
    period,
    data,
    theme,
    spacing,
  }), theme);
}

function compileLearnedRegions(input: {
  semantic: SemanticPlan;
  target: DashboardDraftTarget;
  source: 'ai' | 'fallback';
  warnings: string[];
  period: DashboardPeriod;
  data: DashboardDataset;
  theme: DashboardTheme;
  spacing: DashboardSpacing;
}): DashboardDraftEnvelope | null {
  const { semantic, target, source, warnings, period, data, theme, spacing } =
    input;
  const learned = semantic.learnedLayout!;
  const sx = target.canvas.width / learned.canvas.width;
  const sy = target.canvas.height / learned.canvas.height;
  const slots: Rect[] = [];
  const visit = (regions: LearnedLayout['regions'], px = 0, py = 0) => {
    for (const region of regions) {
      const absolute = {
        ...region.rect,
        x: px + region.rect.x,
        y: py + region.rect.y,
      };
      if (region.children.length)
        visit(region.children, absolute.x, absolute.y);
      else if (absolute.h >= 180 && absolute.w >= 250)
        slots.push({
          x: Math.round(absolute.x * sx) + spacing.gap / 2,
          y: Math.round(absolute.y * sy) + spacing.gap / 2,
          w: Math.floor(absolute.w * sx) - spacing.gap,
          h: Math.floor(absolute.h * sy) - spacing.gap,
        });
    }
  };
  visit(learned.regions);
  const available = slots.filter(
    (rect) =>
      rect.x >= 0 &&
      rect.y >= 70 &&
      rect.x + rect.w <= target.canvas.width &&
      rect.y + rect.h <= target.canvas.height,
  );
  const assignments: Array<{ module: SemanticModule; rect: Rect }> = [];
  for (const module of semantic.modules
    .filter(isContentModule)
    .sort((a, b) => minPanelOf(b, spacing) - minPanelOf(a, spacing))) {
    const index = available.findIndex(
      (rect) =>
        rect.h >= minPanelOf(module, spacing) &&
        rect.w - spacing.inset * 2 >= minBodyWidthOf(module) &&
        assignments.every((item) => !rectsIntersect(item.rect, rect)),
    );
    if (index < 0) return null;
    assignments.push({ module, rect: available.splice(index, 1)[0] });
  }
  if (!assignments.length) return null;
  const components: DashboardDraftComponent[] = [];
  const info = semantic.modules.find((module) => module.kind === 'infoBar');
  if (info)
    components.push(
      infoBarComponent(
        `${info.id}:main`,
        { x: 0, y: 0, w: target.canvas.width, h: 70 },
        { leftLabel: period.label, rightLabel: '数据状态' },
      ),
    );
  components.push(
    buildTitleComponent(
      'ScreenMainTitle',
      semantic,
      period,
      {
        x: target.canvas.width * 0.28,
        y: 0,
        w: target.canvas.width * 0.44,
        h: 70,
      },
      '参考布局',
    ),
  );
  assignments.forEach(({ module, rect }) =>
    placeModule(
      components,
      module,
      rect,
      {
        data,
        theme,
        spacing,
        mode: 'pending',
        layout: 'standard',
        hierarchical: true,
        period,
      },
      warnings,
    ),
  );
  return {
    schemaVersion: 'glrich.chart-dashboard-draft/v1',
    applyMode: 'review_only',
    target,
    draft: {
      source,
      replaceCurrent: !target.pageEmpty,
      defaultDataMode: 'pending',
      layout: 'standard',
      scene: { source: 'empty' },
      design: {
        archetype: semantic.archetype,
        visualPreset: theme.id,
        density: semantic.density,
      },
      summary: `已按「${learned.name}」区域布局生成原生组件草稿，指标可独立编辑。`,
      warnings,
      period,
      canvas: target.canvas,
      modules: semantic.modules.map(toModuleMeta),
      components,
    },
  };
}

function capabilityOf(kind: DashboardModuleKind): string {
  return DASHBOARD_KIND_TO_COMPONENT[kind] || 'LineCommon';
}

const DASHBOARD_KIND_TO_COMPONENT = Object.fromEntries(
  DASHBOARD_CAPABILITIES.map(item => [item.kind, item.componentType]),
);

/** 供测试与调试：把"配方 -> 组件顺序"的判断读出来 */
export const DASHBOARD_KIND_COMPONENT_MAP = DASHBOARD_KIND_TO_COMPONENT;

/** 内部导出给测试用（高度分配的正确性直接决定了排版质量） */
export const __internals = { planHeights, packRows, pickDroppableIndex };
