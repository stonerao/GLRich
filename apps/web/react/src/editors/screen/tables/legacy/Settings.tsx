import { FieldRow } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle, type ChartField } from '../../charts/schema';
import { LegacyColumnLists } from './ColumnLists';

export function LegacyListSettings({ kind, option, edit, disabled }: { kind: 'TableList' | 'TableScrollBoard'; option: DataRecord; edit: EditOption; disabled?: boolean }) {
    const rank = kind === 'TableList';
    const fields: ChartField[] = [
        { ...number('rowNum', '表行数', 5, 1), nullable: true },
        { ...number('waitTime', '轮播时间(s)', 2, 1), nullable: true }
    ];
    if (rank) fields.push(text('unit', '数值单位'), toggle('sort', '自动排序'), select('carousel', '轮播方式', [['single', '单条轮播'], ['page', '整页轮播']]));
    else fields.push({ ...number('headerHeight', '表头高度', 35, 1), nullable: true }, toggle('index', '显示行号', false));
    return <ChartSection title="列表">
        <ChartFields option={option} edit={edit} fields={fields} />
        {rank ? <ChartFields option={option} edit={edit} fields={[
            { ...color('color', '主体颜色', '#00d4ff'), solidOnly: true },
            { ...color('textColor', '数据颜色', '#ffffff'), solidOnly: true },
            { ...color('borderColor', '底部线条', '#333333'), solidOnly: true },
            { ...number('indexFontSize', '序号字体', 16, 12), nullable: true },
            { ...number('leftFontSize', '左侧数据字体', 16, 12), nullable: true },
            { ...number('rightFontSize', '右侧数据字体', 16, 12), nullable: true }
        ]} /> : <>
            {Boolean(option.index) && <FieldRow label="序号标题"><CommitInput label="序号标题" value={option.indexHeader ?? '#'} disabled={disabled} onCommit={value => edit(draft => { draft.indexHeader = value; })} /></FieldRow>}
            <LegacyColumnLists option={option} edit={edit} disabled={disabled} />
            <ChartFields option={option} edit={edit} fields={[
                select('carousel', '轮播方式', [['single', '单条轮播'], ['page', '整页轮播']]),
                { ...color('headerBGC', '表头背景色', '#00baff'), solidOnly: true },
                { ...color('oddRowBGC', '奇数行背景色', '#003b51'), solidOnly: true },
                { ...color('evenRowBGC', '偶数行背景色', '#0a2732'), solidOnly: true }
            ]} />
        </>}
    </ChartSection>;
}
