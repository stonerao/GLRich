import { useState } from 'react';
import { BindingPropertyField, ColorPicker, type BindingPropertyReference } from '@w3d/ui';

export function ColorBindingExample({ options, getReference, onApplyExample }: {
    options: readonly { value: string; label: string }[];
    getReference(property: string): BindingPropertyReference | null;
    onApplyExample(reference: BindingPropertyReference): void;
}) {
    const [color, setColor] = useState('#2563eb80');
    const [property, setProperty] = useState('');
    return <>
        <ColorPicker label="主题颜色" value={color} onValueChange={setColor} />
        <BindingPropertyField value={property} options={options} reference={property ? getReference(property) : null}
            onValueChange={setProperty} onApplyExample={onApplyExample} />
    </>;
}
