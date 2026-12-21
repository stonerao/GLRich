import type { DashboardRecipe } from '../dashboard-recipes';

export function buildMonitoringRecipes(dataset: DashboardRecipe['dataset']): Record<'alarm-center'|'alarm-scroll',DashboardRecipe> {
  const alarm: DashboardRecipe = {
    archetype:'alarm-center',label:'告警事件中心',dashboardTitle:'告警事件中心',layout:'standard',visualPreset:'command-teal',density:'dense',scenePolicy:'none',dataset,
    description:'告警筛选、实体详情与已绑定场景定位；无映射或示例时明确待接入，不生成处置动作。',
    modules:[
      {role:'infoBar',kind:'infoBar',title:'顶部信息栏',weight:0,priority:'supporting'},
      {role:'title',kind:'title',title:'主标题',weight:0,priority:'primary'},
      {role:'filters',kind:'filterBar',title:'全局筛选',weight:1,priority:'primary'},
      {role:'alarms',kind:'eventFeed',title:'告警事件、详情与定位',variant:'alarmLocate',weight:1,priority:'primary',span:4},
    ],
  };
  return {'alarm-center':alarm,'alarm-scroll':{
    ...alarm,archetype:'alarm-scroll',label:'滚动告警监控',dashboardTitle:'滚动告警监控',
    description:'按稳定事件键暂停／逐行阅读的滚动告警列表，来源筛选、事件详情和已有场景定位；不生成处置动作。',
    modules:alarm.modules.map(module=>module.role==='alarms'?{...module,kind:'scrollRecords',title:'滚动告警、详情与定位',variant:'scrollAlarmLocate'}:module),
  }};
}
