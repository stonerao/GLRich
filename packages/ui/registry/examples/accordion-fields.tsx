import { Accordion, ChoiceSelect, FieldRow, FormField, Input, LoadingOverlay, SliderField } from '@w3d/ui';

export function AccordionFields({ name, scale, enabled, busy, onNameChange, onScaleChange, onScaleCommit, onEnabledChange }: { name: string; scale: number; enabled: boolean; busy: boolean; onNameChange(value: string): void; onScaleChange(value: number): void; onScaleCommit(value: number): void; onEnabledChange(value: boolean): void }) {
    return <div style={{ position: 'relative' }}><Accordion defaultOpen={['properties']} items={[{ key: 'properties', label: '属性', content: <>
        <FormField label="名称">{props => <Input {...props} value={name} disabled={busy} onChange={event => onNameChange(event.target.value)} />}</FormField>
        <SliderField label="比例" min={0} max={100} value={scale} disabled={busy} onValueChange={onScaleChange} onValueCommit={onScaleCommit} />
        <FieldRow label="启用"><ChoiceSelect label="启用" value={enabled} options={[{ value: false, label: '关闭' }, { value: true, label: '开启' }]} disabled={busy} onValueChange={onEnabledChange} /></FieldRow>
    </> }]} /><LoadingOverlay visible={busy} message="保存中" progress={0} /></div>;
}
