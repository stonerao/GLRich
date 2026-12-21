import { insightPresentation } from '../dashboard-theme';
import { buildFilterBarNodes } from '@w3d/contracts/schemas';
import type { ModuleEmission, ModulePatchContext, Rect } from '../dashboard-patches';
import { insightDailyRows, insightDeviceRows, insightFilterFields } from './data';
import { reportingDayTicks } from '../dashboard-period';

export const specialistTypes = { sunburst:'Sunburst', calendar:'CalendarHeatmap', parallel:'ParallelCoordinates', rangeBand:'RangeBandChart', cohort:'CohortMatrix', contribution:'ContributionTree', gantt:'GanttChart' } as const;
export type SpecialistKind = keyof typeof specialistTypes;
const titles: Record<SpecialistKind,string> = {sunburst:'层级构成',calendar:'逐日观测',parallel:'多指标对比',rangeBand:'来源区间与实际值',cohort:'队列观察窗口',contribution:'指标逐级分解',gantt:'任务计划与排程'};

export function specialistRows(ctx: ModulePatchContext, kind: SpecialistKind): Record<string,unknown>[] {
  if (kind === 'parallel') return insightDeviceRows(ctx).map(row=>({...row,record:row.entity,target:Math.ceil(row.value*1.1),observations:ctx.data.daily.length}));
  if (kind === 'rangeBand') { const ticks=reportingDayTicks(ctx.period,ctx.data.daily.length);return ctx.data.daily.map((day,index)=>({record:`sample-total-${index}`,entity:'sample-total',name:'总量',category:'总量',time:new Date(ticks[index]).toISOString(),value:day.volume,lower:day.volume*.9,upper:day.volume*1.1})); }
  if (kind === 'gantt') { const ticks=reportingDayTicks(ctx.period,8);return insightDeviceRows(ctx).slice(0,6).map((row,index)=>{
    const start=ticks[index],end=ticks[index+2];
    return {record:`sample-plan-${index}`,entity:`sample-plan-${index}`,name:`来源任务 ${index+1}`,category:row.category,time:ctx.period.end,start:new Date(start).toISOString(),end:new Date(end).toISOString(),status:['计划','进行中','完成'][index%3],progress:[0,50,100][index%3],
      resources:[{id:`sample-resource-${index%2}`,name:`示例班组 ${index%2+1}`}],dependsOn:index?[{task:`sample-plan-${index-1}`,type:'SS',lagMinutes:(start-ticks[index-1])/60000}]:[],actualStart:index%3?new Date(start+3600000).toISOString():null,actualEnd:index%3===2?new Date(end+7200000).toISOString():null};
  }); }
  if (kind === 'cohort') {
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:ctx.period.timeZone || 'Asia/Shanghai',year:'numeric',month:'2-digit'}).formatToParts(new Date(ctx.period.start)),year=Number(parts.find(part=>part.type==='year')!.value),month=Number(parts.find(part=>part.type==='month')!.value),devices=insightDeviceRows(ctx);
    return Array.from({length:4},(_,age)=>Array.from({length:4},(_,period)=>ctx.data.regions.flatMap((region,regionIndex)=>{
      const members=devices.filter((row,index)=>index%4===age&&row.category===region.name);
      if(!members.length)return [];
      const cohort=new Date(Date.UTC(year,month-1-age,1)).toISOString().slice(0,7),observed=period<=age;
      return [{record:`sample-cohort-${age}-${period}-${regionIndex}`,entity:`sample-cohort-${age}-${regionIndex}`,name:`${cohort} · ${region.name}`,category:region.name,cohort,period,value:observed?members.filter((_,index)=>index%4>=period).length:null,denominator:members.length,windowState:observed?'observed':'pending',time:ctx.period.end}];
    }))).flat(2);
  }
  return insightDailyRows(ctx).map(({record,entity,name,category,time,value})=>({record,entity,name,category,time,value}));
}

export function specialistOption(ctx: ModulePatchContext, kind: SpecialistKind, scope=`dashboard-specialist-${kind}`): Record<string,unknown> {
  const option: Record<string,unknown>={heading:titles[kind],...insightPresentation(ctx.theme, ctx.spacing),dataMode:ctx.mode,dataset:ctx.mode==='sample'?{source:specialistRows(ctx,kind)}:null,
    filterScope:scope,interactionScope:scope,filterFields:{...insightFilterFields,record:'record'},timeScope:'',timeFilter:'none',timeZone:ctx.period.timeZone || 'Asia/Shanghai',rowKey:'record',selectionMode:'records',aggregate:'sum',unit:ctx.data.units.volume,
    fields:{entity:'entity',category:'category',column:'name',value:'value',time:'time',lower:'lower',upper:'upper',cohort:'cohort',period:'period',denominator:'denominator',start:'start',end:'end',status:'status'},dimensions:[],metrics:[],qualityFields:['record','time'],labels:{category:'区域',name:'实体',value:`周期总量 (${ctx.data.units.volume})`,target:`来源目标 (${ctx.data.units.volume})`,observations:'观测天数 (天)'}};
  if(kind==='sunburst'||kind==='contribution')option.dimensions=['category','name'];
  if(kind==='calendar')option.calendarYear=new Intl.DateTimeFormat('en-CA',{timeZone:ctx.period.timeZone || 'Asia/Shanghai',year:'numeric'}).format(new Date(ctx.period.start));
  if(kind==='parallel')option.metrics=['value','target','observations'];
  if(kind==='rangeBand')option.intervalMeaning='代码示例参考范围（非预测）';
  if(kind==='cohort')Object.assign(option,{unit:'%',cohortWindowField:'windowState',qualityFields:['cohort','period','denominator','windowState']});
  if(kind==='gantt')Object.assign(option,{unit:'',fields:{...(option.fields as object),category:'name'},qualityFields:['record','start','end','time'],ganttFields:{task:'record',label:'name',progress:'progress',resources:'resources',dependencies:'dependsOn',actualStart:'actualStart',actualEnd:'actualEnd'},ganttProgressUnit:'percent',ganttView:'tasks',ganttShowActual:true,ganttShowDependencies:true});
  return option;
}

