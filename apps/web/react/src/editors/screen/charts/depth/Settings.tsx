import { GLBasic } from './gl/Settings';
import { glExtensions } from './gl/model';
import { triangleExtensions } from './triangle/model';
import { Button, FieldRow, ValueField } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartColor, type EditOption } from '../Fields';
import { writePath, type FieldPath } from '../schema';
import { PieBasic } from './pie/appearance/Basic';
import { pieAppearanceExtensions } from './pie/appearance/model';
import { BarBasic } from './bar/appearance/Basic';
import { AreaBasic } from './area/Basic';
import { areaBasicExtensions } from './area/model';
import { MixedBasic } from './mixed/Basic';
import { mixedBasicExtensions } from './mixed/model';
import { mixedSeriesExtensions } from './mixed/series/model';
import { barAppearanceExtensions } from './bar/appearance/model';
import './styles.css';

export const depthRoots: Record<string, string> = { Area25D: 'area25D', Bar25D: 'bar25D', Mixed25D: 'mixed25D', Pie25D: 'pie25D', Bar3D: 'bar3D', Surface3D: 'surface3D', TriangleBar: 'triangleMarkLine' };
export { depthCanvasKeys } from './canvas/keys';
const labels: Record<string, string> = {
    depth: '立体深度', angle: '倾斜角度', direction: '方向', barStyle: '柱体样式', barWidth: '柱体宽度', barGap: '柱体间距', categoryGap: '分类间距', dimensionStyles: '度量样式', show: '显示', enabled: '启用', enable: '启用',
    colors: '配色', auxiliary: '辅助色', selected: '高亮色', text: '文字', line: '线条', textColor: '文字颜色', lineColor: '线条颜色', backgroundColor: '背景颜色', borderColor: '边框颜色', borderWidth: '边框宽度', borderType: '边框样式', border: '边框',
    title: '标题', name: '名称', value: '数值', fontSize: '字号', fontFamily: '字体', fontWeight: '字重', color: '颜色', position: '位置', left: '左侧', right: '右侧', top: '顶部', bottom: '底部', centerX: '横向中心', centerY: '纵向中心',
    label: '数值标签', labelLine: '标签连线', labelPosition: '标签位置', showLabel: '显示标签', labelColor: '标签颜色', labelFontSize: '标签字号', labelFontWeight: '标签字重', showValue: '显示数值', showName: '显示名称', showPercent: '显示占比', valueColor: '数值颜色', valueFontSize: '数值字号', valueFontFamily: '数值字体', valueFontWeight: '数值字重', valueFormatter: '数值格式', formatter: '格式模板',
    particle: '粒子效果', showParticle: '显示粒子', particleStyle: '粒子形态', particleColor: '粒子颜色', particleSize: '粒子大小', particleSpeed: '粒子速度', particleMinSpeed: '粒子最低速度', particleMaxSpeed: '粒子最高速度', count: '数量', size: '大小', speed: '速度', minSpeed: '最低速度', maxSpeed: '最高速度', style: '样式',
    effect: '效果', glow: '发光', showGlow: '显示发光', glowColor: '发光颜色', glowBlur: '发光模糊', animation: '入场动画', animationDuration: '动画时长参数', carousel: '自动轮播', interval: '轮播间隔秒', tooltip: '提示框', trigger: '触发方式', padding: '内边距', tools: '工具', exportImage: '导出图片', zoomPreview: '放大预览', dataZoom: '数据缩放', topN: '数量限制',
    radius: '外半径', innerRadius: '内半径', startAngle: '起始角度', sectorGap: '扇区间隙', maxSectors: '最大扇区数', variableDepth: '可变厚度', pieStyle: '饼图形态', opacity: '不透明度', shading: '着色方式',
    series: '系列', type: '类型', yAxisIndex: '数值轴索引', seriesStyle: '系列样式', barDepth: '柱体深度', lineWidth: '折线宽度', smooth: '平滑', showSymbol: '显示标记', symbol: '标记形态', symbolSize: '标记大小', showArea: '显示面积', areaOpacity: '面积不透明度', showPoint: '显示数据点', pointSize: '数据点大小', pointColor: '数据点颜色', pointStyle: '数据点形态',
    showThreshold: '显示阈值', thresholdValue: '阈值', thresholdColor: '阈值颜色', threshold: '阈值', lines: '阈值线', lineStyle: '线条样式',
    viewControl: '视角控制', autoRotate: '自动旋转', autoRotateSpeed: '旋转速度', distance: '相机距离', alpha: '俯仰角', beta: '方位角', rotateSensitivity: '旋转灵敏度', zoomSensitivity: '缩放灵敏度', panSensitivity: '平移灵敏度',
    light: '灯光', mainIntensity: '主光强度', ambientIntensity: '环境光强度', shadow: '阴影', postEffect: '后处理', bloom: '辉光', ssao: '环境遮蔽',
    surfaceStyle: '曲面样式', wireframe: '显示网格', wireframeColor: '网格颜色', wireframeWidth: '网格宽度', interpolation: '网格插值', resolution: '插值采样数', bevelSize: '倒角大小', barSize: '柱体尺寸', offset: '偏移', length: '长度', length2: '第二段长度',
    min: '最小值', max: '最大值', splitNumber: '刻度数量', axisLabel: '刻度标签', axisLine: '坐标轴线', axisTick: '刻度线', splitLine: '分隔线', nameTextStyle: '轴名样式', nameGap: '轴名间距', textStyle: '文字样式', boxWidth: '场景宽度', boxHeight: '场景高度', boxDepth: '场景深度', environment: '场景背景'
};
const choices: Record<string, string[]> = { direction: ['vertical', 'horizontal'], barStyle: ['cube', 'cylinder'], pieStyle: ['pie', 'rose'], shading: ['color', 'lambert', 'realistic'], fontWeight: ['normal', 'bold', 'lighter', 'bolder'], labelFontWeight: ['normal', 'bold'], valueFontWeight: ['normal', 'bold'], labelPosition: ['top', 'inside', 'bottom'], borderType: ['solid', 'dashed', 'dotted'], trigger: ['hover', 'click'], pointStyle: ['circle', 'square', 'triangle', 'diamond', 'star'], particleStyle: ['circle', 'star', 'rect'], animation: ['none', 'linear', 'bounce', 'elastic', 'cubicOut', 'sineOut', 'quadOut', 'circOut'], topN: ['none', 'top5', 'top10'] };
const captions: Record<string, string> = { vertical: '纵向', horizontal: '横向', cube: '方柱', cylinder: '圆柱', pie: '饼图', rose: '玫瑰图', color: '纯色', lambert: '漫反射', realistic: '真实光照', normal: '常规', bold: '加粗', lighter: '细体', bolder: '更粗', top: '顶部', inside: '内部', bottom: '底部', solid: '实线', dashed: '虚线', dotted: '点线', hover: '悬停', click: '点击', circle: '圆形', square: '方形', triangle: '三角形', diamond: '菱形', star: '星形', rect: '矩形', none: '关闭', linear: '线性', bounce: '弹跳', elastic: '弹性', bar: '柱体', line: '折线', pictorialBar: '象形柱', top5: '前 5 项', top10: '前 10 项' };

