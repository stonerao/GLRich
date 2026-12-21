import type { DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../types';
import type { EditOption } from '../../charts/Fields';
import { SimpleControlSettings } from './Simple';
import { RadioSettings } from './Radio';
import { SelectSettings } from './Select';
import { TreeSettings } from './Tree';
import { ButtonSettings } from './Button';
import { DateSettings } from './Date';
import { TimelineSettings } from './Timeline';

export const configuredControls = ['InputsInput', 'InputsTab', 'InputsPagination', 'InputsRadioGroup', 'InputsSelect', 'InputsTreeSelect', 'InputsButton', 'InputsDate', 'InputsTimeline'];
export function ControlSettings({ input, kind, option, edit }: { input: ScreenInspectorProps; kind: string; option: DataRecord; edit: EditOption }) {
    if (kind === 'InputsButton') return <ButtonSettings input={input} option={option} edit={edit} />;
    if (kind === 'InputsDate') return <DateSettings input={input} option={option} edit={edit} />;
    if (kind === 'InputsTimeline') return <TimelineSettings input={input} option={option} edit={edit} />;
    if (kind === 'InputsRadioGroup') return <RadioSettings input={input} option={option} edit={edit} />;
    if (kind === 'InputsSelect') return <SelectSettings input={input} option={option} edit={edit} />;
    if (kind === 'InputsTreeSelect') return <TreeSettings option={option} edit={edit} />;
    return <SimpleControlSettings kind={kind} option={option} edit={edit} />;
}
