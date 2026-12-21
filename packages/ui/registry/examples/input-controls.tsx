import { useId, useState } from 'react';
import { Button, Checkbox, FieldRow, Input, Select, Spinner, Switch, Textarea, type ButtonProps, type SelectOption } from '@w3d/ui';

const modes: SelectOption[] = [{ value: 'edit', label: '编辑' }, { value: 'view', label: '查看' }];

export function InputControlsExample({ saving, onSave, buttonVariant = 'primary' }: { saving: boolean; onSave: (value: { name: string; notes: string; mode: string; visible: boolean; enabled: boolean }) => void; buttonVariant?: ButtonProps['variant'] }) {
    const id = useId(), [name, setName] = useState(''), [notes, setNotes] = useState(''), [mode, setMode] = useState('edit'), [visible, setVisible] = useState(true), [enabled, setEnabled] = useState(true);
    return <form onSubmit={event => { event.preventDefault(); onSave({ name, notes, mode, visible, enabled }); }}>
        <FieldRow label="名称" htmlFor={id + '-name'}><Input id={id + '-name'} value={name} onChange={event => setName(event.target.value)} /></FieldRow>
        <FieldRow label="说明" htmlFor={id + '-notes'}><Textarea id={id + '-notes'} value={notes} onChange={event => setNotes(event.target.value)} /></FieldRow>
        <FieldRow label="模式"><Select label="模式" value={mode} options={modes} onValueChange={setMode} /></FieldRow>
        <FieldRow label="显示" htmlFor={id + '-visible'}><Checkbox id={id + '-visible'} checked={visible} onCheckedChange={value => setVisible(value === true)} /></FieldRow>
        <FieldRow label="启用" htmlFor={id + '-enabled'}><Switch id={id + '-enabled'} checked={enabled} onCheckedChange={setEnabled} /></FieldRow>
        <Button type="submit" variant={buttonVariant} disabled={saving}>{saving && <Spinner label="保存中" />}保存</Button>
    </form>;
}
