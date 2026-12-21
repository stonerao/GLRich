import { Select } from '@w3d/ui';
import type { W3DComponent } from '../../core/index.js';
import { bindingComponent } from '../../core/references.js';

export function ComponentReference({ label, type, value, components, disabled, onChange }: { label: string; type: string; value: unknown; components: W3DComponent[]; disabled?: boolean; onChange(value: string): void }) {
    const choices = components.filter(item => item.type === type), target = bindingComponent(components, value, type), at = choices.findIndex(item => item.id === target?.id), missing = at < 0 && value !== '' && value !== null && value !== undefined;
    return <Select label={label} value={at >= 0 ? String(at) : missing ? 'missing' : 'empty'} disabled={disabled} options={[{ value: 'empty', label: '未选择' }, ...(missing ? [{ value: 'missing', label: '当前引用不可用：' + String(value), disabled: true }] : []), ...choices.map((item, index) => ({ value: String(index), label: item.name + ' (' + item.id + ')' }))]} onValueChange={next => onChange(next === 'empty' ? '' : choices[Number(next)].id)} />;
}
