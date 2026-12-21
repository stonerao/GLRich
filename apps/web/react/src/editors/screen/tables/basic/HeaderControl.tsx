import type { HTMLAttributes, ReactNode, Ref } from 'react';

export function HeaderControl({ label, disabled, activate, children, ref, ...attributes }: Omit<HTMLAttributes<HTMLSpanElement>, 'onClick' | 'onKeyDown'> & {
    label: string; disabled: boolean; activate: () => void; children: ReactNode; ref?: Ref<HTMLSpanElement>;
}) {
    return <span {...attributes} ref={ref} role="button" tabIndex={disabled ? -1 : 0} aria-label={label} aria-disabled={disabled || undefined} inert={disabled || undefined}
        data-runtime-control className="screen-table-basic-header-control" onClickCapture={event => { if (disabled) { event.preventDefault(); event.stopPropagation(); } }}
        onKeyDownCapture={event => { if (disabled) { event.preventDefault(); event.stopPropagation(); } }}
        onClick={() => { if (!disabled) activate(); }} onKeyDown={event => { if (!disabled && event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); activate(); } }}>{children}</span>;
}
