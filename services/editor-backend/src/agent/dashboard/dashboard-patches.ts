import {
  type DashboardChannel,
  type DashboardDataset,
  type SemanticMetricLike,
  channelSeries,
  metricUnit,
  resolveChannel,
  resolveMetricValue,
} from './dashboard-data';
import {
  type DashboardSpacing,
  type DashboardTheme,
  insightPresentation,
  panelBodyRect,
} from './dashboard-theme';
import {
  SECTION_PANEL_COMPONENT_TYPE,
  type DashboardModuleKind,
} from './dashboard-capabilities';
import { insightEmission } from './modules/insights';
import { analysisEmission } from './modules/analysis';
import { emergencyEmission } from './modules/emergency';
import { specialistEmission } from './modules/specialist';
import { monitoringEmission } from './modules/monitoring';
import { scrollingEmission } from './modules/scrolling';
import { operationsEmission } from './modules/operations';
import { businessEmission } from './modules/business';
import { spatialEmission } from './modules/spatial';
import { buildingEmission } from './modules/buildings';
import { engineeringEmission } from './modules/engineering';
import { insightDailyRows, insightFilterFields } from './modules/data';

/**
 * 语义模块 -> 真实组件 option 补丁。
 *
 * ## 这一层在解决什么
 *
 * 之前的补丁函数各自写死颜色、字号、轴样式，于是：
 * - 换主题时"配置里写了主题、画面没变"（因为字段没落到组件真正读的键上）；
 * - 同一页出现两三种绿色、两三种字号；
 * - 每个模块各自造数，出现总量与构成合计对不上的穿帮。
 *
 * 现在所有颜色来自 `DashboardTheme`、所有数值来自 `DashboardDataset`，
 * 变体（variant）决定数据取哪一片 —— 于是"同一个区域能耗"在排名、占比、
 * 明细里必然是同一个数。
 *
 * ## 铁律
 *
 * 组件类型、坐标、数值全部由这里与布局编译器产生；模型只给名称与单位。
 * 待接入模式（pending）**绝不写入任何示例数值**：仪表盘给 `dataset: null`
 * （渲染"暂无数据"覆盖层），而不是 0 —— 0 会被当成真实测量值。
 */

export type DashboardDataMode = 'pending' | 'sample';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 一次模块内容产出：一个组件 + 它在面板正文里的实际矩形 */
export interface ModuleEmission {
  /** 与模块 id 拼成草稿 key 的后缀，如 `chart` / `metric:0` */
  keySuffix: string;
  componentType: string;
  name: string;
  rect: Rect;
  pending: Record<string, unknown>;
  sample?: Record<string, unknown>;
  children?: ModuleEmission[];
  containerSlot?: string;
}

export interface ModulePatchContext {
  /** 模块身份与语义 */
  module: {
    id: string;
    kind: DashboardModuleKind;
    title: string;
    role: string;
    metrics: SemanticMetricLike[];
    dimension?: string;
    variant?: string;
    presentation?: 'overview' | 'analysis' | 'operations';
  };
  data: DashboardDataset;
  period: { start: string; end: string; timeZone?: string; explicit?: boolean };
  theme: DashboardTheme;
  spacing: DashboardSpacing;
  mode: DashboardDataMode;
  /** 面板正文矩形（已扣掉表头与内缩） */
  body: Rect;
  /** 数字孪生布局下 metricRow 走 2 列网格，通栏布局走一行 */
  layout: 'standard' | 'digital-twin';
}

const pad2 = (value: number) => String(value).padStart(2, '0');

// ---------------------------------------------------------------------------
// 面板底板
// ---------------------------------------------------------------------------

/**
 * 区块卡片补丁。
 *
 * **只给具名预设 + 少量真实字段**：颜色表在组件自身（`screenSectionCardPresetMap`），
 * 前端会用 `applyScreenSectionCardPreset` 展开成完整字段后再叠加本补丁。
 * 后端复制一份颜色表就会与组件分叉，所以这里只声明"用哪套"。
 */
export function buildSectionPanel(
  key: string,
  title: string,
  rect: Rect,
  theme: DashboardTheme,
  spacing: DashboardSpacing,
  zIndex: number,
  meta = '',
): {
  key: string;
  componentType: string;
  name: string;
  attr: Rect & { zIndex: number };
  option: Record<string, unknown>;
} {
  return {
    key,
    componentType: SECTION_PANEL_COMPONENT_TYPE,
    name: `${title}（区块）`,
    attr: { ...rect, zIndex },
    option: {
      title,
      subTitle: '',
      themePreset: theme.section.themePreset,
      framePreset: theme.section.framePreset,
      headerPreset: theme.section.headerPreset,
      showRightMeta: Boolean(meta),
      rightMetaText: meta,
      headerHeight: spacing.headerH,
      titleFontSize: theme.section.titleFontSize,
      showCorners: theme.id !== 'bi-light' && theme.section.framePreset !== 'minimalLine',
      showIcon: theme.id !== 'bi-light',
    },
  };
}

