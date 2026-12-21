/**
 * 驾驶舱视觉主题层。
 *
 * ## 为什么需要这一层
 *
 * 组件自带的「具名预设」只管标题、底板、边框、角标这些**卡片外壳**字段；
 * 图表内部的坐标轴、网格线、图例文字、折线宽度、表格状态色**不在预设里**，
 * 由调用方给。没有统一主题时，每个模块各写一套颜色，同一页会出现两三种
 * 绿色和两三种字号 —— 这是"生成效果差"里最容易被误当成模型问题的部分。
 *
 * ## 职责划分（别在这里复制组件的颜色表）
 *
 * - `section.themePreset` / `framePreset` / `headerPreset` 只给**名字**：
 *   前端用组件自身的预设表展开成真实字段。这样颜色只存在于组件里一处，
 *   后端换主题只需换名字，不会与组件分叉。
 * - `palette` / `axis` / `legend` / `table` / `chart` 是 ECharts 侧字段，
 *   组件具名预设不覆盖它们，因此必须由这里提供。
 *
 * ## 密度
 *
 * 密度决定面板间距/内缩/表头高度，直接影响一页能放下的信息量与"松紧感"。
 * 指挥类（黑青绿）用 `dense`，三维孪生类用 `balanced`。
 */

export type DashboardVisualPreset =
  | 'bi-light'
  | 'industrial-blue'
  | 'command-teal'
  | 'ocean-industrial'
  | 'central-center'
  | 'minimal-industrial';

export type DashboardDensity = 'comfortable' | 'balanced' | 'dense';

/** 面板间距参数：由密度推导，布局与内嵌模块共用同一份 */
export interface DashboardSpacing {
  /** 面板之间的间距 */
  gap: number;
  /** 面板内边距（正文左右内缩） */
  inset: number;
  /** 面板头部高度 */
  headerH: number;
  /** 画布外边距 */
  canvasMargin: number;
}

export interface DashboardTheme {
  id: DashboardVisualPreset;
  label: string;
  background: string;
  surfaceColor: string;
  actionTextColor: string;
  /** 面板外壳：只给具名预设名 + 少量覆盖，前端用组件预设表展开 */
  section: {
    themePreset: 'industrialBlue' | 'deepSea' | 'techGlow' | 'businessLight';
    framePreset:
      'classic' | 'industrialCenter' | 'leftRail' | 'glassPanel' | 'minimalLine';
    headerPreset: 'classic' | 'compact' | 'glow';
    titleFontSize: number;
  };
  /** 图表系列调色板（按顺序分配） */
  palette: string[];
  axis: {
    labelColor: string;
    labelFontSize: number;
    lineColor: string;
    splitLineColor: string;
  };
  legend: {
    textColor: string;
    fontSize: number;
    itemWidth: number;
    itemHeight: number;
    itemGap: number;
  };
  metric: {
    titleColor: string;
    valueColor: string;
    unitColor: string;
    /** 首个/主指标的强调色 */
    accentColor: string;
    titleFontSize: number;
    valueFontSize: number;
    unitFontSize: number;
  };
  table: {
    headerColor: string;
    rowTextColor: string;
    rowOddBackground: string;
    rowEvenBackground: string;
    rowHeight: number;
    headerFontSize: number;
    rowFontSize: number;
    /** 状态词 -> 颜色；表与明细共用，避免同一状态两种颜色 */
    statusColors: Record<string, string>;
  };
  chart: {
    lineWidth: number;
    symbolSize: number;
    barWidth: number;
    barRadius: [number, number, number, number];
  };
}

const INDUSTRIAL_BLUE: DashboardTheme = {
  id: 'industrial-blue',
  label: '深蓝工业',
  background: '#071321', surfaceColor: '#14273d', actionTextColor: '#082638',
  section: {
    themePreset: 'industrialBlue',
    framePreset: 'classic',
    headerPreset: 'classic',
    titleFontSize: 18,
  },
  palette: ['#4fd1ff', '#7cf7c4', '#ffb347', '#ff7a6b', '#a78bfa', '#5be7ff'],
  axis: {
    labelColor: 'rgba(190, 220, 240, 0.85)',
    labelFontSize: 12,
    lineColor: 'rgba(120, 180, 220, 0.35)',
    splitLineColor: 'rgba(120, 180, 220, 0.16)',
  },
  legend: {
    textColor: 'rgba(200, 228, 245, 0.85)',
    fontSize: 12,
    itemWidth: 12,
    itemHeight: 8,
    itemGap: 12,
  },
  metric: {
    titleColor: 'rgba(191, 222, 240, 0.78)',
    valueColor: '#e9f7ff',
    unitColor: 'rgba(173, 224, 247, 0.88)',
    accentColor: '#7cf7c4',
    titleFontSize: 15,
    valueFontSize: 34,
    unitFontSize: 15,
  },
  table: {
    headerColor: '#8fd8ff',
    rowTextColor: 'rgba(214, 236, 250, 0.92)',
    rowOddBackground: 'rgba(18, 48, 70, 0.42)',
    rowEvenBackground: 'rgba(11, 32, 48, 0.30)',
    rowHeight: 26,
    headerFontSize: 14,
    rowFontSize: 13,
    statusColors: {
      运行: '#5BE7A9',
      在线: '#5BE7A9',
      正常: '#5BE7A9',
      待机: '#FFB347',
      关注: '#FF6B6B',
      告警: '#FF6B6B',
      离线: '#8FA6B8',
    },
  },
  chart: {
    lineWidth: 3,
    symbolSize: 5,
    barWidth: 16,
    barRadius: [3, 3, 0, 0],
  },
};

