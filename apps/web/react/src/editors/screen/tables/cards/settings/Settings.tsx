import type { DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../../../types';
import type { EditOption } from '../../../charts/Fields';
import { CardLayoutSettings, CardScrollSettings } from './Layout';
import { CardPaginationSettings } from './Pagination';
import { CardStyleSettings } from './Style';
import { CardActiveSettings } from './Active';

export function CardSettings({ input, option, edit }: { input: ScreenInspectorProps; option: DataRecord; edit: EditOption }) {
    return <><CardLayoutSettings option={option} edit={edit} /><CardScrollSettings option={option} edit={edit} /><CardPaginationSettings input={input} option={option} edit={edit} /><CardStyleSettings input={input} option={option} edit={edit} /><CardActiveSettings option={option} edit={edit} /></>;
}
