import { useEffect, useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { PaletteEditor } from '../../charts/SeriesEditor';
import { TableDataEditor } from '../../charts/DataEditor';
import { color, number, select, toggle, type ChartField } from '../../charts/schema';
import { regionCatalog } from './catalog';
import type { RegionLocation } from './model';

const groups: { title: string; fields: ChartField[] }[] = [
    { title: '地图区域', fields: [toggle('mapRegion.showHainanIsLands','显示南海群岛'),toggle('mapRegion.enter','点击进入下级',false),color('mapRegion.backColor','返回文字颜色','#ffffff'),number('mapRegion.backSize','返回文字大小',20,0)] },
    { title: '区域外观', fields: [color('series.1.itemStyle.areaColor.colorStops.0.color','区域中心颜色','#93ebf800'),color('series.1.itemStyle.areaColor.colorStops.1.color','区域边缘颜色','#93ebf820'),color('series.1.itemStyle.shadowColor','区域阴影颜色','#80D9F842'),number('series.1.itemStyle.shadowBlur','区域阴影模糊',10,0),number('series.1.itemStyle.shadowOffsetX','区域阴影水平偏移',-2),number('series.1.itemStyle.shadowOffsetY','区域阴影垂直偏移',2),color('series.1.itemStyle.borderColor','区域边框颜色','#93EBF8'),number('series.1.itemStyle.borderWidth','区域边框宽度',1,0),toggle('series.1.label.show','显示区域名称',false),color('series.1.label.color','区域名称颜色','#FFFFFF'),number('series.1.label.fontSize','区域名称字号',12,0)] },
    { title: '区域悬停', fields: [toggle('series.1.emphasis.disabled','禁用悬停聚焦',false),color('series.1.emphasis.itemStyle.areaColor','悬停区域颜色','#389BB7'),color('series.1.emphasis.itemStyle.shadowColor','悬停区域阴影','#389BB7'),number('series.1.emphasis.itemStyle.borderWidth','悬停边框宽度',1,0),color('series.1.emphasis.label.color','悬停文字颜色','#FFFFFF'),number('series.1.emphasis.label.fontSize','悬停文字字号',12,0),toggle('series.1.tooltip.show','显示区域提示'),color('series.1.tooltip.backgroundColor','区域提示背景','#00000060'),color('series.1.tooltip.textStyle.color','区域提示文字颜色','#FFFFFF'),number('series.1.tooltip.textStyle.fontSize','区域提示字号',12,0)] },
    { title: '散点与涟漪', fields: [number('series.0.symbolSize','散点大小',4,0),color('series.0.itemStyle.color','散点颜色','#FFFFFF'),toggle('series.0.label.show','显示散点名称'),number('series.0.label.fontSize','散点名称字号',11,0),color('series.0.label.color','散点名称颜色','#FFFFFF'),number('series.0.rippleEffect.scale','涟漪大小',6,0),color('series.0.rippleEffect.color','涟漪颜色','#FFFFFF'),select('series.0.rippleEffect.brushType','涟漪绘制方式',[['fill','实心'],['stroke','空心']],'fill')] },
    { title: '飞线', fields: [toggle('series.2.effect.show','显示飞线箭头'),number('series.2.effect.period','飞线周期秒',4,0),number('series.2.effect.trailLength','飞线尾迹',.4,0,1),number('series.2.effect.symbolSize','飞线箭头大小',7,0),color('series.2.lineStyle.normal.color','飞线颜色','#4fb6d2'),number('series.2.lineStyle.normal.width','飞线宽度',1,0),number('series.2.lineStyle.normal.opacity','飞线透明度',.1,0,1),number('series.2.lineStyle.normal.curveness','飞线曲率',.3)] },
    { title: '数值图例', fields: [toggle('visualMap.show','显示数值图例'),select('visualMap.orient','数值图例方向',[['vertical','纵向'],['horizontal','横向']],'vertical'),color('visualMap.textStyle.color','数值图例文字颜色','#fff')] }
];

export function RegionMapSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const [regions, setRegions] = useState<RegionLocation[]>([{ adcode:'china',name:'中国' }]), [error, setError] = useState('');
    useEffect(() => { let live = true; void regionCatalog.regions().then(value => { if (live) { setRegions(value); setError(''); } }, reason => { if (live) setError(reason instanceof Error ? reason.message : '区域清单加载失败'); }); return () => { live = false; }; }, []);
    const dataset = record(option.dataset), datasetPieces = Array.isArray(dataset.pieces), pieces = datasetPieces ? dataset.pieces : record(option.visualMap).pieces;
    const lineStyle = record(record(Array.isArray(option.series) ? option.series[2] : null).lineStyle);
    const ranges = { dataset: { source: Array.isArray(pieces) ? pieces : [], dimensions:['gte','gt','lte','lt','label'],sourceHeader:false } };
    return <><ChartSection title="地图选择"><ChartFields option={option} edit={edit} fields={[select('mapRegion.adcode','地图区域',regions.map(region => [region.adcode,region.name]),'china')]} />{error && <p role="alert">{error}</p>}</ChartSection>
        {groups.map(group => <ChartSection key={group.title} title={group.title}><ChartFields option={option} edit={edit} fields={group.fields.filter(field => !field.path.startsWith('series.2.') || Array.isArray(option.series) && option.series[2]).map(field => ({...field,path:field.path.startsWith('series.2.lineStyle.normal.') && Object.hasOwn(lineStyle,field.path.split('.').pop()!) ? field.path.replace('.normal.','.') : field.path,solidOnly:field.kind==='color'}))} /></ChartSection>)}
        <ChartSection title="数值颜色"><PaletteEditor value={record(record(option.visualMap).inRange).color} onChange={color => edit(draft => { const visualMap=record(draft.visualMap);draft.visualMap={...visualMap,inRange:{...record(visualMap.inRange),color}}; })} /></ChartSection>
        <ChartSection title="分段阈值"><p className="muted">支持大于/大于等于、小于/小于等于与标签。空边界不限制该方向，数值0保持为真实边界。</p><TableDataEditor option={ranges} showJsonEditor={false} cellTypes={{gte:'number',gt:'number',lte:'number',lt:'number',label:'identity'}} edit={update => { const next=structuredClone(ranges);update(next);edit(draft=>{ if(datasetPieces)draft.dataset={...record(draft.dataset),pieces:next.dataset.source};else draft.visualMap={...record(draft.visualMap),pieces:next.dataset.source}; }); }} /></ChartSection>
    </>;
}
