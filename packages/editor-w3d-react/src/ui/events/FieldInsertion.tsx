import { FieldRow, Select } from '@w3d/ui';

export const eventFieldOptions = [
    { value: 'current.name', label: '当前 Mesh 名称' },
    { value: 'current.nodePath', label: '当前节点路径' },
    { value: 'current.objectUuid', label: '当前对象 UUID' },
    { value: 'current.componentId', label: '当前组件 ID' },
    { value: 'modelTarget', label: '当前目标对象' },
    { value: 'point', label: '命中点坐标' },
    { value: 'point?.x', label: '命中点 X' },
    { value: 'point?.y', label: '命中点 Y' },
    { value: 'point?.z', label: '命中点 Z' },
    { value: 'eventData.type', label: '事件类型' }
];

export function EventFieldInsertion({ label, onInsert }: { label: string; onInsert(expression: string): void }) {
    return <FieldRow label="事件字段"><Select label={label} placeholder="选择字段替换表达式" value="" options={eventFieldOptions} onValueChange={onInsert} /></FieldRow>;
}
