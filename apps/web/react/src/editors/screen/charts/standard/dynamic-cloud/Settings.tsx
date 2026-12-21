import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../Fields';
import { dynamicCloudFields } from './fields';
import { readDynamicCloudControls, setDynamicCloudControl } from './model';

export function DynamicCloudSeries({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const controls = readDynamicCloudControls(option);
    const editControls: EditOption = update => edit(draft => {
        const before = readDynamicCloudControls(draft), next = { ...before };
        update(next);
        for (const field of Object.keys(next)) if (next[field] !== before[field]) setDynamicCloudControl(draft, field, next[field]);
    });
    return <ChartSection title="动态词云度量配置"><ChartFields option={controls} edit={editControls} fields={dynamicCloudFields(controls)} /></ChartSection>;
}
