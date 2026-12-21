import type { DashboardRecipe, DashboardRecipeModule } from '../dashboard-recipes';

export function buildBusinessRecipes(dataset: DashboardRecipe['dataset']): Record<'energy-cost' | 'emergency-command', DashboardRecipe> {
  const header: DashboardRecipeModule[] = [{ role: 'infoBar', kind: 'infoBar', title: '顶部信息栏', weight: 0, priority: 'supporting' }, { role: 'title', kind: 'title', title: '主标题', weight: 0, priority: 'primary' }, { role: 'filters', kind: 'filterBar', title: '全局筛选', weight: 1, priority: 'primary' }];
  const base = { layout: 'standard', visualPreset: 'industrial-blue', density: 'dense', scenePolicy: 'none' } as const;
  return {
    'energy-cost': { ...base, archetype: 'energy-cost', label: '能耗与成本分析', dashboardTitle: '能耗与成本分析', description: '同一明细驱动能源分配、费用、加权单耗与目标偏差；示例电价显式为 0.8 元/kWh，真实费用由来源提供。',
      dataset: { ...dataset, devicePrefix: '计量单元', units: { volume: 'kWh', output: '件', intensity: 'kWh/件', rate: '%', device: '个' } },
      modules: [...header, { role: 'energy', kind: 'energyFlow', title: '能源分配与成本明细', variant: 'energyFlow', weight: 1, priority: 'primary', span: 4 }] },
    'emergency-command': { ...base, visualPreset: 'command-teal', archetype: 'emergency-command', label: '事件应急指挥', dashboardTitle: '事件应急指挥', description: '事件、实体详情与关联摄像头同页联动，切换页签时保留事件选择。进度和资源只读真实来源，处置写入需业务服务与权限。', dataset,
      modules: [...header, { role: 'command', kind: 'eventFeed', title: '事件与视频指挥', variant: 'emergencyWorkspace', weight: 1, priority: 'primary', span: 4 }] },
  };
}
