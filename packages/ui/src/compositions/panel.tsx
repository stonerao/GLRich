import type { ComponentProps, ReactNode } from 'react';
import { cx } from '../utils.js';
import { Spinner } from '../primitives/input.js';

export function Panel({ className, density = 'default', ...props }: ComponentProps<'section'> & { density?: 'default' | 'compact' }) {
    return <section className={cx('mogl-panel', className)} data-density={density} {...props} />;
}
export function PanelHeader({ title, titleId, eyebrow, actions, children }: { title?: ReactNode; titleId?: string; eyebrow?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
    return <header className="mogl-panel-header"><div>{eyebrow && <p className="mogl-panel-eyebrow">{eyebrow}</p>}
        {title && <h3 className="mogl-panel-title" id={titleId}>{title}</h3>}</div>{children}<div className="mogl-panel-actions">{actions}</div></header>;
}
export function PanelBody({ className, ...props }: ComponentProps<'div'>) {
    return <div className={cx('mogl-panel-body', className)} {...props} />;
}
export function EmptyState({ title, description, icon, action }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode }) {
    return <section className="mogl-empty" role="status" aria-label={title}>{icon && <span className="mogl-empty-icon" aria-hidden="true">{icon}</span>}<h3 className="mogl-empty-title">{title}</h3>
        {description && <p>{description}</p>}{action}</section>;
}
export function SaveStatus({ state, error, lastSavedAt, conflictLabel }: { state: 'saved' | 'dirty' | 'saving' | 'conflict' | 'failed'; error?: string; lastSavedAt?: string | null; conflictLabel?: string }) {
    const labels = { saved: '已保存', dirty: '有未保存更改', saving: '保存中', conflict: '版本冲突', failed: '保存失败' };
    return <span
        className="mogl-save-status"
        data-state={state}
        role="status"
        title={error || (state === 'saved' ? lastSavedAt ?? undefined : undefined)}
    >
        {state === 'saving' && <Spinner />}{state === 'conflict' && conflictLabel ? conflictLabel : labels[state]}
        {state === 'saved' && lastSavedAt && <>{' '}
            <time dateTime={lastSavedAt}>
                {new Date(lastSavedAt).toLocaleTimeString('zh-CN', { hour12: false })}
            </time>
        </>}
    </span>;
}
