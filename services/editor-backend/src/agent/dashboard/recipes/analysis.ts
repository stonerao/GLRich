import type { DashboardRecipe, DashboardRecipeModule } from '../dashboard-recipes';

export function buildAnalysisRecipes(dataset: DashboardRecipe['dataset']) {
  const header: DashboardRecipeModule[] = [
    { role: 'infoBar', kind: 'infoBar', title: '顶部信息栏', weight: 0, priority: 'supporting' },
    { role: 'title', kind: 'title', title: '主标题', weight: 0, priority: 'primary' },
    { role: 'filters', kind: 'filterBar', title: '全局筛选', weight: 1, priority: 'primary' },
  ];
  const base = { layout: 'standard', visualPreset: 'industrial-blue', density: 'dense', scenePolicy: 'none' } as const;
  const business: DashboardRecipe = {
    ...base, archetype: 'business-overview', label: '经营总览', dashboardTitle: '经营数据总览',
    description: '营业额与目标、同比环比、同期趋势和记录明细，共用筛选与明确基期。',
    dataset: { ...dataset, regionNames: ['东部区域','南部区域','西部区域','北部区域'], devicePrefix: '经营单元',
      units: { volume: '万元', output: '单', intensity: '元/单', rate: '%', device: '个' } },
    modules: [...header,
      { role: 'comparison', kind: 'kpiCompare', title: '营业额与目标', weight: 1, priority: 'primary', span: 2 },
      { role: 'trend', kind: 'trend', title: '营业额同期趋势', weight: 1.1, priority: 'primary', variant: 'periodTrend', span: 2 },
      { role: 'details', kind: 'records', title: '经营记录明细', weight: 1, priority: 'primary', span: 2 },
    ],
  };
  const target: DashboardRecipe = {
    ...base, archetype: 'target-analysis', label: '目标达成分析', dashboardTitle: '目标达成分析', dataset,
    description: '明确目标与基期、按实体聚合的目标比较和原始记录，选择同一条记录联动。',
    modules: [...header, { role: 'achievement', kind: 'bullet', title: '目标达成与记录分析', variant: 'targetDetail', weight: 1, priority: 'primary', span: 4 }],
  };
  const quality: DashboardRecipe = {
    ...base, archetype: 'quality-analysis', label: '质量与异常分析', dashboardTitle: '质量分布分析',
    description: '分箱、区域箱线与离群样本原始明细；显式记录键使同一实体的不同观测不混淆。',
    dataset: { ...dataset, regionNames: ['一号产线','二号产线','三号产线','四号产线'], devicePrefix: '批次',
      units: { volume: '件', output: '件', intensity: '件/批', rate: '%', device: '批' } },
    modules: [...header, { role: 'distribution', kind: 'histogram', title: '样本分布与明细', variant: 'distributionPanel', weight: 1, priority: 'primary', span: 4 }],
  };
  const specialist: DashboardRecipe = { ...base, archetype:'bi-specialist',label:'专业 BI 分析',dashboardTitle:'专业 BI 分析工作台',dataset,description:'层级、日历、多指标、区间、队列和任务排程使用各自可信口径，按页签查看并联动原记录；未成熟窗口与真实零值分开，不推断因果或预测。',modules:[...header.filter(module=>module.kind!=='filterBar'),{role:'specialist',kind:'contribution',title:'专业分析与来源记录',variant:'biSpecialist',weight:1,priority:'primary',span:4}] };
  const pareto: DashboardRecipe = {
    ...quality, archetype: 'quality-pareto', label: '帕累托贡献分析', dashboardTitle: '类别贡献与来源记录',
    description: '按当前来源类别降序计算累计贡献，阈值类别与原记录联动；不把贡献排名解释为因果。',
    modules: [...header, { role: 'contribution', kind: 'trendDual', title: '类别贡献与累计占比', variant: 'paretoAnalysis', weight: 1, priority: 'primary', span: 4 }],
  };
  return { 'business-overview': business, 'target-analysis': target, 'quality-analysis': quality, 'quality-pareto': pareto, 'bi-specialist':specialist };
}