// ---------------------------------------------------------------------------
// 通用图表外壳（轴、图例、网格、调色板）
// ---------------------------------------------------------------------------

function axisLabel(theme: DashboardTheme) {
  return { color: theme.axis.labelColor, fontSize: theme.axis.labelFontSize };
}

function legendOption(theme: DashboardTheme, show: boolean) {
  return {
    show,
    top: 4,
    left: 'center',
    icon: 'roundRect',
    itemWidth: theme.legend.itemWidth,
    itemHeight: theme.legend.itemHeight,
    itemGap: theme.legend.itemGap,
    textStyle: {
      color: theme.legend.textColor,
      fontSize: theme.legend.fontSize,
    },
  };
}

function categoryAxis(theme: DashboardTheme, boundaryGap = true) {
  return {
    type: 'category',
    boundaryGap,
    axisLine: { lineStyle: { color: theme.axis.lineColor } },
    axisTick: { show: false },
    splitLine: { show: false },
    axisLabel: axisLabel(theme),
  };
}

function valueAxis(theme: DashboardTheme, extra: Record<string, unknown> = {}) {
  return {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { lineStyle: { color: theme.axis.splitLineColor } },
    axisLabel: axisLabel(theme),
    ...extra,
  };
}

/** 示例模式下锁定数值范围，让波动可见；待接入模式交给自适应 */
function sampleBounds(
  values: number[],
  padRatio = 0.25,
): Record<string, unknown> {
  if (!values.length) return {};
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max(
    (max - min) * padRatio,
    Math.max(Math.abs(max) * 0.02, 1),
  );
  return { min: Math.floor(min - pad), max: Math.ceil(max + pad) };
}

function seriesNames(metrics: SemanticMetricLike[]): string[] {
  return metrics.map((metric) => metric.name);
}

/** 图例/系列名去重：重名会让 ECharts 只画一条线，另一条静默消失 */
function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = seen.get(name) || 0;
    seen.set(name, count + 1);
    return count === 0 ? name : `${name}(${count + 1})`;
  });
}

// ---------------------------------------------------------------------------
// 趋势 / 双轴
// ---------------------------------------------------------------------------

function trendEmission(ctx: ModulePatchContext): ModuleEmission {
  const { module, data, theme, mode } = ctx;
  const dimension = module.dimension || '日期';
  const names = uniqueNames(
    seriesNames(module.metrics.length ? module.metrics : [{ name: '数值' }]),
  );
  const metrics = module.metrics.length
    ? module.metrics
    : [{ name: '数值' as string }];
  const channels: DashboardChannel[] = metrics.map(
    (metric) => metric.channel || resolveChannel(metric.name, metric.unit),
  );
  const seriesValues = channels.map((channel) => channelSeries(data, channel));
  const bounds = mode === 'sample' ? sampleBounds(seriesValues.flat()) : {};
  const source = data.daily.map((point, index) => {
    const row: Record<string, unknown> = { [dimension]: point.label };
    names.forEach((name, seriesIndex) => {
      row[name] = mode === 'sample' ? seriesValues[seriesIndex][index] : null;
    });
    return row;
  });
  const option = {
    color: theme.palette,
    legend: legendOption(theme, names.length > 1),
    grid: {
      left: 8,
      right: 18,
      top: names.length > 1 ? 34 : 16,
      bottom: 2,
      containLabel: true,
    },
    tooltip: { show: true, trigger: 'axis' },
    xAxis: categoryAxis(theme, false),
    yAxis: valueAxis(theme, bounds),
    dataset: { dimensions: [dimension, ...names], source },
    series: names.map(() => ({
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: theme.chart.symbolSize,
      showSymbol: false,
      label: { show: false },
      lineStyle: { width: theme.chart.lineWidth },
      areaStyle: { opacity: names.length > 1 ? 0.06 : 0.14 },
    })),
  };
  return {
    keySuffix: 'chart',
    componentType: 'LineCommon',
    name: module.title,
    rect: ctx.body,
    pending: option,
    sample: option,
  };
}

