import { Checkbox } from '@w3d/ui';
import type { W3DComponent } from '../../core/index.js';
import { bindingComponent } from '../../core/references.js';

export function ComponentReferences({ label, type, values, components, disabled, onChange }: { label: string; type: string; values: string[]; components: W3DComponent[]; disabled?: boolean; onChange(values: string[]): void }) {
    const choices = components.filter(item => item.type === type), missing = values.map((ref, index) => ({ ref, index })).filter(item => !bindingComponent(components, item.ref, type));
    return <div className="w3dr-component-references" role="group" aria-label={label}>{choices.map(item => {
        const belongs = (ref: string) => bindingComponent(components, ref, type)?.id === item.id, checked = values.some(belongs);
        return <label key={item.id}><Checkbox aria-label={label + ' ' + item.name} checked={checked} disabled={disabled} onCheckedChange={next => onChange(next === true ? [...values, item.id] : values.filter(ref => !belongs(ref)))} /><span>{item.name}<small>{item.id}</small></span></label>;
    })}{missing.map(item => <label key={'missing-' + item.index}><Checkbox aria-label={label + ' 移除不可用引用 ' + item.ref} checked disabled={disabled} onCheckedChange={() => onChange(values.filter((_, index) => index !== item.index))} /><span>当前引用不可用：{item.ref}</span></label>)}{!choices.length && !missing.length && <p className="w3dr-property-message">暂无可选组件</p>}</div>;
}
