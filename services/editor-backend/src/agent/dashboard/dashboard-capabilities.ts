import { AgentRiskLevel, AgentRunScope } from '../agent.types';
import { chartTurn } from '../chart-turn';
import { OVERVIEW_PAGE_CREATION_INTENT } from '../scene/design';
import { dashboardComponentCapabilities } from '../../component-catalog/catalog';
import type { ComponentCapability } from '@w3d/contracts/schemas';
import type { SemanticMetricLike } from './dashboard-data';
import {
  resolveDashboardRecipe,
  requestsTwoDimensionalLayout,
} from './dashboard-recipes';

/**
 * 驾驶舱生成可用的大屏组件能力目录。
 *
 * 这里只描述「能力与数据槽位」，不含任何组件默认配置；真正的默认配置
 * 由前端 createComponent 从组件自身 config.ts 构造后再叠加 option 补丁。
 * 模型看到的也是这份目录的精简摘要，保证它只能引用现有组件。
 *
 * `minBody` 全部是**正文**最小尺寸（不含表头与内缩）。校验时必须换算成
 * 面板高度再比较，见 `dashboard-theme.ts` 的 `minPanelHeight` —— 直接拿它
 * 和面板高度比会低估需求，图表被压扁却仍然"通过"。
 */

export type DashboardModuleKind = NonNullable<ComponentCapability['dashboard']>['kind'];

/** 语义指标：模型与配方都只给名称与单位，数值由数据层算 */
export type SemanticMetric = SemanticMetricLike;

export interface DashboardCapability {
  /** 组件目录 key（与 apps/web packages components 的 ConfigType.key 一致） */
  componentType: string;
  kind: DashboardModuleKind;
  title: string;
  description: string;
  /** 每个面板需要的正文最小尺寸（px），用于空间不足时裁剪模块 */
  minBody: { w: number; h: number };
  recommendedBody: { w: number; h: number };
}

export const DASHBOARD_CAPABILITIES: readonly DashboardCapability[] = dashboardComponentCapabilities();

export const DASHBOARD_INTENT_PATTERN =
  /(驾驶舱|大屏|可视化|看板|dashboard|监控中心|生产页面|数据页面|(?:生成|创建|搭建|设计)[^。；]{0,24}(?:围栏|工艺|巡检|跟踪|复盘|视频|园区|楼宇|楼栋|楼层|建筑|bim)[^。；]{0,12}(?:页面|工作台))/i;

/** 整页生成意图供 Agent 分流和兼容页面模板共同使用。 */
export function requestsDashboardPage(userInput: string): boolean {
  const text = (userInput || '').trim();
  if (chartTurn(text)) return false;
  const command = text.replace(/^(?:(?:请|帮我|给我|我想|我需要|需要|能否|能不能|先)[，, ]*)*/u, '');
  if (!/^(?:重新生成|重建|重做|整页替换|从零|创建|新建|生成|制作|做一个|做个|设计一个|搭建|(?:复用|保留|基于|参考)[^，。；\n]{0,40}(?:生成|创建|搭建))/u.test(command)) return false;
  const overview = OVERVIEW_PAGE_CREATION_INTENT.test(text);
  const twinProject = /(?:创建|新建|生成|制作|做一个|做个|搭建)[^，。；\n]{0,64}(?:数字孪生|孪生)[^，。；\n]{0,16}(?:项目|工程)/.test(text);
  if (
    (!DASHBOARD_INTENT_PATTERN.test(text) &&
      !/(页面|工作台|报表|BI|模板)/i.test(text) && !twinProject && !overview)
  )
    return false;
  const rebuild = /^(?:重新生成|重建|重做|整页替换|从零)/.test(command);
  const localEdit =
    /(?:补充?|填充|接入|绑定|模拟数据|示例数据|修改|调整|更改|改成|改为|换成|换个|风格|配色|颜色|字号)/.test(
      text,
    );
  const create =
    /(?:创建|新建|生成|制作|做一个|做个|设计一个|搭建)[^，。；]{0,64}(?:驾驶舱|大屏|看板|dashboard|监控中心|生产页面|数据页面|工作台|报表|BI|页面|模板)/i.test(
      text,
    );
  return (
    rebuild || create || twinProject || overview || (DASHBOARD_INTENT_PATTERN.test(text) && !localEdit)
  );
}

/**
 * 粗筛：**可能**需要三维铺底的需求。
 *
 * 这是一个"宁可多召"的正则，**不是判据**。判据是
 * `detectDashboardLayout` / `resolveDashboardRecipe`，它还要看有没有
 * 明确的二维监控诉求 —— 「车间设备监控大屏」会命中这个正则，但正确布局
 * 是二维高密度网格，不是三维铺底。
 */
export const DIGITAL_TWIN_INTENT_PATTERN =
  /(数字孪生|三维|3d|w3d|bim|孪生|厂区|园区|工厂|车间|矿区|电站|基地|片区)/i;

