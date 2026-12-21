import { Button } from '../primitives/button.js';
import { ChoiceSelect } from './choice.js';

export interface BindingPropertyReference {
    label: string;
    formatHint: string;
    defaultValueText: string;
    accessHint: string;
    transformExpression: string;
}
export function BindingPropertyField({ value, options, reference, onValueChange, onApplyExample, label = '绑定属性', disabled }: {
    value: string;
    options: readonly { value: string; label: string }[];
    reference?: BindingPropertyReference | null;
    onValueChange(value: string): void;
    onApplyExample?(reference: BindingPropertyReference): void;
    label?: string;
    disabled?: boolean;
}) {
    return <div className="mogl-binding-property">
        <ChoiceSelect label={label} value={value} disabled={disabled} options={[{ value: '', label: '选择要绑定的属性' }, ...options]} onValueChange={onValueChange} />
        {reference && <section className="mogl-binding-reference" aria-label="属性接入参考"><h4>接入参考 · {reference.label}</h4><dl>
            <dt>默认格式</dt><dd>{reference.formatHint}</dd><dt>默认值</dt><dd>{reference.defaultValueText}</dd><dt>接入示例</dt><dd>{reference.accessHint}</dd>
        </dl>{onApplyExample && <Button size="sm" disabled={disabled} onClick={() => onApplyExample(reference)}>应用示例到 transform</Button>}</section>}
    </div>;
}
