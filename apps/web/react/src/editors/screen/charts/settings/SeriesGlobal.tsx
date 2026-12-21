import { FieldRow, NumericField } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../Fields';
import { select } from '../schema';
import { readGlobalBar, setGlobalBar } from './series';

export function SeriesGlobal({ option, componentKey, edit }: { option: DataRecord; componentKey: string; edit: EditOption }) {
    const global = readGlobalBar(option, componentKey);
    return <>
        {componentKey === 'BarComparative' && <ChartSection title="对比方向"><ChartFields option={option} edit={edit} fields={[select('direction', '柱体方向', [['vertical', '上下对比'], ['horizontal', '左右对比']], 'vertical')]} /></ChartSection>}
        {global.visible && <ChartSection title="柱状图通用配置"><div className="chart-config-fields">
            <FieldRow label="统一柱体宽度"><NumericField aria-label="统一柱体宽度" value={typeof global.width === 'number' ? global.width : null} nullable min={1} max={100} onValueCommit={value => edit(draft => setGlobalBar(draft, componentKey, 'barWidth', value))} /></FieldRow>
            <FieldRow label="统一柱间距"><CommitInput label="统一柱间距" value={global.gap} placeholder="30%" onCommit={value => edit(draft => setGlobalBar(draft, componentKey, 'barGap', value))} /></FieldRow>
        </div></ChartSection>}
    </>;
}
