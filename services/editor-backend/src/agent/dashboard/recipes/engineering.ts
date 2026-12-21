import type { DashboardRecipe, DashboardRecipeModule } from '../dashboard-recipes';

export function buildEngineeringRecipes(dataset: DashboardRecipe['dataset']): Record<'geofence-monitoring' | 'geofence-twin' | 'process-monitoring' | 'process-twin', DashboardRecipe> {
  const header: DashboardRecipeModule[] = [{ role: 'infoBar', kind: 'infoBar', title: '顶部信息栏', weight: 0, priority: 'supporting' }, { role: 'title', kind: 'title', title: '主标题', weight: 0, priority: 'primary' }];
  const common = { layout: 'standard', visualPreset: 'industrial-blue', density: 'balanced', scenePolicy: 'none', sideRatio: 0.32, dataset } as const;
  const geofence: DashboardRecipe = { ...common, archetype: 'geofence-monitoring', label: '电子围栏观测工作台', dashboardTitle: '电子围栏与观测事件', description: '读取已有围栏区域、规则、采样位置或业务事件，不生成区域坐标、设备控制或连续轨迹事实。', modules: [...header,
    { role: 'filters', kind: 'filterBar', title: '实体列表筛选', variant: 'geofenceFilter', weight: 0.5, priority: 'primary' },
    { role: 'fences', kind: 'geofence', title: '围栏与观测事件', weight: 1.8, priority: 'primary', span: 4 },
    { role: 'entities', kind: 'entityTree', title: '观测实体导航', variant: 'geofenceNavigation', weight: 1, priority: 'primary' },
    { role: 'records', kind: 'records', title: '最近来源位置', variant: 'geofenceRecords', weight: 1, priority: 'primary', span: 2 },
  ] };
  const process: DashboardRecipe = { ...common, archetype: 'process-monitoring', label: '工艺结构与状态工作台', dashboardTitle: '工艺结构与设备状态', description: '使用可信工程节点、端口、连接规则和遥测，显示源状态与规则影响；不生成连接或仿真事实。', modules: [...header,
    { role: 'filters', kind: 'filterBar', title: '实体列表筛选', variant: 'processFilter', weight: 0.5, priority: 'primary' },
    { role: 'process', kind: 'processDiagram', title: '工艺结构与设备状态', weight: 1.8, priority: 'primary', span: 4 },
    { role: 'entities', kind: 'entityTree', title: '工艺设备导航', variant: 'processNavigation', weight: 1, priority: 'primary' },
    { role: 'records', kind: 'records', title: '来源设备状态', variant: 'processRecords', weight: 1, priority: 'primary', span: 2 },
  ] };
  return {
    'geofence-monitoring': geofence,
    'process-monitoring': process,
    'geofence-twin': { ...geofence, archetype: 'geofence-twin', label: '围栏场景联动', dashboardTitle: '围栏观测数字孪生', layout: 'digital-twin', scenePolicy: 'reuse-existing' },
    'process-twin': { ...process, archetype: 'process-twin', label: '工艺场景联动', dashboardTitle: '工艺设备数字孪生', layout: 'digital-twin', scenePolicy: 'reuse-existing' },
  };
}
