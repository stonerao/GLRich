import { FieldRow, NumericField } from '@w3d/ui';
import { writePath, type ScreenComponent } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { color, number, select, text, toggle } from '../../schema';
import { scalarCell } from '../data';
import { option as defaults } from '../../../components/Charts/Mores/Process/defaults';

export const processFields = {
    content: [text('unit', '单位', defaults.unit)],
    track: [select('type', '形状', [['line', '线形'], ['circle', '圆形'], ['dashboard', '仪表盘']], defaults.type), color('color', '进度条颜色', defaults.color), color('railColor', '轨道颜色', defaults.railColor)],
    offset: number('offsetDegree', '偏移角度', defaults.offsetDegree),
    processing: toggle('processing', '进行时动画', defaults.processing),
    placement: select('indicatorPlacement', '位置', [['inside', '内部'], ['outside', '外部']], defaults.indicatorPlacement),
    indicator: [color('indicatorTextColor', '文本颜色', defaults.indicatorTextColor), number('indicatorTextSize', '文本大小', defaults.indicatorTextSize)]
};

export function ProcessSettings({ component, edit, onBoundValueEdit }: { component: ScreenComponent; edit: EditOption; onBoundValueEdit?: () => void }) {
    const option = component.option, cell = scalarCell(component), line = (option.type ?? defaults.type) === 'line';
    const fields = (values: typeof processFields.content) => values.map(field => ({ ...field, solidOnly: field.kind === 'color' }));
    return <div role="group" aria-label="进度条配置">
        <ChartSection title="内容"><FieldRow label="数值"><NumericField aria-label="进度条 数值" value={cell.value} nullable min={0} disabled={!cell.path} onValueCommit={value => {
            const path = cell.path;
            if (!path) return;
            edit(draft => writePath(draft, path, value));
            if (cell.requestDependent) onBoundValueEdit?.();
        }} /></FieldRow><ChartFields option={option} edit={edit} fields={processFields.content} />
            {!cell.path && <p className="muted">当前数据没有可定位的数值单元格，请先在静态数据中配置数值字段。</p>}
        </ChartSection>
        <ChartSection title="轨道"><ChartFields option={option} edit={edit} fields={fields([...processFields.track, line ? processFields.processing : processFields.offset])} /></ChartSection>
        <ChartSection title="指标"><ChartFields option={option} edit={edit} fields={fields([...line ? [processFields.placement] : [], ...processFields.indicator])} /></ChartSection>
    </div>;
}