export function specialistEmission(ctx: ModulePatchContext): ModuleEmission[] | null {
  if(ctx.module.variant!=='biSpecialist'){
    if(ctx.module.kind==='gantt'&&ctx.module.variant&&ctx.module.variant!=='default')return null;
    if(!Object.hasOwn(specialistTypes,ctx.module.kind))return null;
    const kind=ctx.module.kind as SpecialistKind;
    return [{keySuffix:'specialist',componentType:specialistTypes[kind],name:ctx.module.title,rect:ctx.body,pending:{...specialistOption(ctx,kind),heading:ctx.module.title}}];
  }
  const kinds:SpecialistKind[]=['sunburst','calendar','parallel','rangeBand','cohort','contribution','gantt'],w=ctx.body.w-24,h=ctx.body.h-68,gap=8,filterH=56,bodyY=filterH+gap,available=h-bodyY,presentation=ctx.module.presentation||'overview';
  const panes=kinds.map(kind=>{
    const scope=`dashboard-specialist-${kind}`,option=specialistOption(ctx,kind,scope),split=Math.floor((w-gap)*.62),wide=presentation!=='overview'&&split>=720&&w-split-gap>=360;
    const tableH=presentation==='operations'?300:presentation==='analysis'?240:260;
    let chart:Rect={x:0,y:bodyY,w,h:available-tableH-gap},table:Rect={x:0,y:h-tableH,w,h:tableH};
    if(wide){chart={x:presentation==='operations'?w-split:0,y:bodyY,w:split,h:available};table={x:presentation==='operations'?0:split+gap,y:bodyY,w:w-split-gap,h:available};}
    const columns=kind==='gantt'?[{field:'name',title:'任务'},{field:'status',title:'来源状态'},{field:'progress',title:'来源进度'},{field:'start',title:'计划开始'},{field:'end',title:'计划结束'},{field:'actualStart',title:'实际开始'},{field:'actualEnd',title:'实际结束'}]:kind==='cohort'?[{field:'cohort',title:'队列'},{field:'period',title:'观察期'},{field:'windowState',title:'窗口状态'},{field:'value',title:'来源对象数'},{field:'denominator',title:'同期分母'}]:kind==='rangeBand'?[{field:'time',title:'时间'},{field:'value',title:'实际值'},{field:'lower',title:'来源下限'},{field:'upper',title:'来源上限'}]:kind==='parallel'?[{field:'name',title:'实体'},{field:'value',title:'周期总量'},{field:'target',title:'来源目标'},{field:'observations',title:'观测天数'}]:[{field:'name',title:'实体'},{field:'category',title:'区域'},{field:'time',title:'观测时间'},{field:'value',title:'来源值'}];
    return {keySuffix:kind,componentType:'Container',name:titles[kind],containerSlot:kind,rect:{x:0,y:0,w,h},pending:{},children:[
      ...buildFilterBarNodes(w,filterH,ctx.mode,scope).map(node=>({keySuffix:node.key,componentType:node.componentType,name:node.name,rect:node.attr,pending:node.option})),
      {keySuffix:'chart',componentType:specialistTypes[kind],name:titles[kind],rect:chart,pending:option},
      {keySuffix:'records',componentType:'TablesBasic',name:`${titles[kind]}来源记录`,rect:table,pending:{...option,analysisMode:'records',intervalRows:kind==='gantt',recordColumns:columns.map(column=>({...column,visible:true})),heading:'来源记录明细'}}
    ]} satisfies ModuleEmission;
  });
  return [{keySuffix:'specialist-workspace',componentType:'TabsContainer',name:ctx.module.title,rect:ctx.body,pending:{heading:'专业 BI 分析',...insightPresentation(ctx.theme, ctx.spacing),tabs:kinds.map(key=>({key,label:titles[key]})),activeTab:ctx.module.presentation==='analysis'?'contribution':ctx.module.presentation==='operations'?'parallel':'sunburst'},children:panes}];
}
