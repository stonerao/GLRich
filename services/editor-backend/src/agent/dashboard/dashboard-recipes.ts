import type { DashboardChannel, DashboardUnits } from './dashboard-data';
import { buildAnalysisRecipes } from './recipes/analysis';
import { buildMonitoringRecipes } from './recipes/monitoring';
import { buildOperationsRecipes } from './recipes/operations';
import { buildBusinessRecipes } from './recipes/business';
import { buildSpatialRecipes } from './recipes/spatial';
import { buildBuildingRecipes } from './recipes/buildings';
import { buildEngineeringRecipes } from './recipes/engineering';
import type {
  DashboardDensity,
  DashboardVisualPreset,
} from './dashboard-theme';
import type {
  DashboardLayoutMode,
  DashboardModuleKind,
} from './dashboard-capabilities';

/**
 * 业务配方库：把「组件清单」提升为「业务组合」。
 *
 * ## 为什么需要配方，而不是继续加通用提示词
 *
 * 之前的兜底与提示词只认模块类型（趋势/占比/表格…），于是任何需求都会
 * 收敛成同一套左右各半的骨架，而且**业务词汇也要模型现编**。配方解决的
 * 是"下限"：需求一旦命中某个业务域，就有一份经过排版验证的模块组合、
 * 一套业务词汇（分区名/对象名）、一个视觉主题和一个数据口径。
 *
 * ## 模型在这里的权限
 *
 * 模型可以：选配方（archetype）、改标题、增删模块、给出指标名。
 * 模型不可以：给坐标、给数值、发明组件类型、发明配色。
 * 判定顺序见 `resolveDashboardRecipe`：**代码说了算的只有布局与主题**，
 * 其余由模型的语义输出覆盖默认配方。
 *
 * ## 变体（variant）
 *
 * 同一个 `kind`（如 share 环形图）在不同业务里表达的语义完全不同：
 * 区域构成 / 对象状态构成 / 事件等级构成。变体决定数据从数据集的哪一片
 * 取值。**变体是配方的职责**：模型不给，模型给了也不采信。
 */

export type DashboardArchetype =
  | 'geofence-monitoring'
  | 'geofence-twin'
  | 'process-monitoring'
  | 'process-twin'
  | 'energy-twin'
  | 'equipment-monitoring'
  | 'regional-governance'
  | 'gis-command'
  | 'bi-analysis'
  | 'bi-specialist'
  | 'equipment-twin'
  | 'business-overview'
  | 'target-analysis'
  | 'quality-analysis'
  | 'quality-pareto'
  | 'alarm-center'
  | 'alarm-scroll'
  | 'production-operations'
  | 'device-health'
  | 'operations-overview'
  | 'energy-cost'
  | 'emergency-command'
  | 'transport-inspection'
  | 'spatiotemporal-review'
  | 'inspection-workbench'
  | 'camera-monitoring'
  | 'campus-twin'
  | 'building-management'
  | 'building-workbench'
  | 'generic';

export type DashboardModulePriority = 'primary' | 'secondary' | 'supporting';

export type DashboardModuleVariant =
  | 'scrollAlarmLocate'
  /** share：按区域构成 */
  | 'byRegion'
  /** share：按对象状态构成 */
  | 'byState'
  /** share：按事件等级构成 */
  | 'byLevel'
  /** ranking：区域排名 */
  | 'regionRank'
  /** ranking：对象排名（按告警/异常次数） */
  | 'deviceRank'
  /** compare：各区域的对象状态分布 */
  | 'regionState'
  /** compare：上报与办结对比 */
  | 'reportDone'
  /** table：对象运行明细 */
  | 'deviceTable'
  /** table：事件/告警清单 */
  | 'alertTable'
  /** gauge：综合率指标 */
  | 'rateGauge'
  /** gauge：在线率 */
  | 'onlineGauge'
  | 'filterStack'
  | 'filteredKpi'
  | 'periodTrend'
  | 'dimensionDrill'
  | 'targetDetail'
  | 'distributionPanel'
  | 'paretoAnalysis'
  | 'entityDetail'
  | 'alarmLocate'
  | 'deviceHealth'
  | 'productionStatus'
  | 'kpiOverview'
  | 'dataQuality'
  | 'energyFlow'
  | 'eventCommand'
  | 'emergencyWorkspace'
  | 'biSpecialist'
  | 'resourceUtilization'
  | 'inspectionPatrol' | 'vehicleTracking' | 'cameraMonitor' | 'vehicleNavigation' | 'patrolControl' | 'trackingControl' | 'cameraControl' | 'cameraNavigation' | 'patrolTasks' | 'historyRecords' | 'historyEvents' | 'historyReview' | 'patrolFilter'
  | 'campusEntities' | 'buildingEntities' | 'campusDetail' | 'buildingDetail'
  | 'geofenceNavigation' | 'geofenceRecords' | 'processNavigation' | 'processRecords'
  | 'geofenceFilter' | 'processFilter'
  | 'default';

