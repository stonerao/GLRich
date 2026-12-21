import { record, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, toggle } from '../../charts/schema';
import { ProBusiness } from './Business';
import { ProStyles } from './Styles';
import { ProColumns } from './Columns';
import { ProRules } from './Rules';

export function ProSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    return <><ProBusiness option={option} edit={edit} /><ProStyles input={input} option={option} edit={edit} /><ProColumns option={option} edit={edit} /><ProRules input={input} option={option} edit={edit} />
        <ChartSection title="行点击"><ChartFields option={option} edit={edit} fields={[
            toggle('rowClick.enabled', '启用行点击', false), ...(record(option.rowClick).enabled ? [{ ...color('rowClick.highlightColor', '高亮颜色'), solidOnly: true }] : [])
        ]} /></ChartSection>
    </>;
}
