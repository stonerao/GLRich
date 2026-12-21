import { useId, type ReactNode } from 'react';
import { cx } from '../utils.js';

export function FieldRow({ label, htmlFor, hint, error, required, children, className }: {
    label?: ReactNode; htmlFor?: string; hint?: ReactNode; error?: ReactNode; required?: boolean; children: ReactNode; className?: string;
}) {
    const hasLabel = Boolean(label) || label === 0;
    return <div className={cx('mogl-field', className)} data-invalid={Boolean(error) || undefined} data-unlabelled={!hasLabel || undefined}>
        {hasLabel && <label className="mogl-field-label" htmlFor={htmlFor}>{label}{required && <span className="mogl-field-required" aria-hidden="true">*</span>}</label>}
        <div className="mogl-field-control">{children}
            {error ? <p className="mogl-field-error" role="alert">{error}</p> :
                hint ? <p className="mogl-field-hint">{hint}</p> : null}
        </div>
    </div>;
}

export function FormField({ label, error, children }: {
    label: ReactNode; error?: string; children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
    const id = useId();
    return <div className="mogl-form-field">
        <label htmlFor={id}>{label}</label>
        {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? id + '-error' : undefined })}
        {error && <p className="mogl-field-error" id={id + '-error'} role="alert">{error}</p>}
    </div>;
}
