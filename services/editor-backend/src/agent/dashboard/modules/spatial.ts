import { insightPresentation } from '../dashboard-theme';
import { buildSpatialBlockNodes, type ComponentBlockNode, type SpatialBlockKey } from '@w3d/contracts/schemas';
import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { insightDeviceRows } from './data';

export const spatialVariantMinimum: Record<string,{w:number;h:number}> = {
  inspectionPatrol:{w:900,h:740},vehicleTracking:{w:900,h:800},cameraMonitor:{w:900,h:880},vehicleNavigation:{w:360,h:500},patrolControl:{w:320,h:300},trackingControl:{w:320,h:220},cameraControl:{w:320,h:220},historyRecords:{w:360,h:260},cameraNavigation:{w:240,h:240},patrolTasks:{w:360,h:340},historyEvents:{w:360,h:320},historyReview:{w:384,h:420},
};

export function patrolRows(ctx:ModulePatchContext){
  return insightDeviceRows(ctx).slice(0,6).map((device,index)=>{
    const start=new Date(Date.parse(ctx.period.start)+index*3600000),end=new Date(start.getTime()+4*3600000);
    return {record:`sample-task-${index+1}`,entity:`sample-task-${index+1}`,name:`巡检任务 ${index+1}`,category:device.category,owner:device.name,routeName:`示例业务路线 ${index+1}`,status:['计划','进行中','已完成'][index%3],progress:[0,50,100][index%3],time:ctx.period.start,start:start.toISOString(),end:end.toISOString(),
      resources:[{id:`sample-patrol-team-${index%2}`,name:`示例巡检组 ${index%2+1}`}],dependsOn:index?[{task:`sample-task-${index}`,type:'SS',lagMinutes:60}]:[],actualStart:index%3?new Date(start.getTime()+900000).toISOString():null,actualEnd:index%3===2?new Date(end.getTime()+1800000).toISOString():null};
  });
}
export function vehicleRows(ctx:ModulePatchContext){
  return insightDeviceRows(ctx).slice(0,8).map((device,index)=>({record:`sample-vehicle-${index+1}`,entity:`sample-vehicle-${index+1}`,name:`运输车 ${index+1}`,category:device.category,status:device.status,time:ctx.period.end,speed:index%3===0?0:12+index,battery:100-index*7}));
}
export function vehicleFrames(ctx:ModulePatchContext){
  const rows=vehicleRows(ctx);
  return [0,1,2,3].map(index=>({at:new Date(Date.parse(ctx.period.start)+index*60000).toISOString(),entities:rows.map((row,i)=>({id:row.entity,name:row.name,type:'vehicle',position:{x:i*8+index*3,y:0,z:i%2*10+index*2},data:{status:row.status,speed:row.speed,battery:row.battery}}))}));
}
export function cameraRows(ctx:ModulePatchContext){
  return insightDeviceRows(ctx).slice(0,4).map((device,index)=>({record:`sample-camera-${index+1}`,entity:`sample-camera-${index+1}`,channel:`sample-channel-${index+1}`,name:`摄像头 ${index+1}`,category:device.category,status:null,time:ctx.period.end,vendor:'示例厂商',url:'',protocol:'file'}));
}