function trendDualEmission(ctx: ModulePatchContext): ModuleEmission {
  const { module, data, theme, mode } = ctx;
  const dimension = module.dimension || '日期';
  const first = module.metrics[0] || {
    name: '总量',
    channel: 'volume' as DashboardChannel,
  };
  const second = module.metrics[1] || {
    name: '比率',
    unit: '%',
    channel: 'rate' as DashboardChannel,
  };
  const firstChannel = first.channel || resolveChannel(first.name, first.unit);
  const secondChannel =
    second.channel || resolveChannel(second.name, second.unit);
  const firstValues = channelSeries(data, firstChannel);
  const secondValues = channelSeries(data, secondChannel);
  const secondUnit = metricUnit(second, data);
  const source = data.daily.map((point, index) => ({
    [dimension]: point.label,
    [first.name]: mode === 'sample' ? firstValues[index] : null,
    [second.name]: mode === 'sample' ? secondValues[index] : null,
  }));
  const secondIsRatio =
    secondUnit === '%' ||
    secondChannel === 'rate' ||
    secondChannel === 'online';
  const option = {
    color: theme.palette,
    legend: legendOption(theme, true),
    grid: { left: 8, right: 14, top: 34, bottom: 2, containLabel: true },
    tooltip: { show: true, trigger: 'axis' },
    xAxis: categoryAxis(theme, false),
    yAxis: [
      valueAxis(theme, mode === 'sample' ? sampleBounds(firstValues) : {}),
      valueAxis(
        theme,
        secondIsRatio
          ? { min: 70, max: 100, splitLine: { show: false } }
          : mode === 'sample'
            ? { ...sampleBounds(secondValues), splitLine: { show: false } }
            : { splitLine: { show: false } },
      ),
    ],
    dataset: { dimensions: [dimension, first.name, second.name], source },
    series: [
      {
        type: 'bar',
        yAxisIndex: 0,
        barWidth: theme.chart.barWidth,
        label: { show: false },
        itemStyle: { borderRadius: theme.chart.barRadius },
      },
      {
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        symbol: 'circle',
        symbolSize: theme.chart.symbolSize,
        showSymbol: false,
        label: { show: false },
        lineStyle: { width: theme.chart.lineWidth },
      },
    ],
  };
  return {
    keySuffix: 'chart',
    componentType: 'BarLine',
    name: module.title,
    rect: ctx.body,
    pending: option,
    sample: option,
  };
}

// ---------------------------------------------------------------------------
// 对比（柱状）
// ---------------------------------------------------------------------------

interface CategorySeries {
  dimension: string;
  categories: string[];
  series: Array<{ name: string; values: number[] }>;
  /** 待接入模式下的维度标签（不编造业务名称） */
  pendingCategories: string[];
}

/**
 * 对比图的数据装配。
 *
 * 变体决定"按什么分组"：
 * - regionState：按区域分组、各状态为系列 —— 各系列合计 === 对象状态总数；
 * - reportDone：按日期分组、上报/办结为系列 —— 与趋势用同一份日序列；
 * - default：按日期分组、总量/产出为系列。
 */
function buildCategorySeries(ctx: ModulePatchContext): CategorySeries {
  const { module, data } = ctx;
  const variant = module.variant || 'default';
  if (variant === 'regionState') {
    const states: Array<'运行' | '待机' | '关注'> = ['运行', '待机', '关注'];
    return {
      dimension: module.dimension || '区域',
      categories: data.regions.map((region) => region.name),
      pendingCategories: data.regions.map((_, index) => `区域${index + 1}`),
      series: states.map((state) => ({
        name: state,
        values: data.regions.map(
          (region) =>
            data.devices.filter(
              (item) => item.region === region.name && item.state === state,
            ).length,
        ),
      })),
    };
  }
  const labels = data.daily.map((point) => point.label);
  if (variant === 'reportDone') {
    return {
      dimension: module.dimension || '日期',
      categories: labels,
      pendingCategories: labels,
      series: [
        { name: '上报', values: data.daily.map((point) => point.volume) },
        { name: '办结', values: data.daily.map((point) => point.output) },
      ],
    };
  }
  return {
    dimension: module.dimension || '日期',
    categories: labels,
    pendingCategories: labels,
    series: [
      { name: '实际', values: data.daily.map((point) => point.volume) },
      {
        name: '计划',
        values: data.daily.map((point) => Math.round(point.output * 1.05)),
      },
    ],
  };
}

