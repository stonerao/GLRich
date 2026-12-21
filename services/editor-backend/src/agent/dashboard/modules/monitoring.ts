import { insightPresentation } from '../dashboard-theme';
import { buildMonitoringBlockNodes, type ComponentBlockNode } from '@w3d/contracts/schemas';
import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { insightDeviceRows, insightFilterFields } from './data';

export const monitoringVariantMinimum: Record<string, { w:number; h:number }> = {
  entityDetail: {w:900,h:480}, alarmLocate:{w:900,h:640},scrollAlarmLocate:{w:900,h:640},
};

export function monitoringEventRows(ctx: ModulePatchContext) {
  const devices = insightDeviceRows(ctx);
  return ctx.data.alerts.map((alert,index) => {
    const device = devices.find(item => item.name === alert.name)!;
    const [hour,minute] = alert.time.split(':').map(Number);
    const start = Date.parse(ctx.period.start);
    const time = new Date(Math.min(Date.parse(ctx.period.end), start + (hour*60+minute)*60000)).toISOString();
    return {record:`sample-event-${index+1}`,entity:device.entity,name:device.name,category:device.category,
      status:alert.level,time,message:`${device.name} · ${alert.level}等级示例事件`,value:alert.value};
  });
}

export function monitoringEmission(ctx: ModulePatchContext): ModuleEmission[] | null {
  const variant = ctx.module.variant;
  const block = variant === 'entityDetail' ? 'EntityDetailPanel' : variant === 'alarmLocate' ? 'AlarmLocatePanel' : null;
  if (!block && !['eventFeed','sceneToolbar'].includes(ctx.module.kind)) return null;
  const eventRows = ctx.mode === 'sample' ? monitoringEventRows(ctx) : null;
  const deviceRows = ctx.mode === 'sample' ? insightDeviceRows(ctx).map(row => ({...row,record:row.entity})) : null;
  const common = {...insightPresentation(ctx.theme, ctx.spacing),
    dataMode:ctx.mode,interactionScope:'dashboard-entities',filterScope:'dashboard-entities',timeZone:ctx.period.timeZone || 'Asia/Shanghai'};
  const emit = (node:ComponentBlockNode, rect=node.attr):ModuleEmission => {
    const patch: Record<string, unknown> = node.componentType === 'TablesBasic' ? {
      dataset:deviceRows?{source:deviceRows}:null,filterFields:insightFilterFields,unit:ctx.data.units.volume,
      detailFields:[{field:'name',title:'实体',unit:'',visible:true},{field:'category',title:'区域',unit:'',visible:true},{field:'status',title:'设备状态',unit:'',visible:true},{field:'value',title:'周期量',unit:ctx.data.units.volume,visible:true},{field:'time',title:'记录时间',unit:'',visible:true}],
    } : node.componentType === 'EventFeed' ? {
      dataset:eventRows?{source:eventRows}:null,
      statusRules:[{value:'高',label:'高等级',tone:'danger'},{value:'中',label:'中等级',tone:'warning'},{value:'低',label:'低等级',tone:'normal'}],
    } : {};
    return {keySuffix:node.key,componentType:node.componentType,name:node.name,rect,pending:{...node.option,...common,...patch},
      ...(node.children?{children:node.children.map(child=>emit(child))}:{})};
  };
  if(block) return [{keySuffix:'monitoring',componentType:'Container',name:ctx.module.title,rect:ctx.body,pending:{},children:buildMonitoringBlockNodes(block,ctx.body.w,ctx.body.h,ctx.mode,'dashboard-entities',ctx.module.presentation).map(node=>emit(node))}];
  const type = ctx.module.kind==='eventFeed'?'EventFeed':'SceneToolbar';
  const prototype = buildMonitoringBlockNodes('AlarmLocatePanel',960,640,ctx.mode).find(node=>node.componentType===type)!;
  return [emit({...prototype,name:ctx.module.title},ctx.body)];
}
