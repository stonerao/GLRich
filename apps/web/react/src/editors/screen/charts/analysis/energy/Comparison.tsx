import { Fragment } from 'react';
import { FieldRow } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../../Fields';
import { toggle } from '../../schema';

export function EnergyComparison({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <ChartSection title="来源同期比较">
        {(['year', 'previous'] as const).map(field => {
            const name = field === 'year' ? '去年同期' : '上期同期';
            return <Fragment key={field}>
                <ChartFields option={option} edit={edit} fields={[toggle(field === 'year' ? 'showYear' : 'showPrevious', '显示' + name, false)]} />
                <FieldRow label={name + '值字段'}><CommitInput label={name + '值字段'} value={record(option.energyComparisonFields)[field] || ''}
                    onCommit={value => edit(draft => { draft.energyComparisonFields = { year: '', previous: '', ...record(draft.energyComparisonFields), [field]: value }; })} /></FieldRow>
            </Fragment>;
        })}
        <p className="muted">同期字段须由来源对齐当前时点，并使用左轴单位；缺测保留未知，不按当前值或日期推算。</p>
    </ChartSection>;
}
