import type { ComponentProps, ReactNode } from 'react';
import * as Primitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { useOverlayAppearance, useOverlayZIndex, usePortalContainer } from '../provider.js';
import { cx } from '../utils.js';

export interface SelectOption { value: string; label: string; disabled?: boolean }
export interface SelectProps extends ComponentProps<typeof Primitive.Root>,
    Pick<ComponentProps<typeof Primitive.Trigger>, 'aria-invalid' | 'aria-describedby'> {
    options: readonly SelectOption[];
    placeholder?: string;
    label: string;
    className?: string;
    id?: string;
    valueContent?: ReactNode;
    iconContent?: ReactNode;
}

export function Select({ options, placeholder, label, className, id, valueContent, iconContent,
    'aria-invalid': invalid, 'aria-describedby': description, ...props }: SelectProps) {
    const container = usePortalContainer();
    const zIndex = useOverlayZIndex(), appearance = useOverlayAppearance();
    return (
        <Primitive.Root {...props}>
            <Primitive.Trigger id={id} aria-label={label} aria-invalid={invalid} aria-describedby={description}
                className={cx('mogl-select-trigger', className)}>
                <Primitive.Value placeholder={placeholder ?? options.find(option => option.value === '')?.label}>{valueContent}</Primitive.Value><Primitive.Icon>{iconContent === undefined ? <ChevronDown size={14} /> : iconContent}</Primitive.Icon>
            </Primitive.Trigger>
            <Primitive.Portal container={container}>
                <Primitive.Content className="mogl-select-content" position="popper" sideOffset={4} style={{ ...appearance, zIndex }}>
                    <Primitive.Viewport>
                        {options.map(option => <Primitive.Item key={option.value} value={option.value}
                            disabled={option.disabled} className="mogl-select-item">
                            <Primitive.ItemText>{option.label}</Primitive.ItemText>
                            <Primitive.ItemIndicator><Check size={14} /></Primitive.ItemIndicator>
                        </Primitive.Item>)}
                    </Primitive.Viewport>
                </Primitive.Content>
            </Primitive.Portal>
        </Primitive.Root>
    );
}
