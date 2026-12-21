import { Button } from '@w3d/ui';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import { color, number, select, text, toggle, type ChartField } from '../../../schema';
import { applyBarUnit, barDimensions, barThresholdDefault, readBarDimension, writeBarDimension } from './model';

const numeric = (path: string, label: string, fallback: number, min?: number, max?: number, step?: number) => ({ ...number(path, label, fallback, min, max), nullable: true, step });
const solid = (path: string, label: string, fallback: string) => ({ ...color(path, label, fallback), solidOnly: true });
export const barSeriesFields = {
    general: [select('topN', 'TOPN', [['none', '无'], ['top5', 'Top5'], ['top10', 'Top10']], 'none'), toggle('useMultipleColors', '颜色模式')],
    label: [toggle('showLabel', '是否显示标签'), solid('labelColor', '标签字体颜色', '#ffffff'), numeric('labelFontSize', '标签字体大小', 12, 8, 48), select('labelFontWeight', '标签字体粗细', [['normal', '正常'], ['bold', '加粗'], ['bolder', '更粗'], ['lighter', '较细']], 'normal'), select('labelPosition', '标签位置', [['top', '柱顶'], ['inside', '柱内'], ['bottom', '柱底']], 'top')],
    border: [select('borderType', '边框线类型', [['solid', '实线'], ['dashed', '虚线'], ['dotted', '点线']], 'solid'), numeric('borderWidth', '边框线大小', 0, 0), solid('borderColor', '边框颜色', '#333333')],
    particle: [toggle('showParticle', '是否显示粒子', false), select('particleStyle', '粒子样式', [['circle', '圆形'], ['rect', '方形'], ['star', '星形']], 'circle'), solid('particleColor', '粒子颜色', '#ffff00'), numeric('particleSize', '粒子大小', 2, 1, 10, 0.5), numeric('particleMinSpeed', '最小速率', 0.5, 0.1, undefined, 0.1), numeric('particleMaxSpeed', '最大速率', 2, 0.1, undefined, 0.1)],
    unit: [text('valueSuffix', '提示框单位')],
    threshold: [toggle('show', '显示阈值线'), numeric('value', '阈值', 100), solid('color', '阈值颜色', '#ff4d4f'), toggle('showLabel', '显示标签')]
};
export function BarSeries({ component, edit }: { component: ScreenComponent; edit: EditOption }) {
    const option = component.option, bar = record(option.bar25D), dimensions = barDimensions(component), stored = Array.isArray(bar.dimensionStyles) ? bar.dimensionStyles : [];
    return <div role="group" aria-label="柱图度量配置">
        <ChartSection title="基础配置"><ChartFields option={{ ...option, bar25D: { topN: 'none', useMultipleColors: true, ...bar } }} edit={edit} prefix={['bar25D']} fields={barSeriesFields.general} /></ChartSection>
        {dimensions.map(({ index, name }) => {
            const style = readBarDimension(stored[index]), lines = Array.isArray(style.thresholdLines) ? style.thresholdLines : [];
            const styles = [...stored]; styles[index] = style;
            const view = { ...option, bar25D: { ...bar, dimensionStyles: styles } };
            const editDimension: EditOption = update => edit(draft => {
                update(draft);
                const styles = record(draft.bar25D).dimensionStyles as DataRecord[];
                styles[index] = readBarDimension(styles[index]);
            });
            const fields = (fields: ChartField[]) => <ChartFields option={view} edit={editDimension} prefix={['bar25D', 'dimensionStyles', index]} fields={fields} />;
            const setLines = (update: (lines: DataRecord[]) => DataRecord[]) => edit(draft => {
                const currentStyles = record(draft.bar25D).dimensionStyles;
                const current = record(Array.isArray(currentStyles) ? currentStyles[index] : undefined);
                const rows = (Array.isArray(current.thresholdLines) ? current.thresholdLines : []).map(line => ({ ...record(line) }));
                writeBarDimension(draft, index, 'thresholdLines', update(rows));
            });
            return <section role="group" aria-label={'度量 ' + name} key={index + '-' + name}>
                <ChartSection title={name || '维度' + (index + 1)}>{fields(barSeriesFields.label)}{fields(barSeriesFields.border)}{fields(style.showParticle ? barSeriesFields.particle : barSeriesFields.particle.slice(0, 1))}
                    {fields(barSeriesFields.unit)}<Button onClick={() => edit(draft => applyBarUnit(draft, dimensions, index))}>将{name}单位应用到所有维度</Button>
                </ChartSection>
                <ChartSection title="阈值线"><Button onClick={() => setLines(rows => [...rows, { ...barThresholdDefault }])}>添加{name}阈值线</Button>
                    {lines.length === 0 && <p className="muted">暂无阈值线</p>}
                    {lines.map((_line, lineIndex) => <div role="group" aria-label={name + '阈值线 ' + (lineIndex + 1)} key={lineIndex}>
                        <ChartFields option={view} edit={editDimension} prefix={['bar25D', 'dimensionStyles', index, 'thresholdLines', lineIndex]} fields={barSeriesFields.threshold} />
                        <Button variant="ghost" onClick={() => setLines(rows => rows.filter((_, current) => current !== lineIndex))}>删除{name}阈值线 {lineIndex + 1}</Button>
                    </div>)}
                </ChartSection>
            </section>;
        })}
        {dimensions.length === 0 && <p role="status">暂无数据维度，请先在数据配置中绑定字段。</p>}
    </div>;
}
