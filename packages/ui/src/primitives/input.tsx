import type { ComponentProps } from 'react';
import { cx } from '../utils.js';

export function Input({ className, ...props }: ComponentProps<'input'>) {
    return <input className={cx('mogl-input', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
    return <textarea className={cx('mogl-input', 'mogl-textarea', className)} {...props} />;
}

export function Badge({ tone = 'neutral', className, ...props }: ComponentProps<'span'> & {
    tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent';
}) {
    return <span data-tone={tone} className={cx('mogl-badge', className)} {...props} />;
}

export function Spinner({ label = '加载中', showLabel = false }: { label?: string; showLabel?: boolean }) {
    if (showLabel) return <span className="mogl-spinner-status" role="status" aria-label={label}><span className="mogl-spinner" aria-hidden="true" />{label}</span>;
    return <span className="mogl-spinner" role="status" aria-label={label} />;
}