export function spatialEmission(ctx:ModulePatchContext):ModuleEmission[]|null{
  if(ctx.module.variant==='historyReview')return historyReviewEmission(ctx);
  const variant=ctx.module.variant||'',blocks:Record<string,SpatialBlockKey>={inspectionPatrol:'InspectionPatrolPanel',vehicleTracking:'VehicleTrackingPanel',cameraMonitor:'CameraMonitorPanel'};
  const block=blocks[variant],handled=['entityTree','sceneTime','videoWall'].includes(ctx.module.kind)||['vehicleNavigation','patrolControl','trackingControl','cameraControl','cameraNavigation','patrolTasks','historyRecords','historyEvents'].includes(variant);
  if(!block&&!handled)return null;
  const task=block==='InspectionPatrolPanel'||ctx.module.kind==='gantt'||['patrolTasks','patrolControl'].includes(variant),camera=block==='CameraMonitorPanel'||['videoWall'].includes(ctx.module.kind)||['cameraNavigation','cameraControl'].includes(variant);
  const scope=task?'dashboard-patrol':camera?'dashboard-cameras':'dashboard-vehicles';
  const rows=ctx.mode!=='sample'?null:task?patrolRows(ctx):camera?cameraRows(ctx):vehicleRows(ctx);
  const common={...insightPresentation(ctx.theme, ctx.spacing),dataMode:ctx.mode,dataDomain:task?'patrol-task':camera?'camera':'vehicle',interactionScope:scope,filterScope:scope,timeZone:ctx.period.timeZone || 'Asia/Shanghai'};
  const prototype=buildSpatialBlockNodes(block || (task?'InspectionPatrolPanel':camera?'CameraMonitorPanel':'VehicleTrackingPanel'),1080,880,ctx.mode,scope);
  function emit(node:ComponentBlockNode,rect=node.attr):ModuleEmission{
    let data=rows;
    if(node.componentType==='EventFeed'&&rows) data=rows.map((row,index)=>({...row,record:`${row.entity}:event`,message:task?`${row.name} · ${row.status}（示例）`:`${row.name} · 示例来源事件`,time:new Date(Date.parse(ctx.period.start)+index*60000).toISOString()})) as typeof rows;
    if(variant==='historyRecords'&&rows) data=vehicleFrames(ctx).flatMap(frame=>frame.entities.map(entity=>({record:`${entity.id}:${frame.at}`,entity:entity.id,name:entity.name,time:frame.at,status:entity.data.status,speed:entity.data.speed,x:entity.position.x,y:entity.position.y,z:entity.position.z}))) as unknown as typeof rows;
    const patch:Record<string,unknown>={...node.option,...common,dataset:node.componentType==='SceneToolbar'?null:node.componentType==='SceneTimeController'?ctx.mode==='sample'?{source:vehicleFrames(ctx)}:null:data?{source:data}:null};
    if(node.componentType==='VideoWall')patch.sampleMediaPreset=ctx.mode==='sample'?'earth':'none';
    if(!task&&!camera&&['EntityTree','EventFeed'].includes(node.componentType))patch.statusRules=[{value:'运行',label:'运行',tone:'normal'},{value:'待机',label:'待机',tone:'normal'},{value:'关注',label:'关注',tone:'warning'}];
    if(node.componentType==='SceneTimeController'){delete patch.dataDomain;patch.timeScope=`${scope}-time`;}
    if(variant==='historyEvents')Object.assign(patch,{timeScope:`${scope}-time`,timeFilter:'cursor'});
    if(variant==='historyRecords')Object.assign(patch,{analysisMode:'records',rowKey:'record',selectionMode:'entities',fields:{entity:'entity',time:'time'},timeScope:`${scope}-time`,timeFilter:'cursor',recordColumns:[{field:'name',title:'实体',visible:true},{field:'time',title:'观测时间',visible:true},{field:'status',title:'来源状态',visible:true}],filterFields:{entity:'entity',label:'name',time:'time'}});
    return {keySuffix:node.key,componentType:node.componentType,name:node.name,rect,pending:patch};
  }
  if(block)return[{keySuffix:'spatial',componentType:'Container',name:ctx.module.title,rect:ctx.body,pending:{},children:buildSpatialBlockNodes(block,ctx.body.w,ctx.body.h,ctx.mode,scope,ctx.module.presentation).map(node=>emit(node))}];
  if(variant==='vehicleNavigation'){
    const top=Math.floor((ctx.body.h-8)*0.52),tree=prototype.find(node=>node.componentType==='EntityTree')!,control=prototype.find(node=>node.componentType==='SceneToolbar')!;
    return[{keySuffix:'navigation',componentType:'Container',name:ctx.module.title,rect:ctx.body,pending:{},children:[emit(tree,{x:0,y:0,w:ctx.body.w,h:top}),emit(control,{x:0,y:top+8,w:ctx.body.w,h:ctx.body.h-top-8})]}];
  }
  const type=variant==='historyRecords'?'TablesBasic':variant==='historyEvents'?'EventFeed':variant.endsWith('Control')?'SceneToolbar':({entityTree:'EntityTree',gantt:'GanttChart',sceneTime:'SceneTimeController',videoWall:'VideoWall'} as Record<string,string>)[ctx.module.kind];
  let node=prototype.find(node=>node.componentType===type);
  if(!node&&type==='EventFeed')node=buildSpatialBlockNodes('InspectionPatrolPanel',1080,880,ctx.mode,scope).find(item=>item.componentType==='EventFeed');
  if(!node)return null;
  const result=emit({...node,name:ctx.module.title},ctx.body);
  result.pending={...result.pending,heading:ctx.module.title};
  return[result];
}