function compareEmission(ctx: ModulePatchContext): ModuleEmission {
  const { module, theme, mode } = ctx;
  const built = buildCategorySeries(ctx);
  const names = uniqueNames(built.series.map((item) => item.name));
  const sampleMax = Math.max(...built.series.flatMap((item) => item.values), 1);
  const source = built.categories.map((category, index) => {
    const row: Record<string, unknown> = {
      [built.dimension]:
        mode === 'sample' ? category : built.pendingCategories[index],
    };
    names.forEach((name, seriesIndex) => {
      row[name] =
        mode === 'sample' ? built.series[seriesIndex].values[index] : null;
    });
    return row;
  });
  const option = {
    color: theme.palette,
    legend: legendOption(theme, names.length > 1),
    grid: { left: 8, right: 16, top: 34, bottom: 2, containLabel: true },
    tooltip: { show: true, trigger: 'axis' },
    xAxis: categoryAxis(theme),
    yAxis: valueAxis(
      theme,
      mode === 'sample' ? { max: Math.ceil(sampleMax * 1.15) } : {},
    ),
    dataset: { dimensions: [built.dimension, ...names], source },
    series: names.map(() => ({
      type: 'bar',
      barWidth: theme.chart.barWidth,
      label: { show: false },
      itemStyle: { borderRadius: theme.chart.barRadius },
    })),
  };
  return {
    keySuffix: 'chart',
    componentType: 'BarCommon',
    name: module.title,
    rect: ctx.body,
    pending: option,
    sample: option,
  };
}

// ---------------------------------------------------------------------------
// 排名（横向条）
// ---------------------------------------------------------------------------

interface RankRow {
  name: string;
  value: number;
}