export interface DashboardRecipeModule {
  /** 语义角色（稳定标识；质量报告与修复建议用它定位到具体模块，不用下标） */
  role: string;
  kind: DashboardModuleKind;
  title: string;
  /** 指标/系列名；只有趋势、双轴、仪表盘需要，其余模块按变体取数 */
  metrics?: Array<{ name: string; unit?: string; channel?: DashboardChannel }>;
  dimension?: string;
  variant?: DashboardModuleVariant;
  /** 同行/同列内的高度权重：非等高布局的唯一依据 */
  weight: number;
  priority: DashboardModulePriority;
  /** standard 网格跨列数，缺省 1 */
  span?: number;
  /** 面板右上角说明文字 */
  meta?: string;
}

export interface DashboardRecipe {
  archetype: DashboardArchetype;
  label: string;
  /** 拼标题用的名字（与业务对象组合成「电解厂能耗管理驾驶舱」） */
  dashboardTitle: string;
  description: string;
  layout: DashboardLayoutMode;
  visualPreset: DashboardVisualPreset;
  density: DashboardDensity;
  scenePolicy: 'reuse-existing' | 'none';
  /** digital-twin 侧栏宽度占比（两侧各占画布宽度） */
  sideRatio?: number;
  /** 业务词汇：只给**名称**，数值由数据层算 */
  dataset: {
    regionNames: string[];
    devicePrefix: string;
    deviceMix?: { running: number; standby: number; alert: number };
    units: DashboardUnits;
    volumeRange?: { min: number; max: number };
    outputPerDay?: { min: number; max: number };
    intensityScale?: number;
    rateRange?: { base: number; spread: number };
  };
  modules: DashboardRecipeModule[];
}

const ELECTROLYSIS_AREAS = [
  '一号车间',
  '二号车间',
  '动力站',
  '公辅系统',
  '办公区',
];
const PRODUCTION_LINES = ['一号产线', '二号产线', '三号产线', '四号产线'];
const DISTRICT_AREAS = [
  '东部片区',
  '西部片区',
  '南部片区',
  '北部片区',
  '中心城区',
];
const COMMAND_ZONES = ['北区', '东区', '南区', '西区', '中区'];

/**
 * 三维能耗管理：平台数字孪生的**质量基准样板**。
 *
 * 模块顺序即左右列的分配顺序（偶数位左、奇数位右），因此顺序本身是设计：
 * 左列放「总量 -> 构成 -> 效率」的自上而下叙事，右列放「对比 -> 排名 -> 明细」。
 * 权重经过 1920x1080 下的正文最小尺寸校验，不是随手给的相对数。
 */
const ENERGY_TWIN: DashboardRecipe = {
  archetype: 'energy-twin',
  label: '三维能耗管理',
  dashboardTitle: '能耗管理驾驶舱',
  description: '三维厂区铺底 + 能耗总量/构成/单耗/排名/效率/设备状态',
  layout: 'digital-twin',
  visualPreset: 'industrial-blue',
  density: 'balanced',
  scenePolicy: 'reuse-existing',
  sideRatio: 0.24,
  dataset: {
    regionNames: ELECTROLYSIS_AREAS,
    devicePrefix: '电解槽',
    deviceMix: { running: 0.8, standby: 0.14, alert: 0.06 },
    units: {
      volume: '万kWh',
      output: '吨',
      intensity: 'kWh/t',
      rate: '%',
      device: '台',
    },
    volumeRange: { min: 68, max: 132 },
    outputPerDay: { min: 420, max: 560 },
    intensityScale: 10000,
    rateRange: { base: 92, spread: 4 },
  },
  modules: [
    {
      role: 'title',
      kind: 'title',
      title: '主标题',
      metrics: [],
      weight: 0,
      priority: 'primary',
    },
    {
      role: 'infoBar',
      kind: 'infoBar',
      title: '底部信息栏',
      metrics: [],
      weight: 0,
      priority: 'supporting',
    },
    {
      role: 'kpi',
      kind: 'metricRow',
      title: '核心指标',
      weight: 1.0,
      priority: 'primary',
      metrics: [
        { name: '总能耗', unit: '万kWh', channel: 'volume' },
        { name: '单位能耗', unit: 'kWh/t', channel: 'intensity' },
        { name: '综合效率', unit: '%', channel: 'rate' },
        { name: '在线设备', unit: '台', channel: 'online' },
      ],
    },
    {
      role: 'trend',
      kind: 'trendDual',
      title: '产量与单位能耗',
      weight: 1.35,
      priority: 'primary',
      dimension: '日期',
      metrics: [
        { name: '产量', unit: '吨', channel: 'output' },
        { name: '单位能耗', unit: 'kWh/t', channel: 'intensity' },
      ],
    },
    {
      role: 'share',
      kind: 'share',
      title: '区域能耗构成',
      weight: 1.0,
      priority: 'secondary',
      variant: 'byRegion',
    },
    {
      role: 'ranking',
      kind: 'ranking',
      title: '车间能耗排名',
      weight: 1.15,
      priority: 'primary',
      variant: 'regionRank',
      metrics: [{ name: '能耗', unit: '万kWh', channel: 'volume' }],
    },
    {
      role: 'gauge',
      kind: 'gauge',
      title: '综合效率',
      weight: 0.95,
      priority: 'secondary',
      variant: 'rateGauge',
      metrics: [{ name: '综合效率', unit: '%', channel: 'rate' }],
    },
    {
      role: 'table',
      kind: 'table',
      title: '重点设备状态',
      weight: 1.3,
      priority: 'secondary',
      variant: 'deviceTable',
    },
  ],
};

