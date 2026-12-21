import { BindingPropertyField, type BindingPropertyReference } from '@w3d/ui';
import { bindingPropertyReference, declaredBindingProperties } from './properties.js';

export function PropertyBindingSelector({ value, componentType, options, onValueChange, onApplyExample, label, disabled }: {
    value: string;
    componentType: string;
    options?: readonly { value: string; label: string }[];
    onValueChange(value: string): void;
    onApplyExample(reference: BindingPropertyReference): void;
    label?: string;
    disabled?: boolean;
}) {
    return <BindingPropertyField value={value} options={options ?? declaredBindingProperties(componentType)} reference={value ? bindingPropertyReference(componentType, value) : null}
        onValueChange={onValueChange} onApplyExample={onApplyExample} label={label} disabled={disabled} />;
}