function AtomicObject({ value, path, edit, gradient, heading, root = false }: { value: unknown; path: FieldPath; edit: EditOption; gradient: boolean; heading: string; root?: boolean }) {
    const set = (value: unknown) => edit(draft => writePath(draft, path, value)), key = String(path.at(-1)), color = /color|auxiliary/i.test(path.join('.'));
    if (Array.isArray(value)) return <details className="screen-depth-subgroup" open={root}><summary>{heading} · {value.length}</summary>{value.map((item, index) => <div key={index}><AtomicObject value={item} path={[...path, index]} edit={edit} gradient={gradient} heading={heading + ' ' + (index + 1)} /><div className="chart-data-actions"><Button variant="ghost" disabled={index === 0} onClick={() => { const rows = [...value]; [rows[index - 1], rows[index]] = [rows[index], rows[index - 1]]; set(rows); }}>上移</Button><Button variant="ghost" disabled={color && value.length <= 1} onClick={() => set(value.filter((_, current) => current !== index))}>删除</Button></div></div>)}<Button onClick={() => {
        const template = value.at(-1), next = template !== undefined ? structuredClone(template) : color ? '#31c7d5' : {};
        if (next && typeof next === 'object' && !Array.isArray(next) && Object.hasOwn(next, 'id')) (next as DataRecord).id = crypto.randomUUID();
        set([...value, next]);
    }}>添加{heading}</Button></details>;
    if (value && typeof value === 'object' && !(color && record(value).type === 'linear')) return <details className="screen-depth-subgroup" open={root}><summary>{heading}</summary><div className="screen-depth-fields">{Object.entries(record(value)).filter(([key]) => !key.startsWith('_')).map(([key, entry]) => <AtomicObject key={key} value={entry} path={[...path, key]} edit={edit} gradient={gradient} heading={labels[key] || key} />)}</div></details>;
    const options = key === 'type' && path[0] === 'series' ? value === 'pictorialBar' ? ['pictorialBar'] : ['bar', 'line'] : choices[key], kind = typeof value === 'boolean' ? 'boolean' : typeof value === 'number' || value === null && /width|size|value|radius|opacity|angle|speed|duration|distance|^min$|^max$/i.test(key) ? 'number' : options ? 'select' : color ? 'color' : 'text', label = path.join('.') + ' ' + heading, gradientField = gradient && /(?:colors(?:\.auxiliary)?\.\d+|(?:itemStyle|lineStyle)\.color)$/.test(path.join('.'));
    return <FieldRow label={heading}><span data-field-path={path.join('.')} className="screen-depth-fields">{color && gradientField ? <ChartColor label={label} value={value} onChange={set} /> : <ValueField definition={{ label, kind, nullable: value === null, options: options?.map(value => ({ value, label: captions[value] || value })), min: /opacity/i.test(key) ? 0 : undefined, max: /opacity/i.test(key) ? 1 : undefined }} value={value} onValueCommit={set} />}</span></FieldRow>;
}
export function DepthSettings({ componentKey, option, edit }: { componentKey: string; option: DataRecord; edit: EditOption }) {
    const root = depthRoots[componentKey]; if (!root) return null;
    if (componentKey === 'Area25D') return <><AreaBasic option={option} edit={edit} /><details><summary>扩展显示配置</summary><AtomicObject value={areaBasicExtensions(option.area25D)} path={['area25D']} edit={edit} gradient heading="外观与交互" root /></details></>;
    if (componentKey === 'Mixed25D') return <><MixedBasic option={option} edit={edit} /><details><summary>扩展显示配置</summary><AtomicObject value={mixedBasicExtensions(option.mixed25D)} path={['mixed25D']} edit={edit} gradient heading="外观与交互" root /><AtomicObject value={mixedSeriesExtensions(option.series)} path={['series']} edit={edit} gradient heading="系列样式" root /></details></>;
    if (componentKey === 'Pie25D') return <><PieBasic option={option} edit={edit} /><details><summary>扩展显示配置</summary><AtomicObject value={pieAppearanceExtensions(option.pie25D)} path={['pie25D']} edit={edit} gradient heading="外观与交互" root /></details></>;
    if (componentKey === 'Bar25D') return <><BarBasic option={option} edit={edit} /><details><summary>扩展显示配置</summary><AtomicObject value={barAppearanceExtensions(option.bar25D)} path={['bar25D']} edit={edit} gradient heading="外观与交互" root /></details></>;
    if (root === 'bar3D' || root === 'surface3D') return <>
        <GLBasic root={root} option={option} edit={edit} />
        <details><summary>扩展显示配置</summary><AtomicObject value={glExtensions(root, option[root])} path={[root]} edit={edit} gradient={false} heading="外观与交互" root />
            {['xAxis3D', 'yAxis3D', 'zAxis3D'].map((axis, index) => <AtomicObject key={axis} value={Object.fromEntries(Object.entries({ min: null, max: null, ...record(option[axis]) }).filter(([key]) => !['type', 'data'].includes(key)))} path={[axis]} edit={edit} gradient={false} heading={['X 轴', 'Y 轴', 'Z 轴'][index]} />)}
            <AtomicObject value={Object.fromEntries(Object.entries(record(option.grid3D)).filter(([key]) => ['boxWidth', 'boxHeight', 'boxDepth', 'environment'].includes(key)))} path={['grid3D']} edit={edit} gradient={false} heading="场景尺寸" />
            <AtomicObject value={Object.fromEntries(Object.entries(record(option.visualMap)).filter(([key]) => !['min', 'max', 'inRange', 'show', 'orient'].includes(key)))} path={['visualMap']} edit={edit} gradient={false} heading="数值色标" />
            <AtomicObject value={record((Array.isArray(option.series) ? option.series : [])[0]).label} path={['series', 0, 'label']} edit={edit} gradient={false} heading="数据标签" />
        </details>
        {root === 'surface3D' && <p className="muted">插值使用真实 X/Y 坐标。缺失或冲突网格点保持缺口，插值点会在提示中标明。</p>}
    </>;
    const extra = triangleExtensions(option);
    return <details><summary>扩展三角柱配置</summary>
        <AtomicObject value={extra.threshold} path={[root]} edit={edit} gradient={false} heading="阈值线扩展" root />
        <AtomicObject value={extra.series} path={['series']} edit={edit} gradient heading="系列扩展" root />
    </details>;
}