/**
 * 二维设备监控：**故意不使用三维底座**。
 *
 * 这个配方的存在本身就是一条约束：`车间`/`工厂` 这类地点词只表示业务域，
 * 不表示需要三维铺底。高密度设备矩阵靠二维网格 + 跨列 + 弱卡片主题表达，
 * 强行套三维底座会把最需要看清的明细挤掉。
 */
const EQUIPMENT_MONITORING: DashboardRecipe = {
  archetype: 'equipment-monitoring',
  label: '二维设备监控',
  dashboardTitle: '设备监控大屏',
  description:
    '高密度设备状态监控（二维，无三维底座）：概览 + 在线率趋势 + 状态占比 + 明细 + 关注排名',
  layout: 'standard',
  visualPreset: 'command-teal',
  density: 'dense',
  scenePolicy: 'none',
  dataset: {
    regionNames: PRODUCTION_LINES,
    devicePrefix: '机组',
    deviceMix: { running: 0.7, standby: 0.22, alert: 0.08 },
    units: {
      volume: '万kWh',
      output: '吨',
      intensity: 'kWh/t',
      rate: '%',
      device: '台',
    },
    volumeRange: { min: 38, max: 72 },
    outputPerDay: { min: 900, max: 1200 },
    intensityScale: 10000,
    rateRange: { base: 84, spread: 8 },
  },
  modules: [
    {
      role: 'infoBar',
      kind: 'infoBar',
      title: '顶部信息栏',
      metrics: [],
      weight: 0,
      priority: 'supporting',
    },
    {
      role: 'title',
      kind: 'title',
      title: '主标题',
      metrics: [],
      weight: 0,
      priority: 'primary',
    },
    {
      role: 'kpi',
      kind: 'metricRow',
      title: '设备概览',
      weight: 1.0,
      priority: 'primary',
      metrics: [
        { name: '设备总数', unit: '台', channel: 'volume' },
        { name: '运行设备', unit: '台', channel: 'online' },
        { name: '在线率', unit: '%', channel: 'online' },
        { name: '设备综合效率', unit: '%', channel: 'rate' },
      ],
    },
    {
      role: 'trend',
      kind: 'trend',
      title: '在线率趋势',
      weight: 1.2,
      priority: 'primary',
      span: 2,
      dimension: '日期',
      metrics: [{ name: '在线率', unit: '%', channel: 'online' }],
    },
    {
      role: 'share',
      kind: 'share',
      title: '设备状态占比',
      weight: 1.0,
      priority: 'secondary',
      variant: 'byState',
    },
    {
      role: 'table',
      kind: 'table',
      title: '设备运行明细',
      weight: 1.4,
      priority: 'primary',
      span: 2,
      variant: 'deviceTable',
    },
    {
      role: 'ranking',
      kind: 'ranking',
      title: '关注设备排名',
      weight: 1.0,
      priority: 'supporting',
      variant: 'deviceRank',
      metrics: [{ name: '告警次数', unit: '次' }],
    },
    {
      role: 'compare',
      kind: 'compare',
      title: '各产线设备状态',
      weight: 1.1,
      priority: 'secondary',
      span: 3,
      variant: 'regionState',
      dimension: '产线',
    },
  ],
};

