import type { ComponentProps } from 'react';
import { Slot, Slottable } from '@radix-ui/react-slot';
import { cx } from '../utils.js';
import { Spinner } from './input.js';

export interface ButtonProps extends ComponentProps<'button'> {
    variant?: 'default' | 'primary' | 'create' | 'secondary' | 'ghost' | 'danger' | 'outline';
    size?: 'sm' | 'md' | 'lg';
    block?: boolean;
    asChild?: boolean;
    loading?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', block, asChild, loading, disabled, children, className, type = 'button', ...props }: ButtonProps) {
    const Element = asChild ? Slot : 'button';
    return <Element type={asChild ? undefined : type} className={cx('mogl-button', className)}
        data-variant={variant === 'default' ? 'secondary' : variant === 'create' ? 'primary' : variant}
        data-size={size} data-block={block || undefined} {...props} disabled={disabled || loading} aria-busy={loading || props['aria-busy']}>
        {loading && <span className="mogl-button-spinner" aria-hidden="true"><Spinner /></span>}
        {asChild ? <Slottable>{children}</Slottable> : children}
    </Element>;
}

export function IconButton({ label, children, className, ...props }: ButtonProps & { label: string }) {
    return <Button aria-label={label} title={label} className={cx('mogl-icon-button', className)} {...props}>{children}</Button>;
}