function historyReviewEmission(ctx:ModulePatchContext):ModuleEmission[]{
  const frames=ctx.mode==='sample'?vehicleFrames(ctx):[],scope='dashboard-vehicles',w=ctx.body.w-24,h=ctx.body.h-68;
  const common={...insightPresentation(ctx.theme,ctx.spacing),dataMode:ctx.mode,dataDomain:'vehicle',filterScope:scope,interactionScope:scope,timeScope:`${scope}-time`,timeFilter:'cursor',timeZone:ctx.period.timeZone||'Asia/Shanghai',rowKey:'record',selectionMode:'entities',unit:'',aggregate:'average',fields:{entity:'entity',time:'time',start:'start',end:'end',status:'status',value:'speed',category:'name',eventId:'record',message:'message'},filterFields:{entity:'entity',label:'name',time:'time',start:'start',end:'end',status:'status'},qualityFields:[]};
  const observations=frames.flatMap(frame=>frame.entities.map(entity=>({record:`${entity.id}:${frame.at}`,entity:entity.id,name:entity.name,time:frame.at,status:entity.data.status,speed:entity.data.speed,x:entity.position.x,y:entity.position.y,z:entity.position.z})));
  // 状态时段仅取相邻已知快照间的覆盖，不把最后一帧外推到报告周期末尾。
  const states=frames.slice(0,-1).flatMap((frame,index)=>frame.entities.map(entity=>({record:`${entity.id}:state:${frame.at}`,entity:entity.id,name:entity.name,time:frame.at,start:frame.at,end:frames[index+1].at,status:entity.data.status})));
  const tabs=[{key:'events',label:'历史事件'},{key:'states',label:'状态时段'},{key:'trend',label:'观测趋势'}];
  const data=(source:Record<string,unknown>[])=>ctx.mode==='sample'?{source}:null;
  const child=(key:string,componentType:string,option:Record<string,unknown>):ModuleEmission=>({keySuffix:key,componentType,name:tabs.find(tab=>tab.key===key)!.label,containerSlot:key,rect:{x:0,y:0,w,h},pending:{...common,heading:tabs.find(tab=>tab.key===key)!.label,...option}});
  return[{keySuffix:'history-review',componentType:'TabsContainer',name:ctx.module.title,rect:ctx.body,pending:{...insightPresentation(ctx.theme,ctx.spacing),heading:ctx.module.title,tabs,activeTab:ctx.module.presentation==='analysis'?'trend':ctx.module.presentation==='operations'?'states':'events'},children:[
    child('events','EventFeed',{dataset:data(observations.map(row=>({...row,message:`${row.name} · ${row.status}（示例观测）`}))),statusRules:[{value:'运行',label:'运行',tone:'normal'},{value:'待机',label:'待机',tone:'normal'},{value:'关注',label:'关注',tone:'warning'}]}),
    child('states','StateTimeline',{dataset:data(states),showLegend:true}),
    child('trend','LineCommon',{dataset:data(observations),comparisonMode:'period',unit:'km/h',showTarget:false,showYear:false,showPrevious:false,showZoom:true,showBrush:true})
  ]}];
}