/** 三维区域治理：通用三维孪生的默认样板（无明确业务域时的三维兜底） */
const REGIONAL_GOVERNANCE: DashboardRecipe = {
  archetype: 'regional-governance',
  label: '三维区域治理',
  dashboardTitle: '区域治理驾驶舱',
  description: '三维区域铺底 + 事件总量/趋势/构成/片区排名/上报与办结/事件清单',
  layout: 'digital-twin',
  visualPreset: 'industrial-blue',
  density: 'balanced',
  scenePolicy: 'reuse-existing',
  sideRatio: 0.235,
  dataset: {
    regionNames: DISTRICT_AREAS,
    devicePrefix: '监测点',
    deviceMix: { running: 0.85, standby: 0.09, alert: 0.06 },
    units: {
      volume: '起',
      output: '起',
      intensity: '起/点',
      rate: '%',
      device: '个',
    },
    volumeRange: { min: 120, max: 460 },
    outputPerDay: { min: 8, max: 22 },
    intensityScale: 1,
    rateRange: { base: 82, spread: 10 },
  },
  modules: [
    {
      role: 'title',
      kind: 'title',
      title: '主标题',
      metrics: [],
      weight: 0,
      priority: 'primary',
    },
    {
      role: 'infoBar',
      kind: 'infoBar',
      title: '底部信息栏',
      metrics: [],
      weight: 0,
      priority: 'supporting',
    },
    {
      role: 'kpi',
      kind: 'metricRow',
      title: '治理概览',
      weight: 1.0,
      priority: 'primary',
      metrics: [
        { name: '事件总数', unit: '起', channel: 'volume' },
        { name: '办结率', unit: '%', channel: 'rate' },
        { name: '监测点位', unit: '个', channel: 'volume' },
        { name: '在线率', unit: '%', channel: 'online' },
      ],
    },
    {
      role: 'trend',
      kind: 'trend',
      title: '事件与办结趋势',
      weight: 1.3,
      priority: 'primary',
      dimension: '日期',
      metrics: [
        { name: '事件数', unit: '起', channel: 'volume' },
        { name: '办结数', unit: '起', channel: 'output' },
      ],
    },
    {
      role: 'share',
      kind: 'share',
      title: '事件区域构成',
      weight: 1.0,
      priority: 'secondary',
      variant: 'byRegion',
    },
    {
      role: 'ranking',
      kind: 'ranking',
      title: '片区事件排名',
      weight: 1.15,
      priority: 'primary',
      variant: 'regionRank',
      metrics: [{ name: '事件数', unit: '起', channel: 'volume' }],
    },
    {
      role: 'compare',
      kind: 'compare',
      title: '上报与办结对比',
      weight: 1.05,
      priority: 'secondary',
      variant: 'reportDone',
      dimension: '日期',
    },
    {
      role: 'table',
      kind: 'table',
      title: '重点事件清单',
      weight: 1.25,
      priority: 'secondary',
      variant: 'alertTable',
    },
  ],
};

/** 指挥态势：黑青绿弱卡片 + 高密度，事件清单占比最大 */
const GIS_COMMAND: DashboardRecipe = {
  archetype: 'gis-command',
  label: '指挥态势大屏',
  dashboardTitle: '指挥态势大屏',
  description:
    '三维底座 + 黑青绿指挥主题：关键指标/事件趋势/等级构成/实时清单/区域排名/处置对比',
  layout: 'digital-twin',
  visualPreset: 'command-teal',
  density: 'dense',
  scenePolicy: 'reuse-existing',
  sideRatio: 0.25,
  dataset: {
    regionNames: COMMAND_ZONES,
    devicePrefix: '卡口',
    deviceMix: { running: 0.88, standby: 0.07, alert: 0.05 },
    units: {
      volume: '起',
      output: '起',
      intensity: '起/点',
      rate: '%',
      device: '个',
    },
    volumeRange: { min: 80, max: 320 },
    outputPerDay: { min: 6, max: 18 },
    intensityScale: 1,
    rateRange: { base: 86, spread: 9 },
  },
  modules: [
    {
      role: 'title',
      kind: 'title',
      title: '主标题',
      metrics: [],
      weight: 0,
      priority: 'primary',
    },
    {
      role: 'infoBar',
      kind: 'infoBar',
      title: '底部信息栏',
      metrics: [],
      weight: 0,
      priority: 'supporting',
    },
    {
      role: 'kpi',
      kind: 'metricRow',
      title: '关键指标',
      weight: 1.0,
      priority: 'primary',
      metrics: [
        { name: '事件总数', unit: '起', channel: 'volume' },
        { name: '处置率', unit: '%', channel: 'rate' },
        { name: '卡口点位', unit: '个', channel: 'volume' },
        { name: '在线率', unit: '%', channel: 'online' },
      ],
    },
    {
      role: 'trend',
      kind: 'trend',
      title: '事件趋势',
      weight: 1.3,
      priority: 'primary',
      dimension: '日期',
      metrics: [{ name: '事件数', unit: '起', channel: 'volume' }],
    },
    {
      role: 'share',
      kind: 'share',
      title: '事件等级构成',
      weight: 1.0,
      priority: 'secondary',
      variant: 'byLevel',
    },
    {
      role: 'table',
      kind: 'table',
      title: '实时事件清单',
      weight: 1.25,
      priority: 'primary',
      variant: 'alertTable',
    },
    {
      role: 'ranking',
      kind: 'ranking',
      title: '区域事件排名',
      weight: 1.15,
      priority: 'secondary',
      variant: 'regionRank',
      metrics: [{ name: '事件数', unit: '起', channel: 'volume' }],
    },
    {
      role: 'compare',
      kind: 'compare',
      title: '处置对比',
      weight: 1.15,
      priority: 'supporting',
      variant: 'reportDone',
      dimension: '日期',
    },
  ],
};