const COMMAND_TEAL: DashboardTheme = {
  id: 'command-teal',
  label: '黑青绿指挥',
  background: '#061a1d', surfaceColor: '#0d292c', actionTextColor: '#06382e',
  section: {
    themePreset: 'deepSea',
    framePreset: 'minimalLine',
    headerPreset: 'compact',
    titleFontSize: 16,
  },
  palette: ['#3dffd0', '#59e0ff', '#ffd166', '#ff8a6b', '#9d8cff', '#7cf7c4'],
  axis: {
    labelColor: 'rgba(150, 226, 219, 0.72)',
    labelFontSize: 11,
    lineColor: 'rgba(78, 214, 196, 0.22)',
    splitLineColor: 'rgba(78, 214, 196, 0.10)',
  },
  legend: {
    textColor: 'rgba(186, 255, 247, 0.82)',
    fontSize: 11,
    itemWidth: 10,
    itemHeight: 8,
    itemGap: 10,
  },
  metric: {
    titleColor: 'rgba(150, 226, 219, 0.70)',
    valueColor: '#d9fffa',
    unitColor: 'rgba(120, 234, 220, 0.80)',
    accentColor: '#4ed6c4',
    titleFontSize: 13,
    valueFontSize: 32,
    unitFontSize: 13,
  },
  table: {
    headerColor: '#4ed6c4',
    rowTextColor: 'rgba(210, 245, 240, 0.90)',
    rowOddBackground: 'rgba(8, 35, 38, 0.55)',
    rowEvenBackground: 'rgba(6, 24, 28, 0.40)',
    rowHeight: 24,
    headerFontSize: 13,
    rowFontSize: 12,
    statusColors: {
      运行: '#3dffd0',
      在线: '#3dffd0',
      正常: '#3dffd0',
      待机: '#ffd166',
      关注: '#ff8a6b',
      告警: '#ff8a6b',
      离线: '#6f8f96',
    },
  },
  chart: {
    lineWidth: 2,
    symbolSize: 4,
    barWidth: 10,
    barRadius: [2, 2, 0, 0],
  },
};

const BI_LIGHT: DashboardTheme = {
  id: 'bi-light', label: '浅色 BI', background: '#f3f6fa', surfaceColor: '#ffffff', actionTextColor: '#ffffff',
  section: { themePreset: 'businessLight', framePreset: 'glassPanel', headerPreset: 'compact', titleFontSize: 18 },
  palette: ['#2468c7', '#168060', '#b5741b', '#677f9d', '#c44040', '#208399'],
  axis: { labelColor: '#53677f', labelFontSize: 12, lineColor: '#dce4ee', splitLineColor: '#e7edf5' },
  legend: { textColor: '#334d68', fontSize: 12, itemWidth: 12, itemHeight: 8, itemGap: 12 },
  metric: { titleColor: '#53677f', valueColor: '#172b44', unitColor: '#64748b', accentColor: '#2468c7', titleFontSize: 15, valueFontSize: 34, unitFontSize: 15 },
  table: { headerColor: '#334d68', rowTextColor: '#24364b', rowOddBackground: '#f5f8fc', rowEvenBackground: '#ffffff', rowHeight: 27, headerFontSize: 14, rowFontSize: 13,
    statusColors: { 运行: '#168060', 在线: '#168060', 正常: '#168060', 待机: '#a8680a', 关注: '#c44040', 告警: '#c44040', 离线: '#64748b' } },
  chart: { lineWidth: 2, symbolSize: 4, barWidth: 12, barRadius: [2, 2, 0, 0] },
};

