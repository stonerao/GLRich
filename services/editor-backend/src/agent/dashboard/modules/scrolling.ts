import { insightPresentation } from '../dashboard-theme';
import { buildMonitoringBlockNodes, type ComponentBlockNode } from '@w3d/contracts/schemas';
import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { monitoringEventRows } from './monitoring';

export function scrollingEmission(ctx: ModulePatchContext): ModuleEmission[] | null {
  if (ctx.module.kind !== 'scrollRecords') return null;
  const rows = ctx.mode === 'sample' ? monitoringEventRows(ctx) : null;
  const common = { dataMode:ctx.mode,dataDomain:'scroll-event',interactionScope:'dashboard-entities',filterScope:'dashboard-entities',
    filterFields:{record:'record',entity:'entity',label:'name',category:'category',status:'status',time:'time'},
    timeScope:'dashboard-entities',timeFilter:'range',timeZone:ctx.period.timeZone || 'Asia/Shanghai' };
  const columns = ([
    ['record','事件编号',100],['entity','设备编号',90],['name','设备',130],['category','区域',100],
    ['status','等级',80],['time','时间',190],['message','事件内容',240],
  ] as Array<[string,string,number]>).map(([key,title,width])=>({key,title,width,align:'left',fontSize:ctx.theme.table.rowFontSize,textColor:ctx.theme.table.rowTextColor,ellipsis:true}));
  const rules = [{value:'高',label:'高等级',tone:'danger'},{value:'中',label:'中等级',tone:'warning'},{value:'低',label:'低等级',tone:'normal'}];
  const scroll = (rect:ModulePatchContext['body']):ModuleEmission => ({keySuffix:'events',componentType:'TableScrollBoardPro',name:ctx.module.title,rect,pending:{
    ...common,dataset:rows?.map(row=>columns.map(column=>row[column.key as keyof typeof row])) || [],columns,
    rowKeyField:'record',entityField:'entity',statusField:'status',statusRules:rules,selectionMode:'records',
    readingControls:true,headerShow:true,headerHeight:32,headerBgColor:ctx.theme.table.rowOddBackground,headerTextColor:ctx.theme.table.headerColor,
    headerFontSize:ctx.theme.table.headerFontSize,rowHeight:ctx.theme.table.rowHeight,rowTextColor:ctx.theme.table.rowTextColor,
    rowBgColor:ctx.theme.table.rowOddBackground,rowBgColorAlt:ctx.theme.table.rowEvenBackground,borderShow:false,
    autoScroll:true,pauseOnHover:true,visibleRows:6,showIndex:false,scrollSpeed:2,rowClick:{enabled:true,highlightColor:ctx.theme.table.rowOddBackground},
  }});
  if (ctx.module.variant !== 'scrollAlarmLocate') return [scroll(ctx.body)];
  const emit = (node:ComponentBlockNode):ModuleEmission => node.componentType==='EventFeed' ? scroll(node.attr) : ({
    keySuffix:node.key,componentType:node.componentType,name:node.name,rect:node.attr,
    pending:{...node.option,...(node.componentType==='TablesBasic'?{
      ...common,dataset:rows?{source:rows}:null,detailIdentity:'record',detailLabelField:'name',
      detailFields:[{field:'record',title:'事件编号',visible:true},{field:'name',title:'设备',visible:true},{field:'category',title:'区域',visible:true},
        {field:'status',title:'等级',visible:true},{field:'time',title:'事件时间',visible:true},{field:'message',title:'事件内容',visible:true}],
      fields:{entity:'entity',time:'time'},rowKey:'record',selectionMode:'records',
    }:{...insightPresentation(ctx.theme, ctx.spacing),dataMode:ctx.mode})},
    ...(node.children?{children:node.children.map(emit)}:{}),
  });
  return [{keySuffix:'scroll-monitoring',componentType:'Container',name:ctx.module.title,rect:ctx.body,pending:{},
    children:buildMonitoringBlockNodes('AlarmLocatePanel',ctx.body.w,ctx.body.h,ctx.mode,'dashboard-entities',ctx.module.presentation).map(emit)}];
}
