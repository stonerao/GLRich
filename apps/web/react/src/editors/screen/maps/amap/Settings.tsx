import { readPath, record, writePath, type DataRecord } from '@w3d/screen-core';
import { FieldRow, NumericField, Switch, ValueField } from '@w3d/ui';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle, type ChartField } from '../../charts/schema';

const group = (title: string, fields: ChartField[]) => ({ title, fields: fields.map(field => ({ ...field, path: 'mapOptions.' + field.path, solidOnly: field.kind === 'color' })) });
const groups = [
    group('地图外观', [select('lang', '显示语言', [['zh_cn', '中文'], ['en', '英文'], ['zh_en', '中英双语']]), select('amapStyleKey', '地图主题', [['normal', '标准'], ['dark', '幻影黑'], ['light', '月光银'], ['whitesmoke', '远山黛'], ['fresh', '草色青'], ['grey', '雅士灰'], ['graffiti', '涂鸦'], ['macaron', '马卡龙'], ['blue', '靛青蓝'], ['darkblue', '极夜蓝'], ['wine', '酱籽']], 'dark'), text('amapStyleKeyCustom', '自定义样式 ID'), toggle('showLabel', '显示地图文字')]),
    group('默认视角', [number('amapLon', '中心经度', 116.397428, -180, 180), number('amapLat', '中心纬度', 39.90923, -90, 90), number('amapZindex', '缩放级别', 11, 0), select('viewMode', '地图模式', [['2D', '二维'], ['3D', '三维']], '2D')]),
    group('标记', [select('mapMarkerType', '标记类型', [['CircleMarker', '圆形标记'], ['Marker', '定位标记'], ['none', '不显示标记']], 'CircleMarker'), color('marker.fillColor', '填充颜色', '#E98984FF'), number('marker.fillOpacity', '填充透明度', .5, 0, 1), color('marker.strokeColor', '描边颜色', 'white'), number('marker.strokeWeight', '描边宽度', 2, 0), number('marker.strokeOpacity', '描边透明度', .5, 0, 1), number('marker.zIndex', '标记层级', 10, 0), toggle('marker.bubble', '事件冒泡'), toggle('marker.clickable', '允许点击'), text('marker.cursor', '鼠标样式', 'pointer')])
];
export function AmapSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const config = record(option.mapOptions), features = Array.isArray(config.features) ? config.features : [];
    return <><ChartSection title="地图接入"><FieldRow label="高德地图 Key"><ValueField definition={{ kind: 'password', label: '高德地图 Key', placeholder: '填写高德地图 Web 端 Key' }} value={config.amapKey} onValueCommit={value => edit(draft => writePath(draft, ['mapOptions', 'amapKey'], value))} /></FieldRow><p className="muted">使用高德控制台的 Web 端 Key。同一页面使用相同 Key；更换 Key 或 SDK 加载失败后重新加载页面。</p></ChartSection>
        {groups.map(section => <ChartSection key={section.title} title={section.title}><ChartFields option={option} edit={edit} fields={section.fields} /></ChartSection>)}
        {config.viewMode === '3D' && <ChartSection title="三维视角"><ChartFields option={option} edit={edit} fields={group('', [number('pitch', '俯仰角度', 60, 0, 83), color('skyColor', '天空颜色', '#53A9DE')]).fields} /></ChartSection>}
        <ChartSection title="地图要素"><div className="amap-feature-list">{[['bg', '背景'], ['point', '兴趣点'], ['road', '道路'], ['building', '建筑']].map(([key, label]) => <FieldRow key={key} label={label}><Switch aria-label={'显示' + label} checked={features.includes(key)} onCheckedChange={show => edit(draft => writePath(draft, ['mapOptions', 'features'], show ? [...features, key] : features.filter(item => item !== key)))} /></FieldRow>)}</div></ChartSection>
        {([['satelliteTileLayer', '卫星图层'], ['roadNetTileLayer', '路网图层'], ['trafficTileLayer', '实时交通图层']] as const).map(([key, label]) => <ChartSection title={label} key={key}><ChartFields option={option} edit={edit} fields={group('', [toggle(key + '.show', '显示' + label, false), number(key + '.zIndex', label + '层级', 1, 0), number(key + '.opacity', label + '透明度', 1, 0, 1)]).fields} />
            {(['最小缩放', '最大缩放'] as const).map((name, index) => { const path = ['mapOptions', key, 'zooms', index], range = record(config[key]).zooms, values = Array.isArray(range) ? range : [3, 18]; return <FieldRow label={label + name} key={name}><NumericField aria-label={label + name} value={Number(readPath(option, path) ?? (index ? 18 : 3))} min={index ? Number(values[0]) : 3} max={index ? 18 : Number(values[1])} onValueCommit={value => edit(draft => writePath(draft, path, value))} /></FieldRow>; })}</ChartSection>)}
    </>;
}
