import { FieldRow, NumericField, Select } from '@w3d/ui';
import { readPath, record, writePath, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../Fields';
import { select, toggle, unit } from '../schema';
import { ComparisonSettings } from '../analysis/ComparisonSettings';
import { radarFields } from './fields';
import { nextRadius } from './model';
import { scalarCell } from '../standard/data';

export function RadiusFields({ option, edit, prefix, gauge = false }: { option: DataRecord; edit: EditOption; prefix: (string | number)[]; gauge?: boolean }) {
    const parent = readPath(option, prefix), radius = record(parent).radius, range = Array.isArray(radius);
    return <>
        {!gauge && <FieldRow label="半径模式"><Select label={prefix.join('.') + ' 半径模式'} value={range ? 'range' : 'single'} options={[{ value: 'single', label: '单半径' }, { value: 'range', label: '内外半径' }]}
            onValueChange={value => edit(draft => writePath(draft, [...prefix, 'radius'], nextRadius(radius, value === 'range')))} /></FieldRow>}
        <ChartFields option={option} edit={edit} prefix={prefix} fields={[...(range ? [unit('radius.0', '内半径', '0%'), unit('radius.1', '外半径', '65%')] : [unit('radius', '半径', '70%')]), unit('center.0', '圆心横向位置', '50%'), unit('center.1', '圆心纵向位置', '50%')]} />
    </>;
}
export function FamilySettings({ componentKey, option, edit, component, onBoundValueEdit }: { componentKey: string; option: DataRecord; edit: EditOption; component?: ScreenComponent; onBoundValueEdit?: () => void }) {
    if (componentKey === 'LineCommon') return <ComparisonSettings option={option} edit={edit} kind="trend" />;
    if (componentKey === 'PieCommon') return <ChartSection title="饼图形态"><ChartFields option={option} edit={edit} fields={[
        select('type', '图形', [['nomal', '常规图'], ['ring', '环形图'], ['rose', '玫瑰图']], 'ring'), toggle('isCarousel', '自动轮播高亮', false)
    ]} /></ChartSection>;
    if (componentKey === 'Radar') return <ChartSection title="雷达坐标"><RadiusFields option={option} edit={edit} prefix={['radar']} /><ChartFields option={option} edit={edit} prefix={['radar']} fields={radarFields} /></ChartSection>;
    if (componentKey === 'Dial') {
        const first = record(Array.isArray(option.series) ? option.series[0] : option.series);
        const primitive = typeof option.dataset === 'number' || option.dataset == null;
        const cell = component ? scalarCell({ ...component, option }) : { value: typeof option.dataset === 'number' ? option.dataset : null, path: primitive ? ['dataset'] : null, requestDependent: false };
        return <ChartSection title="仪表盘形态">
            <FieldRow label="数值"><NumericField aria-label="仪表盘数值" value={cell.value} nullable min={typeof first.min === 'number' ? first.min : undefined} max={typeof first.max === 'number' ? first.max : undefined} step={0.01} disabled={!cell.path} onValueCommit={value => {
                const path = cell.path;
                if (!path) return;
                edit(draft => writePath(draft, path, value));
                if (cell.requestDependent) onBoundValueEdit?.();
            }} /></FieldRow>
            {!cell.path && <p className="muted">当前数据没有可定位的数值单元格，请先在静态数据中配置数值字段。</p>}
            <ChartFields option={option} edit={edit} fields={[select('dialShape', '预设形态', [['full', '完整圆'], ['half', '半圆'], ['threeQuarter', '3/4 圆']], 'full')]} />
        </ChartSection>;
    }
    return null;
}
