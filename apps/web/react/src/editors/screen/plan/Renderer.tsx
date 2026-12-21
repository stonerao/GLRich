import { record } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { option } from '../components/Webgl/Controls/FloorPlanView/defaults';
import { planFields } from './model';
import { FloorPlanView } from './View';
import { PointEditor } from './points/Editor';
export function FloorPlanRenderer(input: ScreenRendererProps) {
    const props: ScreenRendererProps = { ...input, component: { ...input.component, option: { ...option, ...input.component.option, fields: { ...planFields, ...record(input.component.option.fields) } } } };
    return props.component.option.mode === 'point-edit' ? <PointEditor {...props} /> : <FloorPlanView {...props} />;
}
