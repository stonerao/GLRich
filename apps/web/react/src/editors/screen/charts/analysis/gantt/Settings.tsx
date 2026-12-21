import { FieldRow } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, CommitInput, type EditOption } from '../../Fields';
import { select, toggle } from '../../schema';

const fieldLabels = { task: '唯一任务字段', label: '任务名称字段', progress: '来源进度字段', resources: '来源资源字段', dependencies: '前置任务字段', actualStart: '实际开始字段', actualEnd: '实际结束字段' };
const emptyFields = { task: '', label: '', progress: '', resources: '', dependencies: '', actualStart: '', actualEnd: '' };

export function GanttSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const display = { ...option, ganttProgressUnit: option.ganttProgressUnit || 'percent', ganttView: option.ganttView || 'tasks', ganttShowActual: option.ganttShowActual !== false, ganttShowDependencies: option.ganttShowDependencies !== false };
    return <ChartSection title="任务计划与资源">
        <p className="muted">映射唯一任务字段后启用完整排程。进度、实际时间与资源读取来源数据。</p>
        {Object.entries(fieldLabels).map(([key, label]) => <FieldRow key={key} label={label}><CommitInput label={label} value={record(option.ganttFields)[key] || ''}
            onCommit={value => edit(draft => { draft.ganttFields = { ...emptyFields, ...record(draft.ganttFields), [key]: value }; })} /></FieldRow>)}
        <ChartFields option={display} edit={edit} fields={[
            select('ganttProgressUnit', '进度口径', [['percent', '百分数 0～100'], ['ratio', '比例 0～1']], 'percent'),
            select('ganttView', '默认视图', [['tasks', '任务计划'], ['resources', '资源占用']], 'tasks'),
            toggle('ganttShowActual', '显示实际时间'), toggle('ganttShowDependencies', '显示任务依赖')
        ]} />
        <p className="muted">资源为引用数组或 {'{id, name}'} 数组，[] 表示未分配，null 表示未知。依赖支持 FS／SS／FF／SF，资源重叠表示同时占用。</p>
    </ChartSection>;
}
