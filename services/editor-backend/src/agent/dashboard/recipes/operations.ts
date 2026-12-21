import type { DashboardRecipe,DashboardRecipeModule } from '../dashboard-recipes';

export function buildOperationsRecipes(dataset:DashboardRecipe['dataset']):Record<'production-operations'|'device-health'|'operations-overview',DashboardRecipe>{
  const header:DashboardRecipeModule[]=[{role:'infoBar',kind:'infoBar',title:'顶部信息栏',weight:0,priority:'supporting'},{role:'title',kind:'title',title:'主标题',weight:0,priority:'primary'},{role:'filters',kind:'filterBar',title:'全局筛选',weight:1,priority:'primary'}];
  const common={layout:'standard',visualPreset:'industrial-blue',density:'dense',scenePolicy:'none',dataset} as const;
  return {
    'production-operations':{...common,archetype:'production-operations',label:'生产设备运行',dashboardTitle:'生产设备运行监控',description:'状态矩阵选择设备，查看字段、外部评分、状态时段和趋势；不生成健康算法结果。',modules:[...header,{role:'production',kind:'statusMatrix',title:'生产状态与设备详情',variant:'productionStatus',weight:1,priority:'primary',span:4}]},
    'device-health':{...common,archetype:'device-health',label:'设备健康与运行',dashboardTitle:'设备健康与运行分析',description:'明确选中实体的状态、外部健康评分、时段和趋势；没有评分来源如实缺失。',modules:[...header,{role:'health',kind:'status',title:'设备健康与运行',variant:'deviceHealth',weight:1,priority:'primary',span:4}]},
    'operations-overview':{...common,archetype:'operations-overview',label:'运营数据驾驶舱',dashboardTitle:'运营数据驾驶舱',description:'明确容量、占用与利用率的最新资源快照；监测当前运行来源的请求／缺测／新鲜度，不以设备状态推算容量。',modules:[...header,{role:'resources',kind:'statusMatrix',title:'资源容量与利用',variant:'resourceUtilization',weight:1.5,priority:'primary',span:4},{role:'quality',kind:'records',title:'运行数据质量',variant:'dataQuality',weight:1,priority:'primary',span:4}]},
  };
}
