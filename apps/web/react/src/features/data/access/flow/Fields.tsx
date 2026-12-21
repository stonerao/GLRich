import { useId } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { CommitTextField, FieldRow, NumericField, Select } from '@w3d/ui';
import { ParameterValue } from '../../models/Parameters';

export function FieldInput({ label, value, options = [], change, disabled }: { label: string; value: unknown; options?: string[]; change: (value: string) => void; disabled?: boolean }) {
    const id = useId(); return <><CommitTextField label={label} value={value} list={id} disabled={disabled} onValueCommit={change} /><datalist id={id}>{[...new Set(options)].map(value => <option key={value} value={value} />)}</datalist></>;
}
export function ReferenceSelect({ label, value, options, change, disabled, empty = '选择输入节点' }: { label: string; value?: string; options: { id: string; label: string }[]; change: (value: string) => void; disabled?: boolean; empty?: string }) {
    const entries = options.map(item => ({ value: 'id:' + item.id, label: item.label }));
    if (value && !options.some(item => item.id === value)) entries.push({ value: 'id:' + value, label: value + '（引用未找到）' });
    return <Select label={label} disabled={disabled} value={value ? 'id:' + value : 'none'} options={[{ value: 'none', label: empty }, ...entries]} onValueChange={value => change(value === 'none' ? '' : value.slice(3))} />;
}
export function LiteralValue({ label, value, change, disabled }: { label: string; value: unknown; change: (value: unknown) => void; disabled?: boolean }) {
    const type = typeof value === 'number' ? 'NUMBER' : typeof value === 'boolean' ? 'BOOLEAN' : value !== null && typeof value === 'object' ? 'JSON' : 'STRING';
    return <div className="flow-literal"><Select label={label + '类型'} disabled={disabled} value={type} options={['STRING', 'NUMBER', 'BOOLEAN', 'JSON'].map(value => ({ value, label: value }))} onValueChange={type => change(type === 'NUMBER' ? 0 : type === 'BOOLEAN' ? false : type === 'JSON' ? {} : '')} /><ParameterValue label={label} value={value} type={type} change={change} disabled={disabled} /></div>;
}
export function TransformFields({ label, type, config, change, disabled }: { label: string; type?: string; config?: DataRecord; change: (value: { transformType?: string; transformConfig?: DataRecord }) => void; disabled?: boolean }) {
    const settings = record(config), options = ['none', 'date-format', 'number-precision', 'multiply'], selected = type || 'none';
    if (!options.includes(selected)) options.push(selected);
    const patch = (value: DataRecord) => change({ transformConfig: { ...settings, ...value } });
    return <div className="flow-transform"><Select label={label + '转换方式'} disabled={disabled} value={selected} options={options.map(value => ({ value, label: ({ none: '不转换', 'date-format': '日期格式', 'number-precision': '小数精度', multiply: '数值倍率' } as Record<string, string>)[value] || value }))} onValueChange={transformType => change({ transformType })} />
        {selected === 'date-format' && <FieldRow label="日期格式"><CommitTextField label={label + '日期格式'} disabled={disabled} value={settings.format ?? 'YYYY-MM-DD'} onValueCommit={format => patch({ format })} /></FieldRow>}
        {selected === 'number-precision' && <NumericField aria-label={label + '小数位'} value={Number(settings.precision ?? 2)} min={0} max={100} step={1} disabled={disabled} onValueCommit={precision => patch({ precision: precision ?? 2 })} />}
        {selected === 'multiply' && <NumericField aria-label={label + '倍率'} value={Number(settings.factor ?? 1)} disabled={disabled} onValueCommit={factor => patch({ factor: factor ?? 1 })} />}
    </div>;
}
