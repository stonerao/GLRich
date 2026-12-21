import type { DashboardRecipe,DashboardRecipeModule } from '../dashboard-recipes';

export function buildSpatialRecipes(dataset:DashboardRecipe['dataset']):Record<'transport-inspection'|'spatiotemporal-review'|'inspection-workbench'|'camera-monitoring',DashboardRecipe>{
  const header:DashboardRecipeModule[]=[{role:'infoBar',kind:'infoBar',title:'顶部信息栏',weight:0,priority:'supporting'},{role:'title',kind:'title',title:'主标题',weight:0,priority:'primary'}];
  const base={layout:'digital-twin',visualPreset:'industrial-blue',density:'dense',scenePolicy:'reuse-existing',sideRatio:0.26,dataset} as const;
  const navigation:DashboardRecipeModule={role:'vehicles',kind:'entityTree',title:'实体导航与临时跟随',variant:'vehicleNavigation',weight:1.6,priority:'primary'};
  const history:DashboardRecipeModule={role:'history',kind:'sceneTime',title:'可信历史快照',weight:0.8,priority:'primary'};
  return {
    'transport-inspection':{...base,archetype:'transport-inspection',label:'运输与场景巡检',dashboardTitle:'运输与场景巡检',description:'复用三维场景，车辆选择／临时跟随、巡检任务计划与已有路线播放、可信快照回看；业务派发和检测结果来自外部服务。',modules:[...header,navigation,{role:'tasks',kind:'gantt',title:'来源巡检任务',variant:'patrolTasks',weight:1,priority:'primary'},history,{role:'patrol',kind:'sceneToolbar',title:'场景巡检播放',variant:'patrolControl',weight:1,priority:'primary'}]},
    'spatiotemporal-review':{...base,archetype:'spatiotemporal-review',label:'时空历史复盘',dashboardTitle:'时空历史复盘',description:'可信完整历史帧驱动已有实体跟踪，事件、状态时段、观测趋势和记录按同一历史游标查看；样例不改变真实场景，离开历史恢复实时。',modules:[...header,navigation,{role:'review',kind:'eventFeed',title:'历史事件、状态与趋势',variant:'historyReview',weight:1,priority:'primary'},history,{role:'records',kind:'records',title:'截至游标的观测明细',variant:'historyRecords',weight:1,priority:'primary'}]},
    'inspection-workbench':{...base,layout:'standard',scenePolicy:'none',archetype:'inspection-workbench',label:'巡检任务工作台',dashboardTitle:'巡检任务工作台',description:'任务排程、来源事件和详情；可选绑定已有场景路线播放，不生成设备派发成功。',modules:[...header,{role:'filters',kind:'filterBar',title:'全局筛选',variant:'patrolFilter',weight:1,priority:'primary'},{role:'patrol',kind:'gantt',title:'巡检任务与场景播放',variant:'inspectionPatrol',weight:1,priority:'primary',span:4}]},
    'camera-monitoring':{...base,layout:'standard',scenePolicy:'none',archetype:'camera-monitoring',label:'摄像头与视频监控',dashboardTitle:'摄像头与视频监控',description:'摄像头导航、来源通道、点位定位与详情；待接入没有媒体请求，示例使用具名内置素材。',modules:[...header,{role:'cameras',kind:'videoWall',title:'摄像头与视频通道',variant:'cameraMonitor',weight:1,priority:'primary',span:4}]},
  };
}