/** 通用生产驾驶舱：无业务域线索时的二维兜底，保持既有骨架但走统一主题 */
const GENERIC: DashboardRecipe = {
  archetype: 'generic',
  label: '通用生产驾驶舱',
  dashboardTitle: '生产数据驾驶舱',
  description: '二维通用骨架：通栏指标 + 趋势 + 双轴对比 + 占比 + 排名 + 明细',
  layout: 'standard',
  visualPreset: 'industrial-blue',
  density: 'balanced',
  scenePolicy: 'none',
  dataset: {
    regionNames: ['一组', '二组', '三组', '四组'],
    devicePrefix: '设备',
    units: {
      volume: '吨',
      output: '吨',
      intensity: 'kWh/t',
      rate: '%',
      device: '台',
    },
    volumeRange: { min: 3200, max: 6800 },
    outputPerDay: { min: 1400, max: 1720 },
    intensityScale: 10000,
    rateRange: { base: 88, spread: 6 },
  },
  modules: [
    {
      role: 'infoBar',
      kind: 'infoBar',
      title: '顶部信息栏',
      metrics: [],
      weight: 0,
      priority: 'supporting',
    },
    {
      role: 'title',
      kind: 'title',
      title: '主标题',
      metrics: [],
      weight: 0,
      priority: 'primary',
    },
    {
      role: 'kpi',
      kind: 'metricRow',
      title: '当月核心指标',
      weight: 1.0,
      priority: 'primary',
      metrics: [
        { name: '累计总量', unit: '吨', channel: 'volume' },
        { name: '运行效率', unit: '%', channel: 'rate' },
        { name: '单位能耗', unit: 'kWh/t', channel: 'intensity' },
        { name: '运行设备', unit: '台', channel: 'online' },
      ],
    },
    {
      role: 'trend',
      kind: 'trend',
      title: '总量趋势',
      weight: 1.2,
      priority: 'primary',
      span: 2,
      dimension: '日期',
      metrics: [{ name: '总量', unit: '吨', channel: 'volume' }],
    },
    {
      role: 'share',
      kind: 'share',
      title: '区域构成',
      weight: 1.0,
      priority: 'secondary',
      variant: 'byRegion',
    },
    {
      role: 'compare',
      kind: 'compare',
      title: '实际与计划对比',
      weight: 1.1,
      priority: 'secondary',
      span: 1,
      variant: 'reportDone',
      dimension: '日期',
    },
    {
      role: 'ranking',
      kind: 'ranking',
      title: '区域排名',
      weight: 1.0,
      priority: 'secondary',
      variant: 'regionRank',
      metrics: [{ name: '总量', unit: '吨', channel: 'volume' }],
    },
    {
      role: 'table',
      kind: 'table',
      title: '运行明细',
      weight: 1.15,
      priority: 'supporting',
      span: 1,
      variant: 'deviceTable',
    },
  ],
};

const BI_ANALYSIS: DashboardRecipe = {
  archetype: 'bi-analysis', label: '多维 BI 分析', dashboardTitle: '多维 BI 分析',
  description: '区域与设备交叉聚合、目标比较、状态时段和当前实体状态；选择与钻取使用同一实体口径。',
  layout: 'standard', visualPreset: 'industrial-blue', density: 'dense', scenePolicy: 'none',
  dataset: GENERIC.dataset,
  modules: [
    { role: 'infoBar', kind: 'infoBar', title: '顶部信息栏', weight: 0, priority: 'supporting' },
    { role: 'title', kind: 'title', title: '主标题', weight: 0, priority: 'primary' },
    { role: 'filters', kind: 'filterBar', title: '全局筛选', weight: 1, priority: 'primary' },
    { role: 'kpi', kind: 'metricRow', title: '当月概况', weight: 1, priority: 'primary', variant: 'filteredKpi',
      metrics: [{ name: '累计总量', unit: '吨', channel: 'volume' }, { name: '设备总数', unit: '台' }] },
    { role: 'crossAnalysis', kind: 'pivot', title: '区域与设备交叉分析', weight: 1.2, priority: 'primary', span: 2 },
    { role: 'target', kind: 'bullet', title: '实际与目标对比', weight: 1, priority: 'primary' },
    { role: 'runtime', kind: 'stateTimeline', title: '设备状态时段', weight: 1.1, priority: 'primary', span: 2,
      meta: '需历史区间；示例为全期状态' },
    { role: 'selectedState', kind: 'status', title: '当前实体状态', weight: 1, priority: 'primary' },
  ],
};