/** 排名数据：与占比/明细同源，保证同一名称的数字处处一致 */
function buildRankRows(ctx: ModulePatchContext): RankRow[] {
  const { module, data } = ctx;
  const variant = module.variant || 'regionRank';
  if (variant === 'deviceRank') {
    const grouped = new Map<string, number>();
    data.alerts.forEach((alert) => {
      grouped.set(alert.name, (grouped.get(alert.name) || 0) + 1);
    });
    data.devices.forEach((device) => {
      if (!grouped.has(device.name)) grouped.set(device.name, 0);
    });
    return Array.from(grouped.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((left, right) => right.value - left.value)
      .slice(0, 8);
  }
  const metric = module.metrics[0] || { name: '总量' };
  const channel = metric.channel || resolveChannel(metric.name, metric.unit);
  return data.regions
    .map((region) => {
      if (channel === 'online') {
        const devices = data.devices.filter(
          (device) => device.region === region.name,
        );
        const running = devices.filter(
          (device) => device.state === '运行',
        ).length;
        return {
          name: region.name,
          value: devices.length
            ? Math.round((running / devices.length) * 10000) / 100
            : 0,
        };
      }
      return { name: region.name, value: region.value };
    })
    .sort((left, right) => right.value - left.value);
}

function rankingEmission(ctx: ModulePatchContext): ModuleEmission {
  const { module, data, theme, mode } = ctx;
  const variant = module.variant || 'regionRank';
  const rows = buildRankRows(ctx);
  const unit =
    variant === 'deviceRank'
      ? '次'
      : metricUnit(module.metrics[0] || { name: '总量' }, data);
  const dimension =
    module.dimension || (variant === 'deviceRank' ? '对象' : '区域');
  const values = rows.map((row) => row.value);
  const padding = Math.max(Math.max(...values, 0) * 0.12, 1);
  const source = rows.map((row, index) => ({
    [dimension]:
      mode === 'sample' ? row.name : `${dimension}${pad2(index + 1)}`,
    [unit]: mode === 'sample' ? row.value : null,
  }));
  const option = {
    color: theme.palette,
    tooltip: { show: true, trigger: 'item' },
    // 右侧留白给条尾数值标签，左侧给类目名；不改这两个值标签会被裁掉
    grid: { left: 6, right: 52, top: 8, bottom: 2, containLabel: true },
    xAxis: valueAxis(
      theme,
      mode === 'sample'
        ? {
            max: Math.ceil(Math.max(...values, 0) + padding),
            splitLine: { show: false },
          }
        : { splitLine: { show: false } },
    ),
    yAxis: {
      ...categoryAxis(theme, false),
      type: 'category',
      axisLabel: {
        color: theme.axis.labelColor,
        fontSize: theme.axis.labelFontSize,
      },
      inverse: true,
    },
    dataset: { dimensions: [dimension, unit], source },
    series: [
      {
        type: 'bar',
        barWidth: theme.chart.barWidth,
        showBackground: true,
        backgroundStyle: { color: 'rgba(255, 255, 255, 0.04)' },
        label: {
          show: mode === 'sample',
          position: 'right',
          color: theme.legend.textColor,
          fontSize: theme.axis.labelFontSize,
        },
        itemStyle: { borderRadius: theme.chart.barRadius },
      },
    ],
  };
  return {
    keySuffix: 'chart',
    componentType: 'BarCrossrange',
    name: module.title,
    rect: ctx.body,
    pending: option,
    sample: option,
  };
}

// ---------------------------------------------------------------------------
// 占比（环形）
// ---------------------------------------------------------------------------

function buildShareRows(ctx: ModulePatchContext): RankRow[] {
  const { module, data } = ctx;
  const variant = module.variant || 'byRegion';
  if (variant === 'byState') {
    return (['运行', '待机', '关注'] as const).map((state) => ({
      name: state,
      value: data.devices.filter((item) => item.state === state).length,
    }));
  }
  if (variant === 'byLevel') {
    const levels = ['高', '中', '低'] as const;
    return levels
      .map((level) => ({
        name: `${level}等级`,
        value: data.alerts.filter((item) => item.level === level).length,
      }))
      .filter((item) => item.value > 0);
  }
  return data.regions.map((region) => ({
    name: region.name,
    value: region.value,
  }));
}

function shareEmission(ctx: ModulePatchContext): ModuleEmission {
  const { module, theme, mode } = ctx;
  const rows = buildShareRows(ctx);
  const metricName = '数值';
  const total = rows.reduce((acc, item) => acc + item.value, 0) || 1;
  const source = rows.map((row, index) => ({
    名称: mode === 'sample' ? row.name : `分组${index + 1}`,
    [metricName]: mode === 'sample' ? row.value : null,
  }));
  const option = {
    color: theme.palette,
    tooltip: { show: true, trigger: 'item' },
    legend: {
      ...legendOption(theme, true),
      show: mode === 'sample',
      orient: 'vertical',
      right: 4,
      top: 'middle',
      left: 'auto',
    },
    dataset: { dimensions: ['名称', metricName], source },
    series: [
      {
        type: 'pie',
        radius: ['42%', '64%'],
        center: ['32%', '52%'],
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { borderColor: 'rgba(0, 0, 0, 0.18)', borderWidth: 1 },
        emphasis: { scale: false },
      },
    ],
    // 中心显示合计：环形图的留白不浪费，且与其它模块的合计数一致
    graphic:
      mode === 'sample'
        ? [
            {
              type: 'text',
              left: '28%',
              top: '44%',
              style: {
                text: String(Math.round(total)),
                fill: theme.metric.valueColor,
                fontSize: theme.metric.valueFontSize * 0.7,
                fontWeight: 700,
                textAlign: 'center',
              },
            },
            {
              type: 'text',
              left: '28%',
              top: '58%',
              style: {
                text: module.metrics[0]?.name || '合计',
                fill: theme.metric.titleColor,
                fontSize: theme.metric.titleFontSize,
                textAlign: 'center',
              },
            },
          ]
        : [],
  };
  return {
    keySuffix: 'chart',
    componentType: 'PieCommon',
    name: module.title,
    rect: ctx.body,
    pending: option,
    sample: option,
  };
}

// ---------------------------------------------------------------------------
// 仪表盘
// ---------------------------------------------------------------------------

function gaugeEmissions(ctx: ModulePatchContext): ModuleEmission[] {
  const { module, data, theme, mode } = ctx;
  const variant = module.variant || 'rateGauge';
  const metric = module.metrics[0] || {
    name: variant === 'onlineGauge' ? '在线率' : '完成率',
    unit: '%',
  };
  const value = resolveMetricValue(
    metric.name,
    metric.unit,
    data,
    metric.channel ||
      (variant === 'onlineGauge'
        ? 'online'
        : resolveChannel(metric.name, metric.unit)),
  );
  const unit = '%';
  // 编辑态的空数据覆盖层不会自动出现，需同时隐藏读数并绘制待接入提示。
  const dataset = mode === 'sample' ? value : null;
  const option = {
    color: theme.palette,
    dataset,
    backgroundColor: 'transparent',
    unit,
    indicatorTextSize: theme.metric.valueFontSize * 0.8,
    graphic:
      mode === 'pending'
        ? [
            {
              type: 'text',
              left: 'center',
              top: 'middle',
              style: {
                text: '待接入数据',
                fill: theme.metric.titleColor,
                fontSize: theme.metric.titleFontSize,
              },
            },
          ]
        : [],
    series: [
      {
        type: 'gauge',
        data: [{ value: mode === 'sample' ? value : 0 }],
        min: 0,
        max: 100,
        splitNumber: 5,
        center: ['50%', '56%'],
        radius: '78%',
        axisLine: {
          lineStyle: { width: 10, color: [[1, 'rgba(255, 255, 255, 0.08)']] },
        },
        splitLine: {
          length: 8,
          lineStyle: { color: theme.axis.splitLineColor, width: 1 },
        },
        axisTick: { show: false },
        axisLabel: {
          show: mode === 'sample',
          color: theme.axis.labelColor,
          fontSize: theme.axis.labelFontSize,
        },
        pointer: {
          show: mode === 'sample',
          width: 4,
          itemStyle: { color: theme.metric.accentColor },
        },
        progress: {
          show: mode === 'sample',
          width: 10,
          itemStyle: { color: theme.metric.accentColor },
        },
        detail: { show: mode === 'sample', color: theme.metric.valueColor },
      },
    ],
  };
  // 仪表盘只占正文左侧，右侧放伴随指标；宽度按正文收敛，避免窄面板里表盘压住指标
  const dialW = Math.min(Math.floor(ctx.body.w * 0.46), 280);
  const emissions: ModuleEmission[] = [
    {
      keySuffix: 'chart',
      componentType: 'Dial',
      name: module.title,
      rect: { x: ctx.body.x, y: ctx.body.y - 4, w: dialW, h: ctx.body.h + 4 },
      pending: option,
      sample: option,
    },
  ];
  if (ctx.body.w - dialW < 120) return emissions;
  module.metrics.slice(0, 2).forEach((metric, metricIndex) => {
    const metricX = ctx.body.x + dialW + 12;
    const metricW = ctx.body.x + ctx.body.w - metricX;
    const metricH = Math.floor((ctx.body.h - 12) / 2);
    emissions.push(
      metricTile(
        ctx,
        metric,
        {
          x: metricX,
          y: ctx.body.y + metricIndex * (metricH + 12),
          w: metricW,
          h: metricH,
        },
        `metric:${metricIndex}`,
        metricIndex === 0,
      ),
    );
  });
  return emissions;
}

// ---------------------------------------------------------------------------
// 明细表
// ---------------------------------------------------------------------------

interface TableSpec {
  columns: Array<{
    key: string;
    title: string;
    width: number;
    align: 'left' | 'center' | 'right';
  }>;
  rows: Array<Record<string, unknown>>;
}

function deviceTableSpec(ctx: ModulePatchContext): TableSpec {
  const { data, mode, body, theme, spacing } = ctx;
  // 行数按可见高度截断：表格超出面板只会被裁掉半行，比"多给几行"更难看
  const visible = Math.max(
    3,
    Math.floor((body.h - spacing.headerH - 12) / (theme.table.rowHeight + 4)),
  );
  // 关注/待机优先 —— 明细表的价值在异常对象，不在前 N 个正常对象
  const ordered = [...data.devices].sort((left, right) => {
    const rank = { 关注: 0, 待机: 1, 运行: 2 } as Record<string, number>;
    return (rank[left.state] ?? 3) - (rank[right.state] ?? 3);
  });
  const rows = ordered.slice(0, visible).map((device, index) => ({
    名称: mode === 'sample' ? device.name : `#${pad2(index + 1)}`,
    区域: mode === 'sample' ? device.region : '--',
    状态: mode === 'sample' ? device.state : '--',
    累计值: mode === 'sample' ? device.value : '--',
  }));
  return {
    columns: [
      { key: '名称', title: '名称', width: 116, align: 'left' },
      { key: '区域', title: '所属区域', width: 110, align: 'left' },
      { key: '状态', title: '状态', width: 78, align: 'center' },
      {
        key: '累计值',
        title: `累计(${data.units.volume})`,
        width: 116,
        align: 'right',
      },
    ],
    rows,
  };
}

function alertTableSpec(ctx: ModulePatchContext): TableSpec {
  const { data, mode, body, theme, spacing } = ctx;
  const visible = Math.max(
    3,
    Math.floor((body.h - spacing.headerH - 12) / (theme.table.rowHeight + 4)),
  );
  const rank: Record<string, number> = { 高: 0, 中: 1, 低: 2 };
  const ordered = [...data.alerts].sort(
    (left, right) => (rank[left.level] ?? 3) - (rank[right.level] ?? 3),
  );
  const rows = ordered.slice(0, visible).map((alert, index) => ({
    对象: mode === 'sample' ? alert.name : `#${pad2(index + 1)}`,
    区域: mode === 'sample' ? alert.region : '--',
    等级: mode === 'sample' ? alert.level : '--',
    数值: mode === 'sample' ? alert.value : '--',
    时间: mode === 'sample' ? alert.time : '--',
  }));
  return {
    columns: [
      { key: '对象', title: '对象', width: 110, align: 'left' },
      { key: '区域', title: '区域', width: 96, align: 'left' },
      { key: '等级', title: '等级', width: 68, align: 'center' },
      { key: '数值', title: '数值', width: 72, align: 'right' },
      { key: '时间', title: '时间', width: 76, align: 'right' },
    ],
    rows,
  };
}

function tableEmission(ctx: ModulePatchContext): ModuleEmission {
  const { module, theme, mode } = ctx;
  const spec =
    (module.variant || 'deviceTable') === 'alertTable'
      ? alertTableSpec(ctx)
      : deviceTableSpec(ctx);
  const option = {
    title: '',
    titleHeight: 0,
    showTitleIcon: false,
    dataset: spec.rows,
    columns: spec.columns,
    statusRules:
      mode === 'sample'
        ? Object.entries(theme.table.statusColors).map(
            ([matchValue, color]) => ({
              field: '状态',
              matchValue,
              color,
            }),
          )
        : [],
    rowHeight: theme.table.rowHeight,
    rowGap: 4,
    headerFontSize: theme.table.headerFontSize,
    headerColor: theme.table.headerColor,
    rowFontSize: theme.table.rowFontSize,
    rowTextColor: theme.table.rowTextColor,
    rowOddBackground: theme.table.rowOddBackground,
    rowEvenBackground: theme.table.rowEvenBackground,
    bodyPaddingX: 8,
    bodyPaddingTop: 6,
  };
  return {
    keySuffix: 'table',
    componentType: 'ScreenDataTable',
    name: module.title,
    rect: ctx.body,
    pending: option,
    sample: option,
  };
}

// ---------------------------------------------------------------------------
// 指标（数字卡）
// ---------------------------------------------------------------------------

function metricTile(
  ctx: ModulePatchContext,
  metric: SemanticMetricLike,
  rect: Rect,
  keySuffix: string,
  accent: boolean,
): ModuleEmission {
  const { data, theme, mode, spacing } = ctx;
  const unit = metricUnit(metric, data);
  const value = resolveMetricValue(
    metric.name,
    metric.unit,
    data,
    metric.channel,
  );
  const displayValue = Number.isInteger(value)
    ? String(value)
    : value.toFixed(1);
  // 窄卡里大字号会溢出：按卡宽收敛一次，比让文字被裁掉好
  const valueFontSize =
    rect.w < 190
      ? Math.max(20, theme.metric.valueFontSize - 8)
      : theme.metric.valueFontSize;
  const base = {
    dataset: [],
    title: metric.name,
    unit,
    titleColor: theme.metric.titleColor,
    valueColor: accent ? theme.metric.accentColor : theme.metric.valueColor,
    unitColor: theme.metric.unitColor,
    titleFontSize: theme.metric.titleFontSize,
    valueFontSize,
    unitFontSize: theme.metric.unitFontSize,
    paddingX: spacing.inset > 12 ? 12 : 8,
  };
  return {
    keySuffix,
    componentType: 'ScreenMetricValue',
    name: metric.name,
    rect,
    // 与其它模块同一条约定：**按当前模式构造的 option 放在 `pending` 字段**，
    // 由 emitModuleContent 的二次构造产出 `sample`。这里若自己塞一个
    // `sample: value`，sample 模式那一遍会以 '--' 覆盖回去（已踩过：
    // 表现为"切到示例数据后指标卡还是 --"）。
    pending: {
      ...base, value: mode === 'sample' ? displayValue : '--',
      ...(ctx.module.variant === 'filteredKpi' ? {
        dataMode: mode,
        dataset: mode === 'sample' ? { source: insightDailyRows(ctx) } : null,
        filterScope: 'dashboard-entities', filterFields: insightFilterFields,
        filterAggregate: /设备总数/.test(metric.name) ? 'distinct' : metric.channel === 'online' ? 'onlineRate' : 'sum',
        filterMeasureField: /设备总数/.test(metric.name) ? 'entity' : 'value',
        filterRunningStates: ['运行'],
        filterKnownStates: ['运行', '待机', '关注'],
      } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

/**
 * 内容型模块 -> 组件产出。
 *
 * 返回数组而不是单个组件，因为 `gauge` 会同时产出仪表盘与两个伴随指标。
 * 布局（面板矩形、跨列、权重）由编译器负责，这里只负责"面板正文里画什么"。
 *
 * **两种数据模式各构造一遍**：待接入与示例的差别不只是"数值换掉"——
 * 待接入要全 null（趋势线不出现）、表格要占位行、仪表盘要 `dataset:null`。
 * 只构造一次再把同一份 option 塞进两个字段，示例模式会拿到一堆 null，
 * 表现为"切到示例数据后图还是空的"。
 */
export function emitModuleContent(ctx: ModulePatchContext): ModuleEmission[] {
  const pendingList = rawEmissions({ ...ctx, mode: 'pending' });
  const sampleList = rawEmissions({ ...ctx, mode: 'sample' });
  // 嵌套筛选也采用页面的周期和主题，避免只改顶层后出现浅色页面里的深色控件。
  const reportingOption = (type: string, option: Record<string, unknown>) => {
    const styled = ['InputsDate', 'InputsSelect', 'InputsButton'].includes(type)
      ? {
          ...option,
          ...insightPresentation(ctx.theme, ctx.spacing),
          textColor:
            type === 'InputsButton'
              ? ctx.theme.actionTextColor
              : ctx.theme.axis.labelColor,
          bgColor:
            type === 'InputsButton'
              ? ctx.theme.palette[0]
              : ctx.theme.surfaceColor,
          borderColor: ctx.theme.axis.lineColor,
          fontSize: 14,
        }
      : option;
    return type === 'InputsDate' && ctx.period.explicit
      ? {
          ...styled,
          rangeMode: 'calendar',
          rangePreset: 'custom',
          timeZone: ctx.period.timeZone || 'Asia/Shanghai',
          dataset: [Date.parse(ctx.period.start), Date.parse(ctx.period.end)],
        }
      : styled;
  };
  const withSample = (
    pending: ModuleEmission[],
    sample: ModuleEmission[],
  ): ModuleEmission[] =>
    pending.map((emission, index) => ({
      ...emission,
      pending: reportingOption(emission.componentType, emission.pending),
      sample: reportingOption(
        emission.componentType,
        sample[index]?.pending ?? emission.pending,
      ),
      ...(emission.children
        ? {
            children: withSample(
              emission.children,
              sample[index]?.children || [],
            ),
          }
        : {}),
    }));
  return withSample(pendingList, sampleList);
}

function rawEmissions(ctx: ModulePatchContext): ModuleEmission[] {
  const engineering = engineeringEmission(ctx);
  if (engineering) return engineering;
  const building = buildingEmission(ctx);
  if (building) return building;
  const specialist = specialistEmission(ctx);
  if (specialist) return specialist;
  const emergency = emergencyEmission(ctx);
  if (emergency) return emergency;
  const spatial = spatialEmission(ctx);
  if (spatial) return spatial;
  const business = businessEmission(ctx);
  if (business) return business;
  const operations=operationsEmission(ctx);
  if(operations) return operations;
  const scrolling = scrollingEmission(ctx);
  if (scrolling) return scrolling;
  const monitoring = monitoringEmission(ctx);
  if (monitoring) return monitoring;
  const analysis = analysisEmission(ctx);
  if (analysis) return analysis;
  switch (ctx.module.kind) {
    case 'trend':
      return [trendEmission(ctx)];
    case 'trendDual':
      return [trendDualEmission(ctx)];
    case 'compare':
      return [compareEmission(ctx)];
    case 'ranking':
      return [rankingEmission(ctx)];
    case 'share':
      return [shareEmission(ctx)];
    case 'gauge':
      return gaugeEmissions(ctx);
    case 'table':
      return [tableEmission(ctx)];
    case 'metricRow':
      return metricRowEmissions(ctx);
    default:
      return insightEmission(ctx);
  }
}

/** 指标组：数字孪生侧栏走两列网格，通栏走一行 */
function metricRowEmissions(ctx: ModulePatchContext): ModuleEmission[] {
  const metrics = ctx.module.metrics.slice(0, 6);
  if (!metrics.length) return [];
  const { body } = ctx;
  if (ctx.layout === 'digital-twin') {
    const cols = 2;
    const rows = Math.ceil(metrics.length / cols);
    const gap = 10;
    const itemW = Math.floor((body.w - gap * (cols - 1)) / cols);
    const itemH = Math.floor((body.h - gap * (rows - 1)) / rows);
    return metrics.map((metric, index) =>
      metricTile(
        ctx,
        metric,
        {
          x: body.x + (index % cols) * (itemW + gap),
          y: body.y + Math.floor(index / cols) * (itemH + gap),
          w: itemW,
          h: itemH,
        },
        `metric:${index}`,
        index === 0,
      ),
    );
  }
  const gap = 14;
  const itemW = Math.floor(
    (body.w - gap * (metrics.length - 1)) / metrics.length,
  );
  return metrics.map((metric, index) =>
    metricTile(
      ctx,
      metric,
      { x: body.x + index * (itemW + gap), y: body.y, w: itemW, h: body.h },
      `metric:${index}`,
      index === 0,
    ),
  );
}

/** 面板正文矩形（编译器与补丁层必须用同一个换算，否则正文会被表头压掉） */
export function bodyRectOf(panel: Rect, spacing: DashboardSpacing): Rect {
  return panelBodyRect(panel, spacing);
}
