import { FieldRow, NumericField, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartSection, CommitInput, type EditOption } from '../Fields';

type Effect25DConfig = DataRecord & {
    depth: number | null;
    angle: number | null;
    barStyle: string;
    barWidthType: string;
    barWidth: number | null;
    barGap: string;
    categoryGap: number | null;
    direction: string;
};
export const defaultEffect25D = {
    depth: 15,
    angle: 45,
    barStyle: 'cube',
    barWidthType: 'auto',
    barWidth: 20,
    barGap: '30%',
    categoryGap: 30,
    direction: 'vertical'
};
export function readEffect25D(optionData: DataRecord, configKey: string): Effect25DConfig {
    const config = { ...record(optionData[configKey]) };
    for (const [key, value] of Object.entries(defaultEffect25D)) if (config[key] === undefined) config[key] = value;
    return config as Effect25DConfig;
}
export function Effect25DSettings({ optionData, configKey, showDirection = false, edit }: {
    optionData: DataRecord;
    configKey: string;
    showDirection?: boolean;
    edit: EditOption;
}) {
    const config = readEffect25D(optionData, configKey);
    const update = (key: string, value: unknown) => edit(draft => { draft[configKey] = { ...readEffect25D(draft, configKey), [key]: value }; });
    const label = (name: string) => configKey + ' ' + name;
    return <>
        <ChartSection title="3D效果"><div className="chart-config-fields">
            <FieldRow label="深度"><NumericField aria-label={label('深度')} value={config.depth} nullable min={0} max={50} step={1} onValueCommit={value => update('depth', value)} /></FieldRow>
            <FieldRow label="倾斜角度"><NumericField aria-label={label('倾斜角度')} value={config.angle} nullable min={0} max={90} step={5} unit="°" onValueCommit={value => update('angle', value)} /></FieldRow>
        </div></ChartSection>
        <ChartSection title="柱体样式"><div className="chart-config-fields">
            <FieldRow label="柱体样式"><Select label={label('柱体样式')} value={config.barStyle} options={[{ value: 'cube', label: '立方体' }, { value: 'cylinder', label: '圆柱体' }]} onValueChange={value => update('barStyle', value)} /></FieldRow>
            <FieldRow label="宽度类型"><Select label={label('宽度类型')} value={config.barWidthType} options={[{ value: 'auto', label: '自适应' }, { value: 'fixed', label: '固定' }]} onValueChange={value => update('barWidthType', value)} /></FieldRow>
            {config.barWidthType === 'fixed' && <FieldRow label="柱体宽度"><NumericField aria-label={label('柱体宽度')} value={config.barWidth} nullable min={1} max={100} onValueCommit={value => update('barWidth', value)} /></FieldRow>}
            <FieldRow label="柱间距离"><CommitInput label={label('柱间距离')} value={config.barGap} placeholder="30%" onCommit={value => update('barGap', value)} /></FieldRow>
            <FieldRow label="类目间距"><NumericField aria-label={label('类目间距')} value={config.categoryGap} nullable min={0} onValueCommit={value => update('categoryGap', value)} /></FieldRow>
        </div></ChartSection>
        {showDirection && <ChartSection title="方向"><Select label={label('图表方向')} value={config.direction} options={[{ value: 'vertical', label: '垂直' }, { value: 'horizontal', label: '水平' }]} onValueChange={value => update('direction', value)} /></ChartSection>}
    </>;
}