const EQUIPMENT_TWIN: DashboardRecipe = {
  archetype: 'equipment-twin', label: '设备数字孪生', dashboardTitle: '设备数字孪生驾驶舱',
  description: '复用当前场景，图层与保存视角导航、设备状态和历史时段分布在两侧，中央保持净空。',
  layout: 'digital-twin', visualPreset: 'industrial-blue', density: 'dense',
  scenePolicy: 'reuse-existing', sideRatio: 0.24,
  dataset: EQUIPMENT_MONITORING.dataset,
  modules: [
    { role: 'infoBar', kind: 'infoBar', title: '顶部信息栏', weight: 0, priority: 'supporting' },
    { role: 'title', kind: 'title', title: '主标题', weight: 0, priority: 'primary' },
    { role: 'filters', kind: 'filterBar', title: '全局筛选', weight: 1, priority: 'primary', variant: 'filterStack' },
    { role: 'kpi', kind: 'metricRow', title: '设备概况', weight: 1, priority: 'primary', variant: 'filteredKpi',
      metrics: [{ name: '设备在线率', unit: '%', channel: 'online' }, { name: '设备总数', unit: '台' }] },
    { role: 'layers', kind: 'sceneLayers', title: '业务图层', weight: 1, priority: 'primary' },
    { role: 'views', kind: 'sceneViews', title: '保存视角', weight: 1, priority: 'primary' },
    { role: 'selectedState', kind: 'status', title: '当前实体状态', weight: 0.65, priority: 'primary' },
    { role: 'runtime', kind: 'stateTimeline', title: '设备状态时段', weight: 1.3, priority: 'primary',
      meta: '需历史区间；示例为全期状态' },
  ],
};

export const DASHBOARD_RECIPES: Record<DashboardArchetype, DashboardRecipe> = {
  ...buildAnalysisRecipes(GENERIC.dataset),
  ...buildMonitoringRecipes(GENERIC.dataset),
  ...buildOperationsRecipes(GENERIC.dataset),
  ...buildBusinessRecipes(GENERIC.dataset),
  ...buildSpatialRecipes(GENERIC.dataset),
  ...buildBuildingRecipes(GENERIC.dataset),
  ...buildEngineeringRecipes(GENERIC.dataset),
  'energy-twin': ENERGY_TWIN,
  'equipment-monitoring': EQUIPMENT_MONITORING,
  'regional-governance': REGIONAL_GOVERNANCE,
  'gis-command': GIS_COMMAND,
  'bi-analysis': BI_ANALYSIS,
  'equipment-twin': EQUIPMENT_TWIN,
  generic: GENERIC,
};

export const DASHBOARD_ARCHETYPES: readonly DashboardArchetype[] = [
  'geofence-monitoring',
  'geofence-twin',
  'process-monitoring',
  'process-twin',
  'energy-twin',
  'equipment-monitoring',
  'regional-governance',
  'gis-command',
  'bi-analysis',
  'bi-specialist',
  'equipment-twin',
  'business-overview',
  'target-analysis',
  'quality-analysis',
  'quality-pareto',
  'alarm-center',
  'alarm-scroll',
  'production-operations',
  'device-health',
  'operations-overview',
  'energy-cost',
  'emergency-command',
  'transport-inspection',
  'spatiotemporal-review',
  'inspection-workbench',
  'camera-monitoring',
  'campus-twin',
  'building-management',
  'building-workbench',
  'generic',
];

/** 显式要求三维（用户明确说了三维/孪生/BIM） */
const EXPLICIT_3D_PATTERN = /(数字孪生|三维|3d|w3d|bim|孪生)/i;
const EXPLICIT_2D_PATTERN =
  /(?:二维|2d)|(?:不要|不需要|不用|无需|不使用|不做|不加|禁用|去掉|移除)(?:任何|使用|采用|添加|的|\s)*(?:数字孪生|三维|3d|w3d|bim|孪生)/i;

export function requestsTwoDimensionalLayout(userInput: string): boolean {
  const text = userInput.replace(
    /(?:不要|不需要|不用|无需|不使用|不做)(?:的|\s)*(?:二维|2d)/gi,
    '',
  );
  return EXPLICIT_2D_PATTERN.test(text);
}
/** 只表示业务地点，**不**表示需要三维铺底 —— 这是之前误判的根因 */
const PLACE_WORD_PATTERN = /(厂区|园区|工厂|车间|矿区|电站|基地|片区)/;
/** 二维监控/明细诉求：高密度清单类页面 */
const MONITOR_2D_PATTERN =
  /(设备|机组|台账|明细|清单|列表|巡检|点检|状态表|报警|告警|工单|实时监控)/;
const GIS_PATTERN = /(gis|地理|地图|态势|指挥|调度|应急|作战|预案)/i;
const GOVERNANCE_PATTERN = /(治理|园区|片区|区域|城市|社区|街道|网格)/;
const ENERGY_PATTERN = /(能耗|能源|电力|用电|电耗|节能|用能|碳排|双碳)/;

