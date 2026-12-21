import { Button, FieldRow } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle } from '../../charts/schema';
import { nextProColumnKey, renameProColumn } from './column-model';

export function ProColumns({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const columns = Array.isArray(option.columns) ? option.columns : [];
    return <ChartSection title="列配置">{columns.map((value, index) => <details key={index}><summary>列 {index + 1} {String(record(value).title || '')}</summary>
        <FieldRow label="字段标识"><CommitInput label={'列 ' + (index + 1) + ' 字段标识'} value={record(value).key} onCommit={next => edit(draft => renameProColumn(draft, index, next))} /></FieldRow>
        <ChartFields option={option} edit={edit} prefix={['columns', index]} fields={[
            text('title', '标题'), { ...number('width', '宽度', 100, 50), nullable: true }, select('align', '对齐', [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']]),
            { ...color('textColor', '文字颜色'), solidOnly: true }, { ...number('fontSize', '字体大小', 14, 10), nullable: true }, toggle('ellipsis', '超出省略')
        ]} />
    </details>)}<div className="dialog-actions"><Button size="sm" onClick={() => edit(draft => {
        const current = Array.isArray(draft.columns) ? draft.columns : [];
        draft.columns = [...current, { key: nextProColumnKey(current), title: '列' + (current.length + 1), width: 100, align: 'center', textColor: '#ffffff', fontSize: 14, ellipsis: true }];
    })}>添加列</Button><Button size="sm" disabled={columns.length <= 1} onClick={() => edit(draft => { if (Array.isArray(draft.columns) && draft.columns.length > 1) draft.columns = draft.columns.slice(0, -1); })}>删除列</Button></div></ChartSection>;
}
