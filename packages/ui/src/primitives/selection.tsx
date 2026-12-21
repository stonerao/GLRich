import type { ComponentProps } from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { Check, Minus } from 'lucide-react';
import { cx } from '../utils.js';

export function Checkbox({ className, checked, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
    return <CheckboxPrimitive.Root className={cx('mogl-checkbox', className)} checked={checked} {...props}>
        <CheckboxPrimitive.Indicator>{checked === 'indeterminate' ? <Minus size={12} /> : <Check size={12} />}</CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>;
}
export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
    return <SwitchPrimitive.Root className={cx('mogl-switch', className)} {...props}>
        <SwitchPrimitive.Thumb className="mogl-switch-thumb" />
    </SwitchPrimitive.Root>;
}