/**
 * 配方判定：**代码说了算的只有布局与主题**。
 *
 * 优先级（顺序即规则，测试逐条守着）：
 * 1. 明确说了三维 -> 按业务域选三维配方。显式三维诉求不会被二维监控词推翻。
 * 2. 明确要求生产/经营/工艺 BI 或报表，且没说三维 -> 通用二维生产配方。
 *    辅助设备指标不改变整页业务类型。
 * 3. 没说三维但说了设备/明细/监控 -> 二维设备监控。
 *    「车间设备监控大屏」属于这一类：地点词只表示业务域。
 * 4. 说了三维或地点词 -> 按业务域选三维配方，无业务域线索时用区域治理兜底。
 * 5. 命令态势类（GIS/地图/指挥/调度）即使没提三维也走指挥大屏 ——
 *    这类需求在本平台没有二维等价物，且天然以空间画面为主。
 * 6. 都不命中 -> 通用二维骨架。
 *
 * 注意「能耗」等业务域**单独出现时不会**触发三维：能耗看板可以是纯二维的，
 * 只有明确要求三维/孪生（或出现地点词）时才升级为三维配方。
 */
export function resolveDashboardRecipe(userInput: string): DashboardRecipe {
  const text = String(userInput || '');
  const explicit3d = EXPLICIT_3D_PATTERN.test(text);
  const place = PLACE_WORD_PATTERN.test(text);
  const monitor = MONITOR_2D_PATTERN.test(text);
  const productionBI =
    /(?:生产|经营|工艺)[^，。；]{0,12}(?:BI|报表)|(?:BI|报表)[^，。；]{0,12}(?:生产|经营|工艺)/i.test(
      text,
    );
  const explicit2d = requestsTwoDimensionalLayout(text);
  if (/电子围栏|围栏(?:观测|监控|事件|规则|管理|工作台)/.test(text))
    return DASHBOARD_RECIPES[explicit3d && !explicit2d ? 'geofence-twin' : 'geofence-monitoring'];
  if (/工艺(?:流程|设备|结构|管线|拓扑|监控|图)|(?:设备|端口|管线)[^，。；]{0,8}流程图/.test(text))
    return DASHBOARD_RECIPES[explicit3d && !explicit2d ? 'process-twin' : 'process-monitoring'];
  if (/(楼宇|楼栋|楼层|建筑|bim)/i.test(text) && !ENERGY_PATTERN.test(text) && !GIS_PATTERN.test(text) &&
    (explicit3d || /(设备管理|楼层|平面|综合|运维|管理)/.test(text)))
    return DASHBOARD_RECIPES[explicit3d && !explicit2d ? 'building-management' : 'building-workbench'];
  if (explicit3d && !explicit2d && /(园区|厂区)/.test(text) && !ENERGY_PATTERN.test(text) && !GIS_PATTERN.test(text) &&
    !/(治理|网格|街道|社区)/.test(text) && (!/(设备|机组|产线)/.test(text) || /(综合|总览|运维|管理)/.test(text))) return DASHBOARD_RECIPES['campus-twin'];
  if (!explicit2d && /时空复盘|历史(?:轨迹|快照|事件)?复盘|轨迹回放/.test(text)) return DASHBOARD_RECIPES['spatiotemporal-review'];
  if (!explicit2d && /运输巡检|(?:车辆|人员|运输)[^，。；]{0,12}(?:轨迹|跟踪)|(?:场景|三维|孪生)[^，。；]{0,12}巡检/.test(text)) return DASHBOARD_RECIPES['transport-inspection'];
  if (!explicit3d || explicit2d) {
    const explicitBI = text.match(/专业\s*BI|多维(?:度)?\s*(?:BI|商业智能)/i)?.[0];
    if (explicitBI) return DASHBOARD_RECIPES[/专业/i.test(explicitBI) ? 'bi-specialist' : 'bi-analysis'];
    if (/帕累托|pareto|二八(?:分析|法则|贡献)/i.test(text)) return DASHBOARD_RECIPES['quality-pareto'];
    const inspectionAt = text.search(/(?:巡检|巡更)[^，。；]{0,12}(?:任务|计划|排程|工作台|甘特)/);
    const emergencyAt = text.search(/(?:应急|事件)[^，。；]{0,12}(?:指挥|处置|进度|资源)|应急响应/);
    if (inspectionAt >= 0 && (emergencyAt < 0 || inspectionAt < emergencyAt)) return DASHBOARD_RECIPES['inspection-workbench'];
    if (emergencyAt >= 0) return DASHBOARD_RECIPES['emergency-command'];
    if (/旭日|日历热力|平行坐标|区间带|队列|留存|指标分解|专业\s*BI/i.test(text)) return DASHBOARD_RECIPES['bi-specialist'];
    if (/甘特|(?:任务|资源|项目)[^，。；]{0,12}(?:计划|排程)/.test(text)) return DASHBOARD_RECIPES['bi-specialist'];
    if (/(?:摄像头|视频)[^，。；]{0,12}(?:监控|通道|点位)/.test(text)) return DASHBOARD_RECIPES['camera-monitoring'];
    if (/(?:能耗|能源|用电|电耗)[^，。；]{0,12}(?:成本|费用|流向|分配|单耗)|(?:能源|能耗)分析/.test(text)) return DASHBOARD_RECIPES['energy-cost'];
    if (/(?:资源|产能|空间|工位|车位)[^，。；]{0,12}(?:利用率|占用|容量)/.test(text)) return DASHBOARD_RECIPES['operations-overview'];
    const healthAt = text.search(/设备[^，。；]{0,12}(?:健康|评分|诊断)/);
    const productionAt = text.search(
      /(?:生产|产线|工位)[^，。；]{0,12}(?:状态|运行(?:监控|看板|大屏))|状态矩阵/,
    );
    // 主页面先于补充模块：生产监控中的外部评分不能把状态矩阵挤掉。
    if (productionAt >= 0 && (healthAt < 0 || productionAt < healthAt)) {
      return DASHBOARD_RECIPES['production-operations'];
    }
    if (healthAt >= 0) return DASHBOARD_RECIPES['device-health'];
    if(/(?:运营|数据质量|缺测|新鲜度)[^，。；]{0,12}(?:总览|监控|驾驶舱|看板|大屏|分析)/.test(text)) return DASHBOARD_RECIPES['operations-overview'];
    const scrollIntent=text.replace(/(?:不要|不用|无需|不需要|禁用|关闭|取消)(?:自动)?(?:滚动|轮播|逐行阅读)/g,'');
    if (/(?:告警|报警|事件)/.test(text) && /滚动|轮播|逐行阅读/.test(scrollIntent)) return DASHBOARD_RECIPES['alarm-scroll'];
    if (/(?:告警|报警|事件)[^，。；]{0,12}(?:中心|清单|详情|定位|筛选)/.test(text)) return DASHBOARD_RECIPES['alarm-center'];
    if (/(?:质量|质检|良率|不良|缺陷|分布|离群|箱线|直方)/.test(text)) return DASHBOARD_RECIPES['quality-analysis'];
    if (/(?:目标|计划)[^，。；]{0,12}(?:达成|完成|偏差|比较|分析)/.test(text)) return DASHBOARD_RECIPES['target-analysis'];
    if (/(?:经营|营业额|营收|销售额|收入)[^，。；]{0,12}(?:总览|看板|驾驶舱|大屏|BI|报表)|(?:同比|环比)[^，。；]{0,12}(?:经营|营业|营收|销售)/i.test(text)) return DASHBOARD_RECIPES['business-overview'];
  }
  if ((!explicit3d || explicit2d) && /多维|透视|交叉分析|(?:BI|商业智能)[^，。；]{0,12}分析|分析[^，。；]{0,12}BI/i.test(text)) {
    return BI_ANALYSIS;
  }
  if (explicit3d && !explicit2d && /设备|机组|产线/.test(text) && !ENERGY_PATTERN.test(text)) {
    return EQUIPMENT_TWIN;
  }
  if (!explicit3d && productionBI) return DASHBOARD_RECIPES.generic;

  if (requestsTwoDimensionalLayout(text)) {
    return monitor
      ? DASHBOARD_RECIPES['equipment-monitoring']
      : DASHBOARD_RECIPES.generic;
  }
  if (!explicit3d && monitor) return DASHBOARD_RECIPES['equipment-monitoring'];

  if (explicit3d || place) {
    if (ENERGY_PATTERN.test(text)) return DASHBOARD_RECIPES['energy-twin'];
    if (GIS_PATTERN.test(text)) return DASHBOARD_RECIPES['gis-command'];
    if (GOVERNANCE_PATTERN.test(text))
      return DASHBOARD_RECIPES['regional-governance'];
    return DASHBOARD_RECIPES['regional-governance'];
  }

  if (GIS_PATTERN.test(text)) return DASHBOARD_RECIPES['gis-command'];

  return DASHBOARD_RECIPES.generic;
}

/** 配方 -> 布局模式（planner 强制覆盖模型输出用） */
export function recipeLayout(userInput: string): DashboardLayoutMode {
  return resolveDashboardRecipe(userInput).layout;
}

/** 给模型看的配方摘要：只给可选值与用途，不给配色与坐标 */
export function buildRecipeCatalogPrompt(): string {
  return DASHBOARD_ARCHETYPES.map((key) => {
    const recipe = DASHBOARD_RECIPES[key];
    return `- archetype: ${key} | ${recipe.label} | 布局: ${recipe.layout} | ${recipe.description}`;
  }).join('\n');
}
