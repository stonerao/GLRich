import { insightPresentation } from '../dashboard-theme';
import { buildOperationsBlockNodes,type OperationsBusinessBlockKey } from '@w3d/contracts/schemas';
import type { ModuleEmission,ModulePatchContext } from '../dashboard-patches';
import { insightDailyRows,insightDeviceRows,insightFilterFields } from './data';

export const operationsVariantMinimum:Record<string,{w:number;h:number}>={deviceHealth:{w:900,h:640},productionStatus:{w:900,h:720},kpiOverview:{w:900,h:176},dataQuality:{w:420,h:280}};

export function operationsEmission(ctx:ModulePatchContext):ModuleEmission[]|null {
  const blocks:Record<string,OperationsBusinessBlockKey>={deviceHealth:'DeviceHealthPanel',productionStatus:'ProductionStatusPanel',kpiOverview:'KpiOverview',dataQuality:'DataQualityPanel'};
  const block=blocks[ctx.module.variant || ''];
  if(!block && ctx.module.kind!=='statusMatrix') return null;
  const devices=ctx.mode==='sample'?insightDeviceRows(ctx).map(row=>({...row,record:row.entity})):null;
  const daily=ctx.mode==='sample'?insightDailyRows(ctx):null;
  const statusRules=[{value:'运行',label:'运行',tone:'normal'},{value:'待机',label:'待机',tone:'normal'},{value:'关注',label:'关注',tone:'warning'}];
  const common={...insightPresentation(ctx.theme, ctx.spacing),dataMode:ctx.mode,timeZone:ctx.period.timeZone || 'Asia/Shanghai'};
  const nodes=buildOperationsBlockNodes(block || 'ProductionStatusPanel',ctx.body.w,ctx.body.h,ctx.mode,'dashboard-entities',ctx.module.presentation);
  const children=nodes.filter(node=>block || node.componentType==='StatusMatrix').map(node=>{
    const metric=node.componentType==='ScreenMetricValue',trend=node.componentType==='LineCommon';
    const rows=trend || metric?daily:devices;
    const quality=node.option.analysisMode==='quality';
    const patches:Record<string,unknown>={...node.option,...common,dataset:quality?null:rows?{source:rows}:null};
    if(metric)Object.assign(patches,{unit:node.key==='kpi-0'?ctx.data.units.volume:node.key==='kpi-1'?'个':'%',filterRunningStates:['运行'],filterKnownStates:['运行','待机','关注']});
    if(['StatusMatrix','StatusIndicator'].includes(node.componentType)) Object.assign(patches,{statusRules,filterFields:insightFilterFields});
    if(node.componentType==='StateTimeline') Object.assign(patches,{labels:{'运行':'运行','待机':'待机','关注':'关注'},filterFields:insightFilterFields});
    if(trend) patches.unit=ctx.data.units.volume;
    return {keySuffix:node.key,componentType:node.componentType,name:node.name,rect:node.attr,pending:patches};
  });
  if(!block) return children.map(child=>({...child,rect:ctx.body}));
  return [{keySuffix:'operations',componentType:'Container',name:ctx.module.title,rect:ctx.body,pending:{},children}];
}
