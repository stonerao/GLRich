import { FieldRow, Select } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../charts/Fields';
import { number, text } from '../../../charts/schema';
import { presentationFields } from './fields';

export function QualitySettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <ChartSection title="数据质量监测">
        <ChartFields option={option} edit={edit} fields={[...presentationFields, text('filterScope', '监测组'), number('qualityStaleSeconds', '过期秒数', 300, 0)]} />
        <FieldRow label="监测来源"><Select label="监测来源" value={option.dataMode === 'sample' ? 'sample' : 'bound'} options={[
            { value: 'bound', label: '真实来源／待接入' }, { value: 'sample', label: '示例来源' }
        ]} onValueChange={value => edit(draft => { draft.dataMode = value; })} /></FieldRow>
        <p className="muted">在来源组件的“页面筛选映射”声明缺测检查字段。来源挂载并发布诊断后进入当前列表。</p>
    </ChartSection>;
}
