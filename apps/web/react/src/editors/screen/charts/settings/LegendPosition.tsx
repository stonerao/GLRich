import { FieldRow, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { CommitInput, type EditOption } from '../Fields';
import { readPath, writePath, type FieldPath } from '../schema';
import { legendPosition, setLegendPosition } from './position';

export function LegendPosition({ option, prefix, edit }: { option: DataRecord; prefix: FieldPath; edit: EditOption }) {
    const legend = record(readPath(option, prefix));
    return <>{(['x', 'y'] as const).map(axis => {
        const label = axis === 'x' ? '图例水平位置' : '图例垂直位置', current = legendPosition(legend, axis), presets = axis === 'x' ? ['left', 'center', 'right'] : ['top', 'center', 'bottom'];
        const change = (value: string) => edit(draft => {
            const legend = { ...record(readPath(draft, prefix)) }; setLegendPosition(legend, axis, value); writePath(draft, prefix, legend);
        });
        return <FieldRow key={axis} label={axis === 'x' ? '水平位置' : '垂直位置'}><div className="chart-position-field">
            <Select label={label + '预设'} value={presets.includes(current) ? current : ''} placeholder="选择预设" options={presets.map(value => ({ value, label: value }))} onValueChange={change} />
            <CommitInput label={label} value={current} placeholder={axis === 'x' ? 'center / 20% / right:12' : 'top / 10 / bottom:8%'} onCommit={change} />
        </div></FieldRow>;
    })}</>;
}