export const DASHBOARD_THEMES: Record<DashboardVisualPreset, DashboardTheme> = {
  'bi-light': BI_LIGHT,
  'industrial-blue': INDUSTRIAL_BLUE,
  'command-teal': COMMAND_TEAL,
  'ocean-industrial': {
    ...INDUSTRIAL_BLUE,
    id: 'ocean-industrial',
    label: '深海工业风',
    section: {
      ...INDUSTRIAL_BLUE.section,
      themePreset: 'deepSea',
      framePreset: 'leftRail',
      headerPreset: 'compact',
    },
    palette: ['#06c7f2', '#3d84ff', '#37dfbc', '#ffd166'],
    metric: {
      ...INDUSTRIAL_BLUE.metric,
      valueColor: '#06c7f2',
      accentColor: '#37dfbc',
    },
  },
  'central-center': {
    ...INDUSTRIAL_BLUE,
    id: 'central-center',
    label: '中控中心大屏风',
    section: {
      ...INDUSTRIAL_BLUE.section,
      framePreset: 'industrialCenter',
      headerPreset: 'glow',
    },
    palette: ['#2da7ff', '#04e3ff', '#a2baff', '#ffae43'],
    metric: {
      ...INDUSTRIAL_BLUE.metric,
      valueColor: '#04e3ff',
      accentColor: '#ffae43',
    },
  },
  'minimal-industrial': {
    ...INDUSTRIAL_BLUE,
    id: 'minimal-industrial',
    label: '极简工业风',
    section: {
      ...INDUSTRIAL_BLUE.section,
      themePreset: 'techGlow',
      framePreset: 'minimalLine',
      headerPreset: 'compact',
    },
    palette: ['#55b7fa', '#4ee8c3', '#ffca65', '#9b91fb'],
    metric: {
      ...INDUSTRIAL_BLUE.metric,
      valueColor: '#55b7fa',
      accentColor: '#4ee8c3',
    },
  },
};

export const DEFAULT_VISUAL_PRESET: DashboardVisualPreset = 'industrial-blue';

/** 主题名归一化：未知一律回默认，调用方不需要处理 undefined */
export function resolveDashboardTheme(value: unknown): DashboardTheme {
  const key =
    typeof value === 'string'
      ? (value.trim() as DashboardVisualPreset)
      : DEFAULT_VISUAL_PRESET;
  return DASHBOARD_THEMES[key] || DASHBOARD_THEMES[DEFAULT_VISUAL_PRESET];
}

/** 密度 -> 间距参数；布局与模块补丁必须共用同一份，否则正文会被表头压掉 */
export function resolveSpacing(density: DashboardDensity): DashboardSpacing {
  switch (density) {
    case 'comfortable':
      return { gap: 16, inset: 18, headerH: 46, canvasMargin: 28 };
    case 'dense':
      return { gap: 8, inset: 10, headerH: 32, canvasMargin: 16 };
    case 'balanced':
    default:
      return { gap: 12, inset: 16, headerH: 44, canvasMargin: 24 };
  }
}

export function insightPresentation(theme: Pick<DashboardTheme, 'id'>, spacing: Pick<DashboardSpacing, 'gap'>) {
  return {
    themePreset: theme.id === 'bi-light' ? 'bi-light' : theme.id === 'command-teal' ? 'command-dark' : 'industrial-dark',
    density: spacing.gap <= 10 ? 'compact' : spacing.gap >= 16 ? 'comfortable' : 'standard',
  };
}

export function dashboardChrome(theme: DashboardTheme) {
  if (theme.id !== 'bi-light') return { title: {}, infoBar: {} };
  return {
    title: {
      titleFontFamily: 'Microsoft YaHei, sans-serif', subTitleFontFamily: 'Microsoft YaHei, sans-serif',
      titleColor: theme.metric.valueColor, titleColorEnd: theme.metric.valueColor, subTitleColor: theme.axis.labelColor,
      titleLetterSpacing: 1, titleStrokeWidth: 0, titleStrokeColor: 'transparent', titleShadowColor: 'transparent', titleShadowBlur: 0,
      showTitleUnderline: false, showTopCorners: false, glowColor: 'transparent', glowOpacity: 0, decoColor: 'transparent', decoGlowColor: 'transparent',
    },
    infoBar: {
      labelColor: theme.axis.labelColor, valueColor: theme.metric.valueColor, timeColor: theme.metric.valueColor, subValueColor: theme.axis.labelColor,
      background: theme.surfaceColor, borderColor: theme.axis.lineColor, splitColor: theme.axis.lineColor,
      glowColor: 'transparent', tagTextColor: theme.metric.accentColor, tagBackground: '#eaf1ff', tagBorderColor: '#ccdaf5',
      titleUnderlineColor: theme.axis.lineColor, showCorners: false,
    },
  };
}

/**
 * 面板正文矩形：从面板矩形扣掉表头与内缩。
 *
 * 抽成函数是因为「正文最小尺寸」校验必须用**正文**高度而不是面板高度 ——
 * 用面板高度做判据时，一个 200px 的面板减去 44px 表头 + 16px 内缩只剩
 * 140px 正文，图表会被压扁却仍然"通过"校验，最终表现为图表被裁切。
 */
export function panelBodyRect(
  rect: { x: number; y: number; w: number; h: number },
  spacing: DashboardSpacing,
): { x: number; y: number; w: number; h: number } {
  return {
    x: rect.x + spacing.inset,
    y: rect.y + spacing.headerH + 4,
    w: Math.max(rect.w - spacing.inset * 2, 40),
    h: Math.max(rect.h - spacing.headerH - 8, 40),
  };
}

/** 一个模块占满面板所需的最小**面板**高度（正文最小高度 + 表头 + 内缩） */
export function minPanelHeight(
  minBodyH: number,
  spacing: DashboardSpacing,
): number {
  return minBodyH + spacing.headerH + 8;
}