/**
 * 布局模式统一判定入口：planner 覆盖模型输出、兜底计划、提示词构造
 * 都必须走这里，保证「代码说了算」只有一个事实源。
 *
 * 实现委托给配方判定（`resolveDashboardRecipe`），因为"要不要三维铺底"
 * 与"用哪个业务配方"是同一个判断，分成两处必然会分叉。
 * 规则与优先级见 `dashboard-recipes.ts` 的 `resolveDashboardRecipe`。
 */
export function detectDashboardLayout(userInput: string): DashboardLayoutMode {
  return resolveDashboardRecipe(userInput).layout;
}

/** 显式三维诉求（用户明确说了三维/孪生/BIM），与"仅出现地点词"区分开 */
export function isExplicitThreeDimensionalIntent(userInput: string): boolean {
  return (
    !requestsTwoDimensionalLayout(userInput || '') &&
    /(数字孪生|三维|3d|w3d|bim|孪生)/i.test(String(userInput || ''))
  );
}

/** 三维场景承载组件（组件库目录 key）。编辑/展示由组件自身 option.editMode 区分 */
export const W3D_EDITOR_COMPONENT_TYPE = 'W3DEditor';

/** 布局模式：standard = 二维网格；digital-twin = 三维全屏 + 四周浮层 */
export type DashboardLayoutMode = 'standard' | 'digital-twin';

export interface DigitalTwinRegions {
  top: { y: number; h: number };
  left: { x: number; w: number };
  right: { x: number; w: number };
  bottom: { h: number };
  /** 中央三维保留区（四周浮层不得侵入） */
  center: { x: number; y: number; w: number; h: number };
}

/**
 * 数字孪生分区推导：只依赖画布尺寸与配方参数，确定性输出。
 *
 * `sideRatio` 由配方给（比例参考平台三维驾驶舱惯例：顶部 ≈7.5%，底部 ≈8%，
 * 左右各 21.5%~25%）。侧栏放明细表类模块时需要更宽，配方负责声明。
 */
export function digitalTwinRegions(
  canvas: { width: number; height: number },
  options: { sideRatio?: number; gap?: number; margin?: number; minSideWidth?: number } = {},
): DigitalTwinRegions {
  const gap = options.gap ?? PANEL_GAP;
  const margin = options.margin ?? CANVAS_MARGIN;
  const sideRatio = Math.min(Math.max(options.sideRatio ?? 0.215, 0.15), 0.32);
  const topH = Math.min(Math.max(Math.round(canvas.height * 0.075), 64), 110);
  const bottomH = Math.min(Math.max(Math.round(canvas.height * 0.08), 56), 120);
  const sideW = Math.min(
    Math.max(Math.round(canvas.width * sideRatio), options.minSideWidth || 0),
    Math.floor((canvas.width - margin * 2 - gap * 4 - 120) / 2),
  );
  const leftX = margin;
  const rightX = canvas.width - margin - sideW;
  const bodyTop = topH + gap;
  const bodyBottom = canvas.height - bottomH - gap;
  return {
    top: { y: 0, h: topH },
    left: { x: leftX, w: sideW },
    right: { x: rightX, w: sideW },
    bottom: { h: bottomH },
    center: {
      x: leftX + sideW + gap,
      y: bodyTop,
      w: Math.max(rightX - (leftX + sideW) - gap * 2, 120),
      h: Math.max(bodyBottom - bodyTop - gap, 120),
    },
  };
}

/** 语义规划允许的模块类型集合（模型只能在此范围内选择） */
export const SEMANTIC_MODULE_KINDS: readonly DashboardModuleKind[] =
  DASHBOARD_CAPABILITIES.map((item) => item.kind);

export function findCapability(
  componentType: string,
): DashboardCapability | undefined {
  return DASHBOARD_CAPABILITIES.find(
    (item) => item.componentType === componentType,
  );
}

/** 面板底板（区块卡片），每个内容模块各配一块 */
export const SECTION_PANEL_COMPONENT_TYPE = 'ScreenSectionCard';
/** 示例数据/待接入提示徽标 */
export const BADGE_COMPONENT_TYPE = 'TextGradient';

/** 面板头部高度与内容留白，布局编译统一使用 */
export const PANEL_HEADER_H = 44;
export const PANEL_GAP = 12;
export const PANEL_INSET = 16;
export const CANVAS_MARGIN = 24;

/** 驾驶舱生成工具名（工具目录注册名，客户端执行） */
export const DASHBOARD_DRAFT_TOOL_BASE_NAME = 'fill_dashboard_draft';

export function dashboardDraftToolName(scope: AgentRunScope): string {
  return `${scope.toLowerCase()}.${DASHBOARD_DRAFT_TOOL_BASE_NAME}`;
}

export const DASHBOARD_DRAFT_RISK = AgentRiskLevel.DRAFT;
