import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../Fields';
import { readPieAppearance } from './model';
import { pieEffectFields } from './fields';

export function PieEffects({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <div role="group" aria-label="饼图特效配置"><ChartSection title="轮播">
        <ChartFields option={{ ...option, pie25D: readPieAppearance(option.pie25D) }} edit={edit} prefix={['pie25D', 'carousel']} fields={pieEffectFields} />
    </ChartSection></div>;
}
