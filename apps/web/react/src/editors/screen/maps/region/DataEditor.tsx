import { useState } from 'react';
import { analysisNumeric, readPath, record, writePath, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, NumericField, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { ChartSection, CommitInput, type EditOption } from '../../charts/Fields';
import { TableDataEditor } from '../../charts/DataEditor';

function CoordinateRows({ section, option, edit }: { section: 'point' | 'line'; option: DataRecord; edit: EditOption }) {
    const [page,setPage]=useState(0),dataset=record(option.dataset),rows=Array.isArray(dataset[section])?dataset[section] as unknown[]:[],current=Math.min(page,Math.max(0,Math.ceil(rows.length/20)-1));
    const fields: {label:string;path:(string|number)[]}[] = section==='point' ? [{label:'经度',path:['value',0]},{label:'纬度',path:['value',1]},{label:'数值',path:['value',2]}] : [{label:'起点经度',path:['coords',0,0]},{label:'起点纬度',path:['coords',0,1]},{label:'终点经度',path:['coords',1,0]},{label:'终点纬度',path:['coords',1,1]}];
    const mutate=(change:(rows:unknown[])=>void)=>edit(draft=>{const next=structuredClone(rows);change(next);draft.dataset={...record(draft.dataset),[section]:next};});
    return <ChartSection title={section==='point'?'散点坐标与数值':'飞线起终点'}><p className="muted">经纬度使用来源中的明确数值；空值保持null，0是有效坐标。每行其它样式和扩展字段保持。</p>
        {rows.slice(current*20,current*20+20).map((item,position)=>{const index=current*20+position,row=record(item);return <div className="screen-region-data-row" key={index}><strong>第{index+1}行</strong><FieldRow label="名称"><CommitInput label={section+' '+(index+1)+' 名称'} value={row.name} onCommit={name=>mutate(next=>{next[index]={...record(next[index]),name};})} /></FieldRow>
            {fields.map(field=><FieldRow key={field.label} label={field.label}><NumericField nullable aria-label={section+' '+(index+1)+' '+field.label} value={analysisNumeric(readPath(row,field.path))} onValueCommit={value=>mutate(next=>{const changed={...record(next[index])};writePath(changed,field.path,value);next[index]=changed;})} /></FieldRow>)}<Button variant="ghost" onClick={()=>mutate(next=>{next.splice(index,1);})}>删除第{index+1}行</Button></div>})}
        <div className="chart-data-actions"><Button disabled={current===0} onClick={()=>setPage(current-1)}>上一页</Button><span>{current+1}/{Math.max(1,Math.ceil(rows.length/20))}</span><Button disabled={(current+1)*20>=rows.length} onClick={()=>setPage(current+1)}>下一页</Button><Button onClick={()=>mutate(next=>{next.push(section==='point'?{name:'',value:[null,null,null]}:{coords:[[null,null],[null,null]]});})}>添加{section==='point'?'散点':'飞线'}</Button></div>
    </ChartSection>;
}
export function RegionMapDataEditor({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const dataset=record(option.dataset),map={dataset:{source:Array.isArray(dataset.map)?dataset.map:[],dimensions:['name','value'],sourceHeader:false}};
    return <Tabs defaultValue="map"><TabsList><TabsTrigger value="map">区域数值</TabsTrigger><TabsTrigger value="point">散点</TabsTrigger><TabsTrigger value="line">飞线</TabsTrigger></TabsList>
        <TabsContent value="map"><TableDataEditor option={map} cellTypes={{name:'identity',value:'number'}} showJsonEditor={false} edit={update=>{const next=structuredClone(map);update(next);edit(draft=>{draft.dataset={...record(draft.dataset),map:next.dataset.source};});}} /></TabsContent>
        <TabsContent value="point"><CoordinateRows section="point" option={option} edit={edit}/></TabsContent><TabsContent value="line"><CoordinateRows section="line" option={option} edit={edit}/></TabsContent>
    </Tabs>;
}
